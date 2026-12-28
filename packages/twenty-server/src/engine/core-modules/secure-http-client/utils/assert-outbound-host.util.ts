// Transport policy is independent of the private-address allowlist.
const blockedDomains = [
  'twenty.com',
  'twenty.dev',
  'withtwenty.com',
  'twenty-telemetry.com',
  'twenty-companies.com',
  'twenty-icons.com',
  'twentyhq.github.io',
];

export const assertOutboundHost = (hostname: string): void => {
  const host = hostname.toLowerCase().replace(/\.+$/, '');

  if (
    blockedDomains.some(
      (domain) => host === domain || host.endsWith('.' + domain),
    )
  ) {
    throw new Error('Destination blocked by outbound policy');
  }
};
