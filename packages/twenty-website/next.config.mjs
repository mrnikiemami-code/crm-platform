import { fileURLToPath } from 'node:url';
import { tsImport } from 'tsx/esm/api';
import withLinariaModule from 'next-with-linaria';

// Load the existing typed, unit-tested helpers using the repository's TS ESM
// loader. Next's transpiled CommonJS config cannot safely require these ESM
// modules under Node 24.
const { WEBSITE_LOCALE_LIST } = await tsImport(
  './src/platform/i18n/website-locale-list.ts', import.meta.url,
);
const { buildLocaleRewrites } = await tsImport(
  './src/platform/routing/locale-rewrite-patterns.ts', import.meta.url,
);
const { buildWebsiteExternalRedirects } = await tsImport(
  './src/platform/routing/website-external-redirects.ts', import.meta.url,
);
const withLinaria = withLinariaModule.default ?? withLinariaModule;

const SECURITY_HEADERS = [
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=()',
  },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
];

// Skew protection: CI sets DEPLOYMENT_ID at build time so it's baked into
// prerendered HTML + the RSC payloads. The Worker reads the same value at
// runtime (via the worker env var) and routes mismatched requests to the
// matching older Worker version via its preview URL. Required whenever
// open-next.config.ts has cloudflare.skewProtection.enabled.
const deploymentId = process.env.DEPLOYMENT_ID;

/** @type {import('next-with-linaria').LinariaConfig} */
const nextConfig = {
  deploymentId,
  reactCompiler: true,
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        hostname: 'avatars.githubusercontent.com',
        pathname: '/**',
        protocol: 'https',
      },
    ],
  },
  linaria: {
    configFile: fileURLToPath(new URL('./wyw-in-js.config.cjs', import.meta.url)),
  },
  experimental: {
    swcPlugins: [
      [
        '@lingui/swc-plugin',
        {
          runtimeModules: {
            i18n: ['@lingui/core', 'i18n'],
            trans: ['@lingui/react', 'Trans'],
          },
        },
      ],
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: SECURITY_HEADERS,
      },
      {
        source: '/(images|illustrations|lottie)/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ];
  },
  // Clean public URLs: the source locale is unprefixed, other locales get a
  // short segment. Rewrites map unprefixed paths onto the internal /[locale]
  // tree; redirects canonicalize away explicit source-locale prefixes.
  async rewrites() {
    return {
      beforeFiles: buildLocaleRewrites(WEBSITE_LOCALE_LIST),
    };
  },
  async redirects() {
    return [
      ...buildWebsiteExternalRedirects(),
      // Strip the source-locale prefix: /en/foo → /foo (301).
      { source: '/en', destination: '/', statusCode: 301 },
      { source: '/en/:path*', destination: '/:path*', statusCode: 301 },
      {
        source: '/enterprise/activate',
        destination: '/organization/activate',
        permanent: true,
      },
      {
        source: `/:locale(${WEBSITE_LOCALE_LIST.join('|')})/enterprise/activate`,
        destination: '/:locale/organization/activate',
        permanent: true,
      },
      // /partners/list folded into the lead page, whose directory zone is the
      // same grid. Both the unprefixed and the locale-prefixed URLs were in the
      // sitemap, so both need the 308.
      { source: '/partners/list', destination: '/partners', permanent: true },
      {
        source: `/:locale(${WEBSITE_LOCALE_LIST.join('|')})/partners/list`,
        destination: '/:locale/partners',
        permanent: true,
      },
      {
        source: '/resources/why-twenty',
        destination: '/why-twenty',
        permanent: true,
      },
      {
        source: '/story',
        destination: '/why-twenty',
        permanent: true,
      },
      {
        source: '/case-studies/9-dots-story',
        destination: '/customers/9dots',
        permanent: true,
      },
      {
        source: '/case-studies/act-immi-story',
        destination: '/customers/act-education',
        permanent: true,
      },
      {
        source: '/case-studies/:slug*',
        destination: '/customers',
        permanent: true,
      },
      {
        source: '/implementation-services',
        destination: '/partners',
        permanent: true,
      },
      {
        source: '/onboarding-packages',
        destination: '/partners',
        permanent: true,
      },
    ];
  },
};

export default withLinaria(nextConfig);

// Binds the Cloudflare dev context (R2 incremental cache, env vars) into
// `next dev` so local runs mirror the deployed OpenNext worker.
if (process.env.NODE_ENV === 'development') {
  const { initOpenNextCloudflareForDev } = await import('@opennextjs/cloudflare');
  initOpenNextCloudflareForDev();
}
