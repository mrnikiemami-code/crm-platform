import { ApplicationRegistrationAssetUrlService } from 'src/engine/core-modules/application/application-registration/application-registration-asset-url.service';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';
import { type TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';

describe('ApplicationRegistrationAssetUrlService outbound asset policy', () => {
  const registration = {
    id: 'registration-id',
    sourceType: ApplicationRegistrationSourceType.NPM,
    sourcePackage: '@scope/demo',
    latestAvailableVersion: '1.2.3',
  };
  const createService = (cdn: string) => {
    const config = {
      SERVER_URL: 'https://crm.example.invalid',
      APP_REGISTRY_CDN_URL: cdn,
    };

    return new ApplicationRegistrationAssetUrlService({
      get: (key: keyof typeof config) => config[key],
    } as unknown as TwentyConfigService);
  };

  const service = createService('https://cdn.example.invalid/assets');

  it('preserves local stored files and safe CDN prefixes', () => {
    expect(
      service.buildLogoUrl({
        ...registration,
        logo: 'public/logo #.svg',
        logoFileId: 'stored-file',
      }),
    ).toBe(
      'https://crm.example.invalid/files/application-registrations/registration-id/public/logo%20%23.svg',
    );
    expect(
      service.buildLogoUrl({
        ...registration,
        logo: 'public/logo.svg',
        logoFileId: null,
      }),
    ).toBe(
      'https://cdn.example.invalid/assets/@scope/demo@1.2.3/public/logo.svg',
    );
  });

  it('omits prohibited or credential-bearing absolute images without modifying data', () => {
    for (const logo of [
      'https://cdn.twenty.com/logo.svg',
      'https://raw.githubusercontent.com/twentyhq/twenty/main/logo.svg',
      'https://user:secret@images.example.invalid/logo.svg',
    ]) {
      expect(
        service.buildLogoUrl({ ...registration, logo, logoFileId: null }),
      ).toBeNull();
    }

    expect(
      service.buildLogoUrl({
        ...registration,
        logo: 'https://images.example.invalid/logo.svg?sig=1',
        logoFileId: null,
      }),
    ).toBe('https://images.example.invalid/logo.svg?sig=1');
  });

  it('does not throw for a prohibited CDN or invalid relative asset', () => {
    const blocked = createService('https://cdn.twenty.com');

    expect(
      blocked.buildLogoUrl({
        ...registration,
        logo: 'public/logo.svg',
        logoFileId: null,
      }),
    ).toBeNull();
    expect(
      service.buildLogoUrl({
        ...registration,
        logo: '../private.svg',
        logoFileId: null,
      }),
    ).toBeNull();
  });

  it('never resolves stored, CDN or external gallery assets', () => {
    expect(
      service.buildGalleryImageUrls({
        ...registration,
        galleryImages: [
          { path: 'public/stored.png', fileId: 'stored' },
          { path: 'https://cdn.twenty.com/old.png', fileId: null },
          {
            path: 'https://raw.githubusercontent.com/twentyhq/twenty/main/gallery.png',
            fileId: null,
          },
          { path: 'public/gallery.png', fileId: null },
          { path: 'https://images.example.invalid/ok.png', fileId: null },
        ],
        screenshots: [],
        manifest: null,
      }),
    ).toEqual([]);
    expect(
      service.buildGalleryImageUrls({
        ...registration,
        galleryImages: null,
        screenshots: ['public/legacy.png'],
        manifest: null,
      }),
    ).toEqual([]);
  });
});
