import { fetchPartnerJson } from '../platform/http/fetch-partner-json';
import { getPublicWebsiteDestination } from '../platform/public-website-destination';

// A partially migrated deployment must never send a legacy key to a new host.
export async function partnersApiFetch(path: string): Promise<unknown> {
  const { CRM_PARTNERS_API_URL, CRM_PARTNERS_API_KEY } = process.env;
  const migrated = Boolean(
    CRM_PARTNERS_API_URL?.trim() || CRM_PARTNERS_API_KEY?.trim(),
  );
  const base = getPublicWebsiteDestination(
    (migrated
      ? CRM_PARTNERS_API_URL
      : process.env.TWENTY_PARTNERS_API_URL
    )?.trim(),
  );
  const key = (
    migrated ? CRM_PARTNERS_API_KEY : process.env.TWENTY_PARTNERS_API_KEY
  )?.trim();

  if (!base || !key || /[\r\n]/.test(key)) {
    console.error(
      '[partners-marketplace] check CRM_PARTNERS_API_URL and CRM_PARTNERS_API_KEY',
    );
    throw new Error('Invalid partners API configuration');
  }
  if (
    path !== '/s/partners' &&
    !/^\/s\/partner-by-slug\?slug=[^&#\s]*$/.test(path)
  ) {
    throw new Error('Invalid partners API path');
  }

  const result = await fetchPartnerJson(
    base + path,
    {
      headers: { Accept: 'application/json', Authorization: `Bearer ${key}` },
    },
    8000,
  );
  if (!result.ok) throw new Error(`Partners API: ${result.error}`);
  return result.data;
}
