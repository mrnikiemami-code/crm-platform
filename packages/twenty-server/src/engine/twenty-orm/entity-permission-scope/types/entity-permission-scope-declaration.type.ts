export type EntityPermissionScopeDeclarationState = 'active' | 'retired';

export type EntityPermissionScopeRegistryDeclaration = {
  registryObjectUniversalIdentifier: string;
  anchorFieldUniversalIdentifier: string;
  state: EntityPermissionScopeDeclarationState;
};

export type EntityPermissionScopeAnchorDeclaration = {
  anchorObjectUniversalIdentifier: string;
  registryObjectUniversalIdentifier: string;
  state: EntityPermissionScopeDeclarationState;
};

export type EntityPermissionScopeBindingDeclaration = {
  businessObjectUniversalIdentifier: string;
  scopeFieldUniversalIdentifier: string;
  registryObjectUniversalIdentifier: string;
  state: EntityPermissionScopeDeclarationState;
};

export type EntityPermissionScopeAuditEntry = {
  at: string;
  action: string;
  actorUserWorkspaceId: string;
  subjectUniversalIdentifier: string;
};

export type EntityPermissionScopeDeclaration = {
  version: 1;
  registries: EntityPermissionScopeRegistryDeclaration[];
  anchors: EntityPermissionScopeAnchorDeclaration[];
  bindings: EntityPermissionScopeBindingDeclaration[];
  audit: EntityPermissionScopeAuditEntry[];
};

// 'malformed' means a declaration row exists but cannot be trusted, which
// denies every ordinary custom object until an administrator repairs it
export type EntityPermissionScopeDeclarationCacheValue =
  | { status: 'absent' }
  | { status: 'malformed'; reason: string }
  | { status: 'declared'; declaration: EntityPermissionScopeDeclaration };
