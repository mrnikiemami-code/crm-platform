import { MarketplaceQueryService } from 'src/engine/core-modules/application/application-marketplace/marketplace-query.service';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';

describe('MarketplaceQueryService display policy', () => {
  const originalManifest = {
    application: {
      universalIdentifier: 'app-id',
      defaultRoleUniversalIdentifier: 'role-id',
      websiteUrl: 'https://developer.example.invalid/',
      issueReportUrl: 'https://github.com/twentyhq/twenty/issues',
      emailSupport: 'help@developer.example.invalid',
      termsUrl: 'https://www.twenty.com/terms',
      logo: 'https://cdn.twenty.com/logo.svg',
      screenshots: ['public/legacy.png'],
      galleryImages: [
        'https://raw.githubusercontent.com/twentyhq/twenty/main/logo.svg',
        'public/gallery.png',
      ],
    },
    roles: [
      {
        universalIdentifier: 'role-id',
        label: 'App role',
        canDestroyAllObjectRecords: false,
      },
    ],
    objects: [{ universalIdentifier: 'object-id' }],
  };

  const registration = {
    id: 'registration-id',
    universalIdentifier: 'app-id',
    name: 'App',
    sourceType: ApplicationRegistrationSourceType.NPM,
    sourcePackage: '@independent/app',
    isListed: true,
    isVetted: true,
    websiteUrl: 'https://twenty.com/docs',
    emailSupport: 'help@twenty.com',
    manifest: originalManifest,
  };

  const catalog = {
    first: {
      id: 'first',
      name: 'First',
      logoUrl: 'https://cdn.twenty.com/logo.svg',
      isVetted: true,
    },
    second: {
      id: 'second',
      name: 'Second',
      logoUrl: '/files/application-registrations/second/logo.svg',
      isVetted: false,
    },
    third: {
      id: 'third',
      name: 'Third',
      logoUrl:
        'https://raw.githubusercontent.com/twentyhq/twenty/main/logo.svg',
      isVetted: true,
    },
  };

  const createService = (
    fixture: Omit<typeof registration, 'websiteUrl' | 'emailSupport'> & {
      websiteUrl?: string;
      emailSupport?: string;
    } = registration,
  ) =>
    new MarketplaceQueryService(
      ...([
        {
          findOneByUniversalIdentifierGlobal: jest
            .fn()
            .mockResolvedValue(fixture),
        },
        {
          buildGalleryImageUrls: jest
            .fn()
            .mockReturnValue(['https://crm.example.invalid/gallery.png']),
          buildLogoUrl: jest.fn().mockReturnValue(null),
        },
        { get: jest.fn().mockResolvedValue(catalog) },
        {
          countInstalledWorkspacesForApplication: jest
            .fn()
            .mockResolvedValue(3),
        },
      ] as unknown as ConstructorParameters<typeof MarketplaceQueryService>),
    );

  it('filters explicit and legacy display links but preserves permissions and terms', async () => {
    const snapshot = structuredClone(registration);
    const detail = await createService().findMarketplaceAppDetail('app-id');

    // Explicit but prohibited overrides do not silently use another URL.
    expect(detail.websiteUrl).toBeUndefined();
    expect(detail.emailSupport).toBeUndefined();
    expect(detail.issueReportUrl).toBeUndefined();
    expect(detail.termsUrl).toBe(originalManifest.application.termsUrl);
    expect(detail.manifest?.application.websiteUrl).toBe(
      originalManifest.application.websiteUrl,
    );
    expect(detail.manifest?.application.issueReportUrl).toBeUndefined();
    expect(detail.manifest?.application.logo).toBeUndefined();
    expect(detail.manifest?.application.galleryImages).toEqual([]);
    expect(detail.manifest?.application.screenshots).toEqual([]);
    expect(detail.galleryImages).toEqual([]);
    expect(detail.manifest?.application.termsUrl).toBe(
      originalManifest.application.termsUrl,
    );
    expect(detail.manifest?.objects).toEqual(originalManifest.objects);
    expect(detail.manifest?.roles).toEqual(originalManifest.roles);
    expect(detail.roles?.[0]).toMatchObject({
      universalIdentifier: 'role-id',
      canDestroyAllObjectRecords: false,
    });
    expect(detail.defaultRoleUniversalIdentifier).toBe('role-id');
    expect(detail.sourcePackage).toBe('@independent/app');
    expect(detail.installCount).toBe(3);
    expect(detail.screenshots).toEqual(detail.galleryImages);
    expect(registration).toEqual(snapshot);
  });

  it('uses an approved manifest fallback when registered display fields are absent', async () => {
    const detail = await createService({
      ...registration,
      websiteUrl: undefined,
      emailSupport: undefined,
    }).findMarketplaceAppDetail('app-id');

    expect(detail.websiteUrl).toBe(originalManifest.application.websiteUrl);
    expect(detail.emailSupport).toBe(originalManifest.application.emailSupport);
  });

  it('filters stale catalog logos at read time without changing order, vetting or cache data', async () => {
    const snapshot = structuredClone(catalog);
    const service = createService();

    expect(
      await service.findManyMarketplaceApps({
        universalIdentifiers: ['third', 'second', 'first', 'missing'],
        isVetted: true,
      }),
    ).toEqual([
      { ...catalog.third, logoUrl: undefined },
      { ...catalog.first, logoUrl: undefined },
    ]);

    expect(await service.findManyMarketplaceApps({ isVetted: false })).toEqual([
      catalog.second,
    ]);
    expect(await service.findManyMarketplaceApps()).toEqual([
      { ...catalog.first, logoUrl: undefined },
      catalog.second,
      { ...catalog.third, logoUrl: undefined },
    ]);
    expect(catalog).toEqual(snapshot);
  });
});
