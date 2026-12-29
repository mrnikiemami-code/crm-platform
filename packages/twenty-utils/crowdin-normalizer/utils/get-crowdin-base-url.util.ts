export function getCrowdinBaseUrl(value = process.env.CROWDIN_BASE_URL): string {
  // This is a Crowdin API credential, not a generic HTTP destination.
  const url = value && /^https:\/\/[a-z0-9.-]+\/?$/i.test(value)
    ? new URL(value)
    : undefined;
  const hostname = url?.hostname ?? '';

  if (
    !url ||
    !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)?api\.crowdin\.com$/.test(hostname) ||
    hostname === 'twenty.api.crowdin.com' ||
    hostname === 'twentyhq.api.crowdin.com'
  ) {
    throw new Error('Configure an independent HTTPS Crowdin API origin');
  }

  return url.origin;
}
