import { NextResponse } from 'next/server';
import { z } from 'zod';

import { getClientIpKey } from './client-ip-key';
import { fetchPartnerJson } from './fetch-partner-json';
import { isPartnerDestination } from './partner-destination';
import { createRateLimiter } from './rate-limit';
import { readJsonBody } from './read-json-body';

const webhookUrlSchema = z
  .string()
  .trim()
  .refine((url) => isPartnerDestination(url) && !url.includes('#'));
const applicationSecretSchema = z
  .string()
  .trim()
  .min(1)
  .regex(/^[^\r\n]+$/);

const MAX_BODY_BYTES = 16 * 1024;
const WEBHOOK_TIMEOUT_MS = 8_000;

type WebhookForwardingRouteConfig<TSchema extends z.ZodType> = {
  webhookUrlEnvVar: string;
  secretEnvVar: string;
  schema: TSchema;
  buildPayload: (data: z.infer<TSchema>) => object;
  logTag: string;
  notConfiguredMessage: string;
  failureMessage: string;
};

export function createWebhookForwardingRoute<TSchema extends z.ZodType>({
  webhookUrlEnvVar,
  secretEnvVar,
  schema,
  buildPayload,
  logTag,
  notConfiguredMessage,
  failureMessage,
}: WebhookForwardingRouteConfig<TSchema>) {
  const checkRateLimit = createRateLimiter({
    capacity: 5,
    refillPerSec: 1 / 60,
  });

  return async function POST(request: Request) {
    const webhookUrlResult = webhookUrlSchema.safeParse(
      process.env[webhookUrlEnvVar],
    );
    const secretResult = applicationSecretSchema.safeParse(
      process.env[secretEnvVar],
    );

    if (!webhookUrlResult.success || !secretResult.success) {
      console.error(
        `[${logTag}] check ${webhookUrlEnvVar} and ${secretEnvVar}`,
      );
      return NextResponse.json(
        { error: notConfiguredMessage },
        { status: 503 },
      );
    }

    const webhookUrl = webhookUrlResult.data;
    const applicationSecret = secretResult.data;

    const rateLimit = checkRateLimit(getClientIpKey(request));
    if (!rateLimit.allowed) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(rateLimit.retryAfterMs / 1000),
      );
      return NextResponse.json(
        { error: 'Too many requests. Please try again shortly.' },
        { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } },
      );
    }

    const bodyResult = await readJsonBody<unknown>(request, {
      maxBytes: MAX_BODY_BYTES,
    });

    if (!bodyResult.ok) {
      switch (bodyResult.error) {
        case 'wrong-content-type':
          return NextResponse.json(
            { error: 'Content-Type must be application/json.' },
            { status: 415 },
          );
        case 'too-large':
          return NextResponse.json(
            { error: 'Request body is too large.' },
            { status: 413 },
          );
        case 'invalid-json':
          return NextResponse.json(
            { error: 'Invalid JSON body.' },
            { status: 400 },
          );
      }
    }

    const parsed = schema.safeParse(bodyResult.value);
    if (!parsed.success) {
      const message =
        parsed.error.issues[0]?.message ?? 'Invalid request body.';
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const payload = buildPayload(parsed.data);

    const upstream = await fetchPartnerJson(
      webhookUrl,
      {
        body: JSON.stringify(payload),
        headers: {
          'Content-Type': 'application/json',
          'X-Application-Secret': applicationSecret,
        },
        method: 'POST',
      },
      WEBHOOK_TIMEOUT_MS,
    );

    if (!upstream.ok) {
      const status = upstream.error === 'timeout' ? 504 : 502;
      console.error(`[${logTag}] forwarding failed: ${upstream.error}`);
      return NextResponse.json({ error: failureMessage }, { status });
    }

    const result = upstream.data;
    if (
      typeof result !== 'object' ||
      result === null ||
      !('ok' in result) ||
      result.ok !== true
    ) {
      console.error(`[${logTag}] invalid receiver acknowledgement`);
      return NextResponse.json({ error: failureMessage }, { status: 502 });
    }

    return NextResponse.json({ success: true });
  };
}
