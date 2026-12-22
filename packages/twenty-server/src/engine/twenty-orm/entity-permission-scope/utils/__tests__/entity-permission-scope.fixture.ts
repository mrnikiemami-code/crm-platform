import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { FieldMetadataType, MetadataReadability } from 'twenty-shared/types';

import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import {
  type EntityPermissionScopeDeclaration,
  type EntityPermissionScopeDeclarationCacheValue,
} from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-declaration.type';
import { type ObjectPermissionsWithExplicitGrants } from 'src/engine/twenty-orm/entity-permission-scope/types/object-permissions-with-explicit-grants.type';
import { type RowAccessPolicyEnvironment } from 'src/engine/twenty-orm/types/row-access-policy.type';

export const buildScopeObject = (
  id: string,
  overrides: Partial<FlatObjectMetadata> = {},
): FlatObjectMetadata =>
  ({
    id,
    universalIdentifier: `${id}-uid`,
    nameSingular: id,
    isActive: true,
    isSystem: false,
    readability: MetadataReadability.OPEN,
    ...overrides,
  }) as FlatObjectMetadata;

export const buildScopeField = (
  id: string,
  overrides: Partial<OrmFlatFieldMetadata> & Record<string, unknown>,
): OrmFlatFieldMetadata =>
  ({
    id,
    universalIdentifier: `${id}-uid`,
    name: id,
    isActive: true,
    isUnique: false,
    settings: null,
    relationTargetObjectMetadataId: null,
    ...overrides,
  }) as OrmFlatFieldMetadata;

export const toMaps = <
  TEntity extends { id: string; universalIdentifier: string },
>(
  entities: TEntity[],
) => ({
  byUniversalIdentifier: Object.fromEntries(
    entities.map((entity) => [entity.universalIdentifier, entity]),
  ),
  universalIdentifierById: Object.fromEntries(
    entities.map((entity) => [entity.id, entity.universalIdentifier]),
  ),
  universalIdentifiersByApplicationId: {},
});

export const workRecord = buildScopeObject('workRecord');
export const accessScope = buildScopeObject('accessScope');
export const tehranAnchor = buildScopeObject('tehranAnchor');
export const esfahanAnchor = buildScopeObject('esfahanAnchor');
export const plainObject = buildScopeObject('plainObject');
export const attachment = buildScopeObject('attachment', {
  universalIdentifier: STANDARD_OBJECTS.attachment.universalIdentifier,
  isSystem: true,
});
export const person = buildScopeObject('person', {
  universalIdentifier: STANDARD_OBJECTS.person.universalIdentifier,
});

export const anchorField = buildScopeField('anchorObjectUid', {
  objectMetadataId: accessScope.id,
  type: FieldMetadataType.TEXT,
  isUnique: true,
});

export const buildScopeRelationField = (
  overrides: Partial<OrmFlatFieldMetadata> & Record<string, unknown> = {},
) =>
  buildScopeField('scope', {
    objectMetadataId: workRecord.id,
    type: FieldMetadataType.RELATION,
    relationTargetObjectMetadataId: accessScope.id,
    settings: {
      relationType: 'MANY_TO_ONE',
      joinColumnName: 'scopeId',
    } as never,
    ...overrides,
  });

export const attachmentTargetField = buildScopeField('targetWorkRecord', {
  objectMetadataId: attachment.id,
  type: FieldMetadataType.MORPH_RELATION,
  relationTargetObjectMetadataId: workRecord.id,
  settings: {
    relationType: 'MANY_TO_ONE',
    joinColumnName: 'targetWorkRecordId',
  } as never,
});

export const ALL_SCOPE_OBJECTS = [
  workRecord,
  accessScope,
  tehranAnchor,
  esfahanAnchor,
  plainObject,
  attachment,
  person,
];

export const buildDeclaration = (
  overrides: Partial<EntityPermissionScopeDeclaration> = {},
): EntityPermissionScopeDeclarationCacheValue => ({
  status: 'declared',
  declaration: {
    version: 1,
    registries: [
      {
        registryObjectUniversalIdentifier: accessScope.universalIdentifier,
        anchorFieldUniversalIdentifier: anchorField.universalIdentifier,
        state: 'active',
      },
    ],
    anchors: [tehranAnchor, esfahanAnchor].map((anchor) => ({
      anchorObjectUniversalIdentifier: anchor.universalIdentifier,
      registryObjectUniversalIdentifier: accessScope.universalIdentifier,
      state: 'active' as const,
    })),
    bindings: [
      {
        businessObjectUniversalIdentifier: workRecord.universalIdentifier,
        scopeFieldUniversalIdentifier: 'scope-uid',
        registryObjectUniversalIdentifier: accessScope.universalIdentifier,
        state: 'active',
      },
    ],
    audit: [],
    ...overrides,
  },
});

export const DECLARED = buildDeclaration();

export const buildScopeEnvironment = (
  fields: OrmFlatFieldMetadata[],
  objects: FlatObjectMetadata[] = ALL_SCOPE_OBJECTS,
  declaration: EntityPermissionScopeDeclarationCacheValue = DECLARED,
): RowAccessPolicyEnvironment => ({
  isRecordSharingEnabled: false,
  entityPermissionScopeDeclaration: declaration,
  flatFieldMetadataMaps: toMaps(fields) as never,
  flatObjectMetadataMaps: toMaps(objects) as never,
  recordShareTableExpression: '"ws"."recordShare"',
  resolveTableExpression: (objectMetadataId) => `"ws"."${objectMetadataId}"`,
});

export const grant = ({
  read,
  update = false,
  explicitRead = read,
  explicitUpdate = update,
}: {
  read: boolean;
  update?: boolean;
  explicitRead?: boolean;
  explicitUpdate?: boolean;
}): ObjectPermissionsWithExplicitGrants => ({
  canReadObjectRecords: read,
  canUpdateObjectRecords: update,
  canSoftDeleteObjectRecords: false,
  canDestroyObjectRecords: false,
  explicitObjectRecordsGrants: {
    canReadObjectRecords: explicitRead,
    canUpdateObjectRecords: explicitUpdate,
  },
  restrictedFields: {},
  rowLevelPermissionPredicates: [],
  rowLevelPermissionPredicateGroups: [],
});
