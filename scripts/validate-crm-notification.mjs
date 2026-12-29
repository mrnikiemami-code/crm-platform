import { pathToFileURL } from 'node:url';

import { isBlockedOutboundHost } from '../packages/twenty-shared/src/utils/isBlockedOutboundHost.ts';

export function validateNotificationUrl(value) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value) || /[\s\u0000-\u001f\u007f\\]/.test(value)) {
    throw new Error('Invalid CRM notification receiver');
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Invalid CRM notification receiver');
  }
  if (url.username || url.password || url.hash || isBlockedOutboundHost(url.hostname)) {
    throw new Error('Invalid CRM notification receiver');
  }
  return url.href;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(validateNotificationUrl(process.env.CRM_WEBHOOK));
}
