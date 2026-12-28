export const sanitizeURL = (link: string | null | undefined) => {
  return link
    ? link.replace(/(https?:\/\/)|(www\.)/g, '').replace(/\/$/, '')
    : '';
};

// Never disclose a customer's domain to an external logo directory.
export const getLogoUrlFromDomainName = (
  _domainName?: string,
): string | undefined => undefined;
