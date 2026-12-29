// A company domain is not an image URL. Never disclose it to an icon service.
export const getCompanyLogoUrl = (
  _domainUrl: string | undefined,
): string | undefined => undefined;
