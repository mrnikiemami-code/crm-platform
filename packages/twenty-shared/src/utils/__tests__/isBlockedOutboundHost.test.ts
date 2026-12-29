import { isBlockedOutboundHost } from '../isBlockedOutboundHost';

describe('isBlockedOutboundHost', () => {
  for (const domain of [
    'twenty.com',
    'twenty.dev',
    'withtwenty.com',
    'twenty-telemetry.com',
    'twenty-companies.com',
    'twenty-icons.com',
    'twenty-help-search.com',
    'twentyhq.github.io',
  ]) {
    it(`blocks the root and normalized authorities for ${domain}`, () => {
      expect(isBlockedOutboundHost(domain)).toBe(true);
      expect(isBlockedOutboundHost('api.' + domain.toUpperCase() + '.')).toBe(true);
      expect(isBlockedOutboundHost('a.b.' + domain + '.:443')).toBe(true);
      expect(isBlockedOutboundHost('api。' + domain)).toBe(true);
    });

    it(`keeps unrelated hosts distinct from ${domain}`, () => {
      expect(isBlockedOutboundHost('other' + domain)).toBe(false);
      expect(isBlockedOutboundHost(domain + '.example.org')).toBe(false);
    });
  }

  it('allows local address literals', () => {
    for (const host of ['127.0.0.1:4000', '::1', '[::1]:4000']) {
      expect(isBlockedOutboundHost(host)).toBe(false);
    }
  });
});
