import { getPublicWebsiteDestination } from '../public-website-destination.ts';

// Public origin is an explicit deployment setting, never a vendor default
// or a value derived from an incoming Host header.
export const getSiteUrl = (): string | undefined => {
  const base = getPublicWebsiteDestination(process.env.NEXT_PUBLIC_WEBSITE_URL);
  if (base === undefined) return undefined;

  const url = new URL(base);
  return url.pathname === '/' ? url.origin : undefined;
};
