// Transport policy is independent of the private-address allowlist.
export const BLOCKED_OUTBOUND_DOMAINS = Object.freeze([
  'twenty.com',
  'twenty.dev',
  'withtwenty.com',
  'twenty-telemetry.com',
  'twenty-companies.com',
  'twenty-icons.com',
  'twenty-help-search.com',
  'twentyhq.github.io',
  // Website deployment routes and account-specific preview hosts.
  'twenty-main.com',
  'twentyhq.workers.dev',
  'twenty.api.crowdin.com',
  'twenty.crowdin.com',
  'twentyhq.api.crowdin.com',
  'twentyhq.crowdin.com',
]);

export const isBlockedOutboundHost = (hostname: string): boolean => {
  // Redirect and proxy options can contain an authority including the port.
  // Use the same IDNA normalization as the URL used by the transport.
  let host = hostname.trim().toLowerCase();

  if (/[^a-z0-9.-]/.test(host)) {
    try {
      host = new URL('http://' + host).hostname;
    } catch {
      // A bare IPv6 address has no DNS suffix.
      return false;
    }
  }

  host = host.replace(/\.+$/, '');

  return BLOCKED_OUTBOUND_DOMAINS.some(
    (domain) => host === domain || host.endsWith('.' + domain),
  );
};
