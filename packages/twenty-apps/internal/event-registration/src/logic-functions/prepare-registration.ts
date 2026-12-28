import { defineLogicFunction, type RoutePayload } from 'twenty-sdk/define';

import { PREPARE_REGISTRATION_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER } from 'src/constants/universal-identifiers';
import { listActiveEvents } from 'src/data/active-events';
import { executeRecordGraphql, executeRecordMetadataGraphql } from 'src/data/record-api';
import { prepareRegistration } from 'src/services/prepare-registration.service';

// READ-ONLY. Resolves the customer from the source and lists the accessible active events.
const handler = async (event: RoutePayload<unknown>) => {
  const body = event.body;

  const readString = (value: unknown): string =>
    typeof value === 'string' ? value.trim() : '';

  const sourceObjectNameSingular =
    body !== null && typeof body === 'object'
      ? readString((body as Record<string, unknown>).sourceObjectNameSingular)
      : '';
  const sourceRecordId =
    body !== null && typeof body === 'object'
      ? readString((body as Record<string, unknown>).sourceRecordId)
      : '';

  if (sourceObjectNameSingular.length === 0 || sourceRecordId.length === 0) {
    return { success: false, reason: 'SOURCE_NOT_FOUND' };
  }

  return prepareRegistration(
    { sourceObjectNameSingular, sourceRecordId },
    {
      execute: executeRecordGraphql,
      loadActiveEvents: () => listActiveEvents({
        execute: executeRecordGraphql,
        executeMetadata: executeRecordMetadataGraphql,
      }),
    },
  );
};

export default defineLogicFunction({
  universalIdentifier:
    PREPARE_REGISTRATION_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER,
  name: 'event-registration-prepare',
  description:
    'Resolves the customer and active events for the registration form (read-only).',
  timeoutSeconds: 30,
  handler,
  httpRouteTriggerSettings: {
    path: '/event-registration/prepare',
    httpMethod: 'POST',
    isAuthRequired: true,
  },
});
