export const getOneleetTrustApiUrl = (
  value = process.env.CRM_DPA_TRUST_API_URL,
): string => {
  const tenant = value?.match(
    /^https:\/\/api\.oneleet\.com\/api\/v1\/tenants\/([a-z0-9][a-z0-9_-]*)\/trust$/i,
  )?.[1];

  if (!value || !tenant || ['twenty', 'twentyhq'].includes(tenant.toLowerCase())) {
    throw new Error('Configure the independent CRM OneLeet Trust Center API');
  }

  return value;
};
