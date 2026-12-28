import { isLocalReportingEndpoint } from '../isLocalReportingEndpoint';

describe('isLocalReportingEndpoint', () => {
  const installation = 'https://crm.example';

  it.each([undefined, '', 'invalid', 'http://crm.example', 'https://other.example'])(
    'does not enable remote reporting for %s',
    (url) => {
      expect(isLocalReportingEndpoint(url, installation)).toBe(false);
    },
  );

  it('accepts a reporting endpoint on the installation origin', () => {
    expect(isLocalReportingEndpoint('https://public@crm.example/42', installation)).toBe(true);
  });
});
