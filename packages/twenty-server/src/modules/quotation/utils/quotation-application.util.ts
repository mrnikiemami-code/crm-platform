import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';

// The installed Quotation application's stable universal identifier.
export const QUOTATION_APPLICATION_UNIVERSAL_IDENTIFIER = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';

export const isQuotationApplication = (authContext: WorkspaceAuthContext): boolean =>
  authContext.type === 'application' &&
  authContext.application.universalIdentifier === QUOTATION_APPLICATION_UNIVERSAL_IDENTIFIER;
