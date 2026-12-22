export type EntityPermissionScopeBoundObject =
  | {
      kind: 'bound';
      objectMetadataId: string;
      scopeFieldMetadataId: string;
      scopeJoinColumnName: string;
      registryObjectMetadataId: string;
    }
  | { kind: 'invalid'; objectMetadataId: string; reason: string };

export type EntityPermissionScopeRegistry =
  | {
      kind: 'registry';
      objectMetadataId: string;
      anchorColumnName: string;
    }
  | { kind: 'invalid'; objectMetadataId: string; reason: string };

export type EntityPermissionScopeReference = {
  joinColumnName: string;
  targetObjectMetadataId: string;
};

export type EntityPermissionScopeIndex = {
  boundObjectByObjectMetadataId: Map<string, EntityPermissionScopeBoundObject>;
  registryByObjectMetadataId: Map<string, EntityPermissionScopeRegistry>;
  referencesByObjectMetadataId: Map<string, EntityPermissionScopeReference[]>;
};
