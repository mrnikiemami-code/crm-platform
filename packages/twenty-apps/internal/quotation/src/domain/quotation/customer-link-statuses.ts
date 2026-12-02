// The statuses that may expose a customer link.
//
// Kept in its own module, free of `node:crypto`, because the documents register
// is a browser-bundled front component and needs these guards. The token
// machinery itself stays in customer-link-token, which only the server imports.
export const statusesAllowedForCustomerLink = [
  'READY_TO_SEND',
  'SENT',
  'CUSTOMER_ACCEPTED',
  'CUSTOMER_REJECTED',
] as const;

export type CustomerLinkableStatus =
  (typeof statusesAllowedForCustomerLink)[number];

export const canIssueCustomerLinkForStatus = (
  status: string,
): status is CustomerLinkableStatus =>
  (statusesAllowedForCustomerLink as readonly string[]).includes(status);
