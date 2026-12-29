import { describe, expect, it } from 'vitest';

import { getCompanyLogoUrl } from 'src/logic-functions/utils/get-company-logo-url';

describe('getCompanyLogoUrl', () => {
  it.each(['acme.dev', 'https://www.acme.dev/about', 'HTTP://acme.dev'])(
    'does not disclose the company domain %s to an icon service',
    (domain) => expect(getCompanyLogoUrl(domain)).toBeUndefined(),
  );

  it('should return undefined for empty or missing input', () => {
    expect(getCompanyLogoUrl(undefined)).toBeUndefined();
    expect(getCompanyLogoUrl('   ')).toBeUndefined();
  });

  it('should return undefined for an unparsable domain', () => {
    expect(getCompanyLogoUrl('https://')).toBeUndefined();
  });
});
