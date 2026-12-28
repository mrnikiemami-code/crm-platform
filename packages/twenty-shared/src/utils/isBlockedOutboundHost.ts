// Transport policy is independent of the private-address allowlist.
const blockedDomains = [
  'twenty.com',
  'twenty.dev',
  'withtwenty.com',
  'twenty-telemetry.com',
  'twenty-companies.com',
  'twenty-icons.com',
  'twenty-help-search.com',
  'twentyhq.github.io',
];

export const isBlockedOutboundHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase().replace(/\.+$/, '');

  return blockedDomains.some(
    (domain) => host === domain || host.endsWith('.' + domain),
  );
};
