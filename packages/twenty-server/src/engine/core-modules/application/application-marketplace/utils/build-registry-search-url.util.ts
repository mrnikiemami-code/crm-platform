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
  const url = new URL(registryUrl);

  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new Error('Invalid registry search origin');
  }

  url.pathname = `${url.pathname.replace(/\/+$/, '')}/-/v1/search`;
  url.search = new URLSearchParams({
    text: `keywords:${keyword}`,
    size: String(size),
    from: String(from),
  }).toString();
  url.hash = '';

  return url.toString();
};
