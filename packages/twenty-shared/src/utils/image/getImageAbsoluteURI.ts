import { isBlockedOutboundHost } from '../isBlockedOutboundHost';

const EMPTY_IMAGE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

type getImageAbsoluteURIProps = {
  imageUrl: string;
  baseUrl: string;
};

export const getImageAbsoluteURI = ({
  imageUrl,
  baseUrl,
}: getImageAbsoluteURIProps): string => {
  const normalized = imageUrl.trim();

  if (/^(data|blob):/i.test(normalized)) {
    return imageUrl;
  }

  const absolute = /^https?:/i.test(normalized) || normalized.startsWith('//');
  const target = absolute
    ? normalized
    : '/files/' + normalized.replace(/^\//, '');

  try {
    const url = absolute
      ? new URL(target, 'https://local.invalid')
      : new URL(target, baseUrl);

    if (isBlockedOutboundHost(url.hostname)) {
      return EMPTY_IMAGE;
    }

    return absolute ? imageUrl : url.toString();
  } catch {
    return EMPTY_IMAGE;
  }
};
