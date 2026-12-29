import { isSafeHttpUrl, partnerMarkdownHref } from './is-safe-http-url';

describe('isSafeHttpUrl', () => {
  it.each([
    'https://cal.com/partner',
    'http://example.com',
    'https://linkedin.com/company/acme',
  ])('accepts the http(s) URL %s', (url) => {
    expect(isSafeHttpUrl(url)).toBe(true);
  });

  it.each([
    '',
    'not-a-url',
    'javascript:alert(1)',
    'data:text/html,<x>',
    'ftp://host/file',
    'https://cdn.twenty.com./signed?token=fake',
    'https://user:pass@agency.example',
    'https://github.com/twentyhq/twenty',
    'https://cal.com/forms/f7841033-0a20-4958-8c92-4e34ec128a81',
  ])('rejects the unsafe or malformed URL %s', (url) => {
    expect(isSafeHttpUrl(url)).toBe(false);
  });
});

it('preserves independent signed files, booking URLs and local contacts', () => {
  for (const href of [
    'https://calendar.example/booking?a=1&b=2',
    'https://files.example/a%2Fb?signature=a%2Bb%3D',
  ]) {
    expect(isSafeHttpUrl(href)).toBe(true);
    expect(partnerMarkdownHref(href)).toBe(href);
  }
  expect(partnerMarkdownHref('/help')).toBe('/help');
  expect(partnerMarkdownHref('mailto:info@agency.example')).toBe(
    'mailto:info@agency.example',
  );
  expect(partnerMarkdownHref('//app.twenty.com')).toBeUndefined();
});
