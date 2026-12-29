import {
  discoveryHeaders,
  getDiscoveryLinks,
  unavailable,
} from '@/platform/crm-discovery';

export const dynamic = 'force-dynamic';

// The API owns the protocol/version. Never proxy credentials or redirect a
// caller to an origin inferred from the request. A shared host must route
// this path to the API before Next.js.
export async function GET(request: Request) {
  const links = getDiscoveryLinks();
  if (!links) return unavailable();
  const current = new URL(request.url);
  const card = new URL(links.card);
  if (current.origin === card.origin && current.pathname === card.pathname)
    return unavailable();
  return new Response(null, {
    status: 307,
    headers: { ...discoveryHeaders, Location: links.card },
  });
}
