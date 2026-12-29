import { getApplicationDisplayLogoUrl } from '@/applications/utils/getApplicationDisplayLogoUrl';

jest.mock('~/config', () => ({
  REACT_APP_SERVER_BASE_URL: 'https://crm.example.invalid',
}));

describe('getApplicationDisplayLogoUrl', () => {
  it('retains authorized independent images and resolves stored file paths', () => {
    expect(getApplicationDisplayLogoUrl('applications/id/logo.svg')).toBe(
      'https://crm.example.invalid/files/applications/id/logo.svg',
    );
    expect(
      getApplicationDisplayLogoUrl(
        'https://raw.githubusercontent.com/independent/app/main/logo.png',
      ),
    ).toBe('https://raw.githubusercontent.com/independent/app/main/logo.png');
  });

  it('does not restore a legacy upstream GitHub logo or ambiguous URL', () => {
    for (const url of [
      'https://raw.githubusercontent.com/twentyhq/twenty/main/logo.png',
      'https://github.com/twentyhq/twenty/logo.png',
      'https://user:secret@images.example.invalid/logo.png',
      '//images.example.invalid/logo.png',
    ]) {
      expect(getApplicationDisplayLogoUrl(url)).toBeUndefined();
    }
    expect(getApplicationDisplayLogoUrl('https://cdn.twenty.com/logo.png')).toMatch(
      /^data:image\/gif;base64,/,
    );
  });

  it('retains local image previews and absence of a logo', () => {
    const preview = 'blob:https://crm.example.invalid/preview';
    expect(getApplicationDisplayLogoUrl(preview)).toBe(preview);
    expect(getApplicationDisplayLogoUrl(undefined)).toBeUndefined();
  });
});
