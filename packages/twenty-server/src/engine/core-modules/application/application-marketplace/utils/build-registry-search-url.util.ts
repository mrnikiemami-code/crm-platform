import { getRegistryBaseUrl } from './registry-url.util';

export const buildRegistrySearchUrl = ({
  registryUrl,
  keyword,
  size,
  from,
}: {
  registryUrl: string;
  keyword: string;
  size: number;
  from: number;
}): string => {
  const url = getRegistryBaseUrl(registryUrl);

  url.pathname = `${url.pathname.replace(/\/+$/, '')}/-/v1/search`;
  url.search = new URLSearchParams({
    text: `keywords:${keyword}`,
    size: String(size),
    from: String(from),
  }).toString();

  return url.toString();
};
