import { type ObjectLiteral } from 'typeorm';

import {
  type ObjectsPermissions,
  type RecordGqlOperationFilter,
} from 'twenty-shared/types';

import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type EntityPermissionScopeDeclarationCacheValue } from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-declaration.type';
import { type OperationType } from 'src/engine/twenty-orm/repository/permissions.utils';
import { type WorkspaceRelationShape } from 'src/engine/twenty-orm/table-shape/types/workspace-table-shape.type';

export type SqlCondition = { sql: string; parameters: ObjectLiteral };

// one budget for every record access policy compiled for a single query, the
// referenced objects included; an exhausted evaluation denies
export type RecordAccessEvaluation = {
  subqueryCount: number;
  maxSubqueryCount: number;
  isExhausted: boolean;
  parentFieldUniversalIdentifiers?: string[];
};

export type RowAccessPolicy =
  | { kind: 'open' }
  | { kind: 'denied' }
  | { kind: 'gated'; condition: SqlCondition };

export type RowAccessPolicySubject = {
  objectsPermissions: ObjectsPermissions | undefined;
  principalIds: string[] | undefined;
  // taken from the server-side auth context only; member and creator rules
  // never match without it
  workspaceMemberId?: string;
  isOwningApplication: (objectMetadata: FlatObjectMetadata) => boolean;
  resolveRowLevelPermissionRecordFilter: (
    objectMetadata: FlatObjectMetadata,
  ) => RecordGqlOperationFilter | null;
};

export type RowAccessPolicyEnvironment = {
  isRecordSharingEnabled: boolean;
  entityPermissionScopeDeclaration: EntityPermissionScopeDeclarationCacheValue;
  flatFieldMetadataMaps: FlatEntityMaps<OrmFlatFieldMetadata>;
  flatObjectMetadataMaps: FlatEntityMaps<FlatObjectMetadata>;
  recordShareTableExpression: string;
  resolveTableExpression: (objectMetadataId: string) => string;
};

export type RowAccessPolicyContext = {
  subject: RowAccessPolicySubject;
  environment: RowAccessPolicyEnvironment;
};

export type RowAccessPolicyTarget = {
  tableAlias: string;
  flatObjectMetadata: FlatObjectMetadata;
  operationType: OperationType;
  depth: number;
  joinParentRelationShape?: WorkspaceRelationShape;
  // objects whose record access policy is already being compiled above this
  // target; reaching one again is a cycle and denies
  visitedObjectMetadataIds?: ReadonlySet<string>;
  evaluation?: RecordAccessEvaluation;
};
