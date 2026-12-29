import { RESERVED_SUBDOMAINS } from 'twenty-shared/constants';
import { isValidCrmSubdomain } from 'twenty-shared/utils';

export const isSubdomainValid = (subdomain: string) => {
  return (
    isValidCrmSubdomain(subdomain) &&
    !RESERVED_SUBDOMAINS.includes(subdomain.toLowerCase())
  );
};
