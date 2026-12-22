export const ENTITY_PERMISSION_SCOPE_SETTINGS_KEY = 'entityPermissionScope';

// Stored on the scope relation field settings. Both identifiers of the
// business side are repeated so a marker copied onto another field or object
// no longer matches its host and the object fails closed
export type EntityPermissionScopeBindingSettings = {
  businessObjectUniversalIdentifier: string;
  scopeFieldUniversalIdentifier: string;
  registryAnchorFieldUniversalIdentifier: string;
};
