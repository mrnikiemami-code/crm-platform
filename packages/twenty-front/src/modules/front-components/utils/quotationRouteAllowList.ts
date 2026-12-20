// Allow-list of Quotation UI actions a front component may run as the signed-in user.
// Same narrow-bridge idea as Communication: the host pins the route; the worker
// only names an action.

export const ALLOWED_QUOTATION_ACTIONS = [
  'get-lifecycle',
  'transition',
  'generate-pdf',
  'create-customer-link',
  'revoke-customer-link',
  'share-quotation',
  'accounting-documents-list',
  // Draft save must run as the signed-in user so Nest can resolve roleId for RLS.
  // The application-token logic-function path cannot supply an actor role.
  'save-draft',
  'catalog-picker-page',
  'catalog-picker-lists',
  'catalog-picker-transition-preview',
  'price-list-members-page',
  'price-list-candidates-page',
  'price-list-member-save',
  'price-list-member-remove',
  'price-list-workspace',
  'price-list-version-create',
  'price-list-version-save',
  'price-list-version-publish',
  'quotation-issuer-profile-get',
  'quotation-issuer-profile-save',
  'quotation-seller-picker-page',
  'accounting-connection-visitor-mappings-get',
  'accounting-connection-visitor-mappings-save',
  'accounting-connection-sales-representatives-get',
  'accounting-connection-sales-representatives-save',
  'quotation-sales-representative-page',
] as const;

export type AllowedQuotationAction = (typeof ALLOWED_QUOTATION_ACTIONS)[number];

const ALLOWED_ACTIONS: ReadonlySet<string> = new Set(ALLOWED_QUOTATION_ACTIONS);

export const isAllowedQuotationAction = (
  action: unknown,
): action is AllowedQuotationAction =>
  typeof action === 'string' && ALLOWED_ACTIONS.has(action);
