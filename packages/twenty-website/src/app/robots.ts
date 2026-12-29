import { type MetadataRoute } from 'next';

import { getRobotsDisallowedRoutePaths } from '@/platform/routing/get-robots-disallowed-route-paths';
import { getSiteUrl } from '@/platform/seo/get-site-url';

const ALWAYS_DISALLOW: readonly string[] = ['/api/'];

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();
  if (siteUrl === undefined) return { rules: { userAgent: '*', disallow: '/' } };

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [...ALWAYS_DISALLOW, ...getRobotsDisallowedRoutePaths()],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
