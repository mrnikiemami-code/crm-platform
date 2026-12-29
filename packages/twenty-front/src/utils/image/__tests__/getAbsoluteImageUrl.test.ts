import { getAbsoluteImageUrl, getWorkspaceLogoUrl } from '~/utils/image/getAbsoluteImageUrl';

jest.mock('~/config', () => ({
  REACT_APP_SERVER_BASE_URL: 'https://example.com',
}));

describe('getAbsoluteImageUrl', () => {
  it('returns undefined for nullish or empty input', () => {
    expect(getAbsoluteImageUrl(undefined)).toBeUndefined();
    expect(getAbsoluteImageUrl(null)).toBeUndefined();
    expect(getAbsoluteImageUrl('')).toBeUndefined();
  });

  it('returns absolute http(s) URLs unchanged', () => {
    expect(getAbsoluteImageUrl('https://cdn.example.com/avatar.png')).toBe(
      'https://cdn.example.com/avatar.png',
    );
    expect(getAbsoluteImageUrl('http://cdn.example.com/avatar.png')).toBe(
      'http://cdn.example.com/avatar.png',
    );
  });

  it('resolves relative paths against the server base URL under /files', () => {
    expect(getAbsoluteImageUrl('avatars/avatar.png')).toBe(
      'https://example.com/files/avatars/avatar.png',
    );
    expect(getAbsoluteImageUrl('/avatars/avatar.png')).toBe(
      'https://example.com/files/avatars/avatar.png',
    );
  });
});

describe('getWorkspaceLogoUrl', () => {
  it.each([undefined, null, ''])(
    'uses the bundled public mark for %s',
    (logo) => {
      const url = getWorkspaceLogoUrl(logo);
      expect(url).toBe(new URL('/crm.svg', window.location.origin).href);
      expect(getAbsoluteImageUrl(url)).toBe(url);
    },
  );

  it.each([
    'https://cdn.example.com/logo.png?token=signed',
    'workspace/logo.png?token=signed',
    '/workspace/logo.png?token=signed',
    '/crm.svg',
    'data:image/png;base64,AAAA',
    'https://app.twenty.com/logo.png',
  ])('preserves the existing stored image policy for %s', (logo) => {
    expect(getWorkspaceLogoUrl(logo)).toBe(getAbsoluteImageUrl(logo));
  });
});
