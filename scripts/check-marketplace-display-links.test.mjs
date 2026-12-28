// Node 24, no dependencies or external traffic.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const source = (path) => new URL(path, import.meta.url).href;
const directory =
  'packages/twenty-server/src/engine/core-modules/application/application-marketplace/utils/';
const website = source('../' + directory + 'get-registry-website-url.util.ts');
const host = source('../packages/twenty-shared/src/utils/isBlockedOutboundHost.ts');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'twenty-shared/utils') {
      return nextResolve(host, context);
    }
    if (specifier.endsWith('/get-registry-website-url.util')) {
      return nextResolve(website, context);
    }
    return nextResolve(specifier, context);
  },
});

const { getRegistryWebsiteUrl } = await import(website);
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
