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
  // set when the declaration itself cannot be trusted
  isEveryCustomObjectDenied: boolean;
  boundObjectByObjectMetadataId: Map<string, EntityPermissionScopeBoundObject>;
  registryByObjectMetadataId: Map<string, EntityPermissionScopeRegistry>;
  registryObjectMetadataIdByAnchorObjectMetadataId: Map<string, string>;
  referencesByObjectMetadataId: Map<string, EntityPermissionScopeReference[]>;
};
