import { getMarketplaceSupportEmail } from 'twenty-shared/utils';

import { getPublicWebsiteHttpsDestination } from '@/platform/public-website-destination';
import { getSiteUrl } from '@/platform/seo/get-site-url';

export const dynamic = 'force-dynamic';

const headers = {
  'Content-Type': 'text/plain; charset=utf-8',
  'Cache-Control': 'no-store',
};

function getContact(value?: string) {
  if (!value?.startsWith('mailto:'))
    return getPublicWebsiteHttpsDestination(value);
  const email = getMarketplaceSupportEmail(value.slice(7));
  return email && !/[\u0000-\u001f\u007f]/.test(email)
    ? 'mailto:' + email
    : undefined;
}

export function GET() {
  const site = getSiteUrl();
  const contact = getContact(process.env.CRM_SECURITY_CONTACT);
  const policy = getPublicWebsiteHttpsDestination(
    process.env.CRM_SECURITY_POLICY_URL,
  );
  const expires = process.env.CRM_SECURITY_EXPIRES ?? '';
  const timestamp = Date.parse(expires);

  if (
    !site?.startsWith('https://') ||
    !contact ||
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().replace('.000Z', 'Z') !== expires ||
    timestamp <= Date.now() ||
    (process.env.CRM_SECURITY_POLICY_URL && !policy)
  ) {
    return new Response(null, { status: 404, headers });
  }

  const lines = [
    'Contact: ' + contact,
    'Expires: ' + expires,
    'Canonical: ' + site + '/.well-known/security.txt',
  ];
  if (policy) lines.push('Policy: ' + policy);
  return new Response(lines.join('\n') + '\n', { headers });
}
