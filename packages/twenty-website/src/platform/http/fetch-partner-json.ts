import { isPartnerDestination } from './partner-destination';

type PartnerResult =
  | { ok: true; data: unknown }
  | { ok: false; error: 'configuration' | 'timeout' | 'upstream' };

// Only server-side operator settings may choose a receiver. Neither redirects
// nor exception messages from the transport are part of the public contract.
export async function fetchPartnerJson(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<PartnerResult> {
  if (!isPartnerDestination(url) || url.includes('#')) {
    return { ok: false, error: 'configuration' };
  }

  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(url, {
      ...init,
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { ok: false, error: 'upstream' };
    }
    return { ok: true, data: await response.json() };
  } catch (error) {
    const timedOut =
      signal.aborted ||
      (error instanceof Error &&
        (error.name === 'AbortError' || error.name === 'TimeoutError'));
    return { ok: false, error: timedOut ? 'timeout' : 'upstream' };
  }
}
