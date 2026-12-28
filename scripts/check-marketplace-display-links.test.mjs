// Node 24, no dependencies or external traffic.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const source = (path) => new URL(path, import.meta.url).href;
const directory =
  'packages/twenty-server/src/engine/core-modules/application/application-marketplace/utils/';
const website = source('../' + directory + 'get-registry-website-url.util.ts');
const host = source('../packages/twenty-shared/src/utils/isBlockedOutboundHost.ts');
const display = source('../packages/twenty-shared/src/utils/getMarketplaceDisplayLinks.ts');
const logo = source('../packages/twenty-front/src/modules/applications/utils/getApplicationDisplayLogoUrl.ts');
const absoluteImage = source('../packages/twenty-front/src/utils/image/getAbsoluteImageUrl.ts');
const imageUri = source('../packages/twenty-shared/src/utils/image/getImageAbsoluteURI.ts');
// Only the config and tiny guards dependency are fixtures; execute the real
// logo resolver, shared image URI helper, and display policy together.
const config = 'data:text/javascript,' + encodeURIComponent(
  "export const REACT_APP_SERVER_BASE_URL = 'https://crm.example.invalid';",
);
const guards = 'data:text/javascript,' + encodeURIComponent(
  "export const isNonEmptyString = value => typeof value === 'string' && value.length > 0;",
);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'twenty-shared/utils') {
      return nextResolve(context.parentURL === absoluteImage ? imageUri : display, context);
    }
    if (specifier === '~/utils/image/getAbsoluteImageUrl' && context.parentURL === logo) {
      return nextResolve(absoluteImage, context);
    }
    if (context.parentURL === absoluteImage && specifier === '~/config') {
      return nextResolve(config, context);
    }
    if (context.parentURL === absoluteImage && specifier === '@sniptt/guards') {
      return nextResolve(guards, context);
    }
    if (context.parentURL === imageUri && specifier === '../isBlockedOutboundHost') {
      return nextResolve(host, context);
    }
    if (specifier === './isBlockedOutboundHost' && context.parentURL === display) {
      return nextResolve(host, context);
    }
    if (specifier.endsWith('/get-registry-website-url.util')) {
      return nextResolve(website, context);
    }
    return nextResolve(specifier, context);
  },
});

const { getRegistryWebsiteUrl } = await import(website);
const { getMarketplaceMarkdownHref, getMarketplaceDisplayHttpUrl } = await import(display);
const { getApplicationDisplayLogoUrl } = await import(logo);
const {
  getMarketplaceDisplayAssetUrl,
  getMarketplaceDisplayManifest,
  getMarketplaceSupportEmail,
} = await import(source('../' + directory + 'get-marketplace-display-links.util.ts'));

test('upstream DNS domains are not emitted, including case, subdomains and IDNA dots', () => {
  for (const url of [
    'https://twenty.com/support',
    'https://WWW.TWENTY.COM./support',
    'https://twenty\u3002dev/docs',
    'https://cdn.withtwenty.com/image.svg',
    'https://twentyhq.github.io/docs',
    'https://twenty-main.com/docs',
    'https://preview.twentyhq.workers.dev/docs',
  ]) {
    assert.equal(getRegistryWebsiteUrl(url), undefined, url);
  }
});

test('known upstream GitHub namespace is blocked only on its shared services', () => {
  for (const url of [
    'https://github.com/twentyhq/twenty/issues',
    'https://github.com./%54wentyHQ%2Ftwenty/issues',
    'https://www.github.com/orgs/twentyhq',
    'https://raw.githubusercontent.com/twentyhq/twenty/main/logo.svg',
    'https://api.github.com/repos/twentyhq/twenty',
    'https://api.github.com/orgs/twentyhq',
    'https://api.github.com/users/twentyhq',
    'https://codeload.github.com/twentyhq/twenty/tar.gz/main',
  ]) {
    assert.equal(getRegistryWebsiteUrl(url), undefined, url);
  }
});

test('third-party links and similarly named repositories remain valid', () => {
  for (const url of [
    'https://github.com/independent/twentyhq/issues',
    'https://github.com/twentyhq-community/app',
    'https://raw.githubusercontent.com/independent/app/main/logo.svg',
    'https://api.github.com/repos/independent/twentyhq',
    'https://github.com.example.invalid/twentyhq/twenty',
    'https://twenty.com.example.invalid/support',
    'https://images.example.invalid/logo.svg?sig=a%2Fb',
    'https://www.npmjs.com/package/@independent/app',
  ]) {
    assert.equal(getRegistryWebsiteUrl(url), url);
  }
});

test('invalid, non-HTTP and credential-bearing display links fail safely', () => {
  for (const url of [
    'javascript:alert(1)',
    'data:image/svg+xml,example',
    '//github.com/independent/app',
    'https://user:secret@images.example.invalid/logo.svg',
    'not a link',
    'https://github.com/%zz',
    null,
    undefined,
  ]) {
    assert.equal(getRegistryWebsiteUrl(url), undefined);
  }
});

test('registry homepage fallback retains independently valid package pages', () => {
  const page = 'https://www.npmjs.com/package/@independent/app';
  assert.equal(getRegistryWebsiteUrl('https://twenty.com', page), page);
  assert.equal(getRegistryWebsiteUrl('bad url', page), page);
  assert.equal(getRegistryWebsiteUrl(page, 'https://twenty.com'), page);
  assert.equal(getRegistryWebsiteUrl('https://twenty.com', 'https://github.com/twentyhq/twenty'), undefined);
});

test('support email is a bare address; upstream and injected recipients are suppressed', () => {
  for (const email of [
    'help@twenty.com',
    'help@SUPPORT.TWENTY.DEV.',
    'mailto:help@example.invalid',
    'help@example.invalid?bcc=help@twenty.com',
    'help%0a@example.invalid',
    'help@example.invalid\n',
    'help@example.invalid\r\n',
    'help@example.invalid,help@twenty.com',
    'help @example.invalid',
    'help@...',
    '',
    null,
  ]) {
    assert.equal(getMarketplaceSupportEmail(email), undefined);
  }
  for (const email of ['help+app@example.invalid', 'help@twenty.com.example.invalid']) {
    assert.equal(getMarketplaceSupportEmail(email), email);
  }
});

test('cached assets retain local routes and approved absolute URLs', () => {
  for (const asset of [
    '/files/application-registrations/id/public/logo.svg',
    'https://crm.example.invalid/files/logo.svg',
    'https://images.example.invalid/logo.svg?sig=1',
  ]) {
    assert.equal(getMarketplaceDisplayAssetUrl(asset), asset);
  }
  assert.equal(getMarketplaceDisplayAssetUrl('public/logo.svg'), undefined);
  assert.equal(getMarketplaceDisplayAssetUrl('public/logo.svg', true), 'public/logo.svg');
});

test('cached and manifest assets cannot restore external upstream URLs or unsafe schemes', () => {
  for (const asset of [
    'https://cdn.twenty.com/logo.svg',
    'https://raw.githubusercontent.com/twentyhq/twenty/main/logo.svg',
    '//twenty.com/logo.svg',
    '/\\twenty.com/logo.svg',
    ' https://twenty.com/logo.svg',
    'java\nscript:alert(1)',
    'https://user:secret@images.example.invalid/logo.svg',
    'data:image/svg+xml,example',
    '',
    null,
  ]) {
    assert.equal(getMarketplaceDisplayAssetUrl(asset), undefined);
    assert.equal(getMarketplaceDisplayAssetUrl(asset, true), undefined);
  }
});

test('legacy manifest projection filters only display fields without mutating stored data', () => {
  const stored = {
    application: {
      universalIdentifier: 'app-id',
      defaultRoleUniversalIdentifier: 'role-id',
      websiteUrl: 'https://twenty.com/docs',
      issueReportUrl: 'https://github.com/twentyhq/twenty/issues',
      emailSupport: 'help@twenty.com',
      logo: 'public/logo.svg',
      logoUrl: 'https://images.twenty.com/logo.svg',
      screenshots: ['https://twenty.com/old.png', 'public/old.png'],
      galleryImages: [
        'https://raw.githubusercontent.com/twentyhq/twenty/main/logo.svg',
        'https://images.example.invalid/ok.png',
        'public/gallery.png',
      ],
      termsUrl: 'https://www.twenty.com/terms',
      aboutDescription: 'Original developer text',
      billing: { description: 'Original billing terms' },
    },
    roles: [{ universalIdentifier: 'role-id', canDestroyAllObjectRecords: false }],
    objects: [{ universalIdentifier: 'object-id' }],
    fields: [{ universalIdentifier: 'field-id' }],
    logicFunctions: [{ universalIdentifier: 'logic-id' }],
    publicAssets: [{ path: 'public/logo.svg' }],
  };
  const snapshot = structuredClone(stored);
  Object.freeze(stored.application.galleryImages);
  Object.freeze(stored.application.screenshots);
  Object.freeze(stored.application);
  Object.freeze(stored);

  const display = getMarketplaceDisplayManifest(stored);
  assert.notEqual(display, stored);
  assert.notEqual(display.application, stored.application);
  assert.equal(display.application.websiteUrl, undefined);
  assert.equal(display.application.issueReportUrl, undefined);
  assert.equal(display.application.emailSupport, undefined);
  assert.equal(display.application.logoUrl, undefined);
  assert.equal(display.application.logo, 'public/logo.svg');
  assert.deepEqual(display.application.screenshots, ['public/old.png']);
  assert.deepEqual(display.application.galleryImages, ['https://images.example.invalid/ok.png', 'public/gallery.png']);

  for (const key of ['universalIdentifier', 'defaultRoleUniversalIdentifier', 'termsUrl', 'aboutDescription', 'billing']) {
    assert.equal(display.application[key], stored.application[key]);
  }
  for (const key of ['roles', 'objects', 'fields', 'logicFunctions', 'publicAssets']) {
    assert.equal(display[key], stored[key]);
  }
  assert.deepEqual(stored, snapshot);
});

test('independent manifest links survive, missing legacy fields remain optional', () => {
  const application = {
    websiteUrl: 'https://developer.example.invalid/',
    issueReportUrl: 'https://github.com/independent/app/issues',
    emailSupport: 'help@developer.example.invalid',
    termsUrl: 'https://developer.example.invalid/legal',
    logoUrl: 'https://images.example.invalid/logo.svg',
  };
  const display = getMarketplaceDisplayManifest({ application }).application;
  for (const field of Object.keys(application)) {
    assert.equal(display[field], application[field]);
  }
  assert.equal(display.galleryImages, undefined);
  assert.equal(display.screenshots, undefined);
  assert.equal(getMarketplaceDisplayManifest(null), undefined);
  assert.equal(getMarketplaceDisplayManifest(undefined), undefined);
  assert.deepEqual(getMarketplaceDisplayManifest({ roles: [] }), { roles: [] });
  assert.equal(
    getMarketplaceDisplayManifest({ application: { galleryImages: 'invalid' } })
      .application.galleryImages,
    undefined,
  );
});

test('Marketplace Markdown disables direct branded hyperlinks and bare hosts', () => {
  for (const href of [
    'twenty.com/docs',
    'https://TWENTY.COM./docs',
    'https://github.com/%74wentyhq/twenty/issues',
    'https://raw.githubusercontent.com/twentyhq/twenty/main/logo.png',
    'mailto:help@twenty.dev',
    'mailto:help%40twenty.com',
    '//twenty.com/docs',
    '/\\twenty.com/docs',
    'javascript:alert(1)',
    'https://user:password@developer.example.invalid/',
    'mailto:help@example.invalid?bcc=help@twenty.com',
    'mailto:help%0a@example.invalid',
  ]) {
    assert.equal(getMarketplaceMarkdownHref(href), undefined, href);
  }
});

test('Marketplace Markdown preserves independent links, safe local paths, and support', () => {
  for (const [href, expected] of [
    ['developer.example.invalid/docs', 'https://developer.example.invalid/docs'],
    ['https://github.com/independent/twentyhq/issues', 'https://github.com/independent/twentyhq/issues'],
    ['https://example.invalid/?signature=1', 'https://example.invalid/?signature=1'],
    ['/settings/apps', '/settings/apps'],
    ['mailto:help%2Bapp%40example.invalid', 'mailto:help+app@example.invalid'],
    ['tel:+12025550101', 'tel:+12025550101'],
  ]) {
    assert.equal(getMarketplaceMarkdownHref(href), expected, href);
  }
});

test('only the exact explicitly declared legal URL is exempt in Marketplace Markdown', () => {
  const terms = 'https://www.twenty.com/terms';
  assert.equal(getMarketplaceMarkdownHref(terms, terms), terms);
  assert.equal(getMarketplaceMarkdownHref(terms), undefined);
  assert.equal(getMarketplaceMarkdownHref('https://www.twenty.com/docs', terms), undefined);
  assert.equal(getMarketplaceMarkdownHref(terms + '?different=1', terms), undefined);
  assert.equal(getMarketplaceMarkdownHref('javascript:alert(1)', 'javascript:alert(1)'), undefined);
  assert.equal(getMarketplaceMarkdownHref('https://user:secret@www.twenty.com/terms', terms), undefined);
  // The server and non-legal display surfaces never use this exception.
  assert.equal(getMarketplaceDisplayHttpUrl(terms), undefined);
});

test('the registry helper delegates to the same shared policy as display clients', () => {
  for (const href of [
    'https://twenty.com/docs',
    'https://github.com/twentyhq/twenty',
    'https://github.com/independent/twentyhq',
    'https://example.invalid/',
    'javascript:alert(1)',
  ]) {
    assert.equal(getRegistryWebsiteUrl(href), getMarketplaceDisplayHttpUrl(href));
  }
});

test('final installed application logo resolution blocks stale shared-host vendor assets', () => {
  assert.equal(
    getApplicationDisplayLogoUrl('https://raw.githubusercontent.com/twentyhq/twenty/main/logo.png'),
    undefined,
  );
  assert.equal(getApplicationDisplayLogoUrl('//images.example.invalid/logo.png'), undefined);
  assert.equal(
    getApplicationDisplayLogoUrl('https://user:secret@images.example.invalid/logo.png'),
    undefined,
  );
  assert.match(
    getApplicationDisplayLogoUrl('https://cdn.twenty.com/logo.png'),
    /^data:image\/gif;base64,/,
  );
});

test('final application logo resolution keeps stored files, independent assets and local previews', () => {
  assert.equal(
    getApplicationDisplayLogoUrl('applications/id/logo.svg'),
    'https://crm.example.invalid/files/applications/id/logo.svg',
  );
  assert.equal(
    getApplicationDisplayLogoUrl('https://raw.githubusercontent.com/independent/app/main/logo.png'),
    'https://raw.githubusercontent.com/independent/app/main/logo.png',
  );
  assert.equal(
    getApplicationDisplayLogoUrl('blob:https://crm.example.invalid/preview'),
    'blob:https://crm.example.invalid/preview',
  );
  assert.equal(getApplicationDisplayLogoUrl(undefined), undefined);
});
