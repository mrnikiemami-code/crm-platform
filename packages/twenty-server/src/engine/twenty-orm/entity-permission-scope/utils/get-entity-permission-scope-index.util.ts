import { isNonEmptyString } from '@sniptt/guards';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { FieldMetadataType } from 'twenty-shared/types';
import { isDefined, isPlainObject } from 'twenty-shared/utils';

import { RelationType } from 'src/engine/metadata-modules/field-metadata/interfaces/relation-type.interface';
import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import {
  type EntityPermissionScopeBindingDeclaration,
  type EntityPermissionScopeDeclarationCacheValue,
  type EntityPermissionScopeRegistryDeclaration,
} from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-declaration.type';
import {
  type EntityPermissionScopeBoundObject,
  type EntityPermissionScopeIndex,
  type EntityPermissionScopeReference,
  type EntityPermissionScopeRegistry,
} from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-index.type';

type FieldMetadataMaps = Pick<
  FlatEntityMaps<OrmFlatFieldMetadata>,
  'byUniversalIdentifier' | 'universalIdentifierById'
>;
type ObjectMetadataMaps = Pick<
  FlatEntityMaps<FlatObjectMetadata>,
  'byUniversalIdentifier' | 'universalIdentifierById'
>;

const STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS = new Set<string>(
  Object.values(STANDARD_OBJECTS).map(
    (standardObject) => standardObject.universalIdentifier,
  ),
);

const buildEmptyIndex = (): EntityPermissionScopeIndex => ({
  isEveryCustomObjectDenied: false,
  boundObjectByObjectMetadataId: new Map(),
  registryByObjectMetadataId: new Map(),
  registryObjectMetadataIdByAnchorObjectMetadataId: new Map(),
  referencesByObjectMetadataId: new Map(),
});

const EMPTY_INDEX = buildEmptyIndex();

const indexCache = new WeakMap<
  EntityPermissionScopeDeclarationCacheValue,
  WeakMap<
    FieldMetadataMaps,
    WeakMap<ObjectMetadataMaps, EntityPermissionScopeIndex>
  >
>();

export const isOrdinaryCustomObject = (
  flatObjectMetadata: FlatObjectMetadata | undefined,
): flatObjectMetadata is FlatObjectMetadata =>
  isDefined(flatObjectMetadata) &&
  flatObjectMetadata.isActive &&
  !flatObjectMetadata.isSystem &&
  !STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS.has(
    flatObjectMetadata.universalIdentifier,
  );

const readRelationSettings = (
  flatFieldMetadata: OrmFlatFieldMetadata,
): { relationType?: unknown; joinColumnName?: unknown } =>
  isPlainObject(flatFieldMetadata.settings)
    ? (flatFieldMetadata.settings as {
        relationType?: unknown;
        joinColumnName?: unknown;
      })
    : {};

const groupBy = <TItem>(
  items: TItem[],
  getKey: (item: TItem) => string,
): Map<string, TItem[]> => {
  const groups = new Map<string, TItem[]>();

  for (const item of items) {
    groups.set(getKey(item), [...(groups.get(getKey(item)) ?? []), item]);
  }

  return groups;
};

type IndexBuildContext = {
  flatObjectMetadataMaps: ObjectMetadataMaps;
  flatFieldMetadataMaps: FieldMetadataMaps;
  objectIdsWithFilesField: Set<string>;
};

const validateRegistry = (
  registryObject: FlatObjectMetadata,
  declarations: EntityPermissionScopeRegistryDeclaration[],
  { flatFieldMetadataMaps, objectIdsWithFilesField }: IndexBuildContext,
): EntityPermissionScopeRegistry => {
  const invalid = (reason: string): EntityPermissionScopeRegistry => ({
    kind: 'invalid',
    objectMetadataId: registryObject.id,
    reason,
  });

  if (declarations.length !== 1) {
    return invalid('ambiguous registry declaration');
  }

  const [declaration] = declarations;

  if (declaration.state !== 'active') {
    return invalid('registry is retired');
  }

  if (!isOrdinaryCustomObject(registryObject)) {
    return invalid('registry object is not an active custom object');
  }

  if (objectIdsWithFilesField.has(registryObject.id)) {
    return invalid('registry object holds a files field');
  }

  const anchorField =
    flatFieldMetadataMaps.byUniversalIdentifier[
      declaration.anchorFieldUniversalIdentifier
    ];

  // the unique anchor key is what keeps one registry row per anchor,
  // including under concurrent creates
  if (
    !isDefined(anchorField) ||
    !anchorField.isActive ||
    anchorField.type !== FieldMetadataType.TEXT ||
    anchorField.isUnique !== true ||
    anchorField.objectMetadataId !== registryObject.id
  ) {
    return invalid('registry anchor field is not an active unique text field');
  }

  return {
    kind: 'registry',
    objectMetadataId: registryObject.id,
    anchorColumnName: anchorField.name,
  };
};

const validateBinding = (
  businessObject: FlatObjectMetadata,
  declarations: EntityPermissionScopeBindingDeclaration[],
  registryByObjectMetadataId: Map<string, EntityPermissionScopeRegistry>,
  {
    flatObjectMetadataMaps,
    flatFieldMetadataMaps,
    objectIdsWithFilesField,
  }: IndexBuildContext,
): EntityPermissionScopeBoundObject => {
  const invalid = (reason: string): EntityPermissionScopeBoundObject => ({
    kind: 'invalid',
    objectMetadataId: businessObject.id,
    reason,
  });

  if (declarations.length !== 1) {
    return invalid('ambiguous binding declaration');
  }

  const [declaration] = declarations;

  if (declaration.state !== 'active') {
    return invalid('binding is retired');
  }

  if (!isOrdinaryCustomObject(businessObject)) {
    return invalid('business object is not an active custom object');
  }

  if (objectIdsWithFilesField.has(businessObject.id)) {
    return invalid('business object holds a files field');
  }

  const registryObject =
    flatObjectMetadataMaps.byUniversalIdentifier[
      declaration.registryObjectUniversalIdentifier
    ];

  if (
    !isDefined(registryObject) ||
    registryObject.id === businessObject.id ||
    registryByObjectMetadataId.get(registryObject.id)?.kind !== 'registry'
  ) {
    return invalid('registry is not valid');
  }

  const scopeField =
    flatFieldMetadataMaps.byUniversalIdentifier[
      declaration.scopeFieldUniversalIdentifier
    ];

  if (!isDefined(scopeField)) {
    return invalid('scope field is missing');
  }

  const { relationType, joinColumnName } = readRelationSettings(scopeField);

  if (
    scopeField.objectMetadataId !== businessObject.id ||
    !scopeField.isActive ||
    scopeField.type !== FieldMetadataType.RELATION ||
    relationType !== RelationType.MANY_TO_ONE ||
    !isNonEmptyString(joinColumnName) ||
    scopeField.relationTargetObjectMetadataId !== registryObject.id
  ) {
    return invalid('scope field is not an active many-to-one to the registry');
  }

  return {
    kind: 'bound',
    objectMetadataId: businessObject.id,
    scopeFieldMetadataId: scopeField.id,
    scopeJoinColumnName: joinColumnName,
    registryObjectMetadataId: registryObject.id,
  };
};

const buildReferences = ({
  flatFieldMetadatas,
  scopedObjectIds,
  scopeFieldIds,
}: {
  flatFieldMetadatas: OrmFlatFieldMetadata[];
  scopedObjectIds: Set<string>;
  scopeFieldIds: Set<string>;
}): Map<string, EntityPermissionScopeReference[]> => {
  const referencesByObjectMetadataId = new Map<
    string,
    EntityPermissionScopeReference[]
  >();

  for (const flatFieldMetadata of flatFieldMetadatas) {
    if (
      scopeFieldIds.has(flatFieldMetadata.id) ||
      !isDefined(flatFieldMetadata.relationTargetObjectMetadataId) ||
      !scopedObjectIds.has(flatFieldMetadata.relationTargetObjectMetadataId) ||
      (flatFieldMetadata.type !== FieldMetadataType.RELATION &&
        flatFieldMetadata.type !== FieldMetadataType.MORPH_RELATION)
    ) {
      continue;
    }

    const { relationType, joinColumnName } =
      readRelationSettings(flatFieldMetadata);

    if (
      relationType !== RelationType.MANY_TO_ONE ||
      !isNonEmptyString(joinColumnName)
    ) {
      continue;
    }

    referencesByObjectMetadataId.set(flatFieldMetadata.objectMetadataId, [
      ...(referencesByObjectMetadataId.get(
        flatFieldMetadata.objectMetadataId,
      ) ?? []),
      {
        joinColumnName,
        targetObjectMetadataId:
          flatFieldMetadata.relationTargetObjectMetadataId,
      },
    ]);
  }

  return referencesByObjectMetadataId;
};

const buildEntityPermissionScopeIndex = ({
  flatObjectMetadataMaps,
  flatFieldMetadataMaps,
  declaration: declarationCacheValue,
}: {
  flatObjectMetadataMaps: ObjectMetadataMaps;
  flatFieldMetadataMaps: FieldMetadataMaps;
  declaration: EntityPermissionScopeDeclarationCacheValue;
}): EntityPermissionScopeIndex => {
  if (declarationCacheValue.status === 'absent') {
    return EMPTY_INDEX;
  }

  const flatFieldMetadatas = Object.values(
    flatFieldMetadataMaps.byUniversalIdentifier,
  ).filter(isDefined);

  if (declarationCacheValue.status === 'malformed') {
    const customObjectIds = new Set(
      Object.values(flatObjectMetadataMaps.byUniversalIdentifier)
        .filter(isOrdinaryCustomObject)
        .map((flatObjectMetadata) => flatObjectMetadata.id),
    );

    return {
      ...buildEmptyIndex(),
      isEveryCustomObjectDenied: true,
      referencesByObjectMetadataId: buildReferences({
        flatFieldMetadatas,
        scopedObjectIds: customObjectIds,
        scopeFieldIds: new Set(),
      }),
    };
  }

  const { declaration } = declarationCacheValue;
  const buildContext: IndexBuildContext = {
    flatObjectMetadataMaps,
    flatFieldMetadataMaps,
    objectIdsWithFilesField: new Set(
      flatFieldMetadatas
        .filter(
          (flatFieldMetadata) =>
            flatFieldMetadata.isActive &&
            flatFieldMetadata.type === FieldMetadataType.FILES,
        )
        .map((flatFieldMetadata) => flatFieldMetadata.objectMetadataId),
    ),
  };

  const registryByObjectMetadataId = new Map<
    string,
    EntityPermissionScopeRegistry
  >();

  for (const [registryUniversalIdentifier, declarations] of groupBy(
    declaration.registries,
    (registry) => registry.registryObjectUniversalIdentifier,
  )) {
    const registryObject =
      flatObjectMetadataMaps.byUniversalIdentifier[registryUniversalIdentifier];

    // a declaration whose object no longer exists has nothing left to protect
    if (!isDefined(registryObject)) {
      continue;
    }

    registryByObjectMetadataId.set(
      registryObject.id,
      validateRegistry(registryObject, declarations, buildContext),
    );
  }

  const boundObjectByObjectMetadataId = new Map<
    string,
    EntityPermissionScopeBoundObject
  >();

  for (const [businessUniversalIdentifier, declarations] of groupBy(
    declaration.bindings,
    (binding) => binding.businessObjectUniversalIdentifier,
  )) {
    const businessObject =
      flatObjectMetadataMaps.byUniversalIdentifier[businessUniversalIdentifier];

    if (!isDefined(businessObject)) {
      continue;
    }

    boundObjectByObjectMetadataId.set(
      businessObject.id,
      validateBinding(
        businessObject,
        declarations,
        registryByObjectMetadataId,
        buildContext,
      ),
    );
  }

  for (const registryId of registryByObjectMetadataId.keys()) {
    if (boundObjectByObjectMetadataId.has(registryId)) {
      const reason = 'object is both registry and business object';

      registryByObjectMetadataId.set(registryId, {
        kind: 'invalid',
        objectMetadataId: registryId,
        reason,
      });
      boundObjectByObjectMetadataId.set(registryId, {
        kind: 'invalid',
        objectMetadataId: registryId,
        reason,
      });
    }
  }

  const scopedObjectIds = new Set([
    ...boundObjectByObjectMetadataId.keys(),
    ...registryByObjectMetadataId.keys(),
  ]);

  const registryObjectMetadataIdByAnchorObjectMetadataId = new Map<
    string,
    string
  >();

  for (const [anchorUniversalIdentifier, declarations] of groupBy(
    declaration.anchors.filter((anchor) => anchor.state === 'active'),
    (anchor) => anchor.anchorObjectUniversalIdentifier,
  )) {
    const anchorObject =
      flatObjectMetadataMaps.byUniversalIdentifier[anchorUniversalIdentifier];
    const registryObject =
      flatObjectMetadataMaps.byUniversalIdentifier[
        declarations[0].registryObjectUniversalIdentifier
      ];

    if (
      declarations.length !== 1 ||
      !isOrdinaryCustomObject(anchorObject) ||
      scopedObjectIds.has(anchorObject.id) ||
      !isDefined(registryObject) ||
      registryByObjectMetadataId.get(registryObject.id)?.kind !== 'registry'
    ) {
      continue;
    }

    registryObjectMetadataIdByAnchorObjectMetadataId.set(
      anchorObject.id,
      registryObject.id,
    );
  }

  const scopeFieldIds = new Set(
    [...boundObjectByObjectMetadataId.values()].flatMap((boundObject) =>
      boundObject.kind === 'bound' ? [boundObject.scopeFieldMetadataId] : [],
    ),
  );

  return {
    isEveryCustomObjectDenied: false,
    boundObjectByObjectMetadataId,
    registryByObjectMetadataId,
    registryObjectMetadataIdByAnchorObjectMetadataId,
    referencesByObjectMetadataId: buildReferences({
      flatFieldMetadatas,
      scopedObjectIds,
      scopeFieldIds,
    }),
  };
};

export const getEntityPermissionScopeIndex = ({
  flatObjectMetadataMaps,
  flatFieldMetadataMaps,
  declaration,
}: {
  flatObjectMetadataMaps: ObjectMetadataMaps;
  flatFieldMetadataMaps: FieldMetadataMaps;
  declaration: EntityPermissionScopeDeclarationCacheValue;
}): EntityPermissionScopeIndex => {
  let indexByFieldMaps = indexCache.get(declaration);

  if (!isDefined(indexByFieldMaps)) {
    indexByFieldMaps = new WeakMap();
    indexCache.set(declaration, indexByFieldMaps);
  }

  let indexByObjectMaps = indexByFieldMaps.get(flatFieldMetadataMaps);

  if (!isDefined(indexByObjectMaps)) {
    indexByObjectMaps = new WeakMap();
    indexByFieldMaps.set(flatFieldMetadataMaps, indexByObjectMaps);
  }

  const cachedIndex = indexByObjectMaps.get(flatObjectMetadataMaps);

  if (isDefined(cachedIndex)) {
    return cachedIndex;
  }

  const index = buildEntityPermissionScopeIndex({
    flatObjectMetadataMaps,
    flatFieldMetadataMaps,
    declaration,
  });

  indexByObjectMaps.set(flatObjectMetadataMaps, index);

  return index;
};

// Returns true for every object the gate must handle: bound objects,
// registries, and every custom object while the declaration is malformed
export const isEntityPermissionScopedObject = (
  index: EntityPermissionScopeIndex,
  flatObjectMetadata: FlatObjectMetadata,
): boolean =>
  index.boundObjectByObjectMetadataId.has(flatObjectMetadata.id) ||
  index.registryByObjectMetadataId.has(flatObjectMetadata.id) ||
  (index.isEveryCustomObjectDenied &&
    isOrdinaryCustomObject(flatObjectMetadata));

export const isEntityPermissionScopeDenied = (
  index: EntityPermissionScopeIndex,
  flatObjectMetadata: FlatObjectMetadata,
): boolean =>
  (index.isEveryCustomObjectDenied &&
    isOrdinaryCustomObject(flatObjectMetadata)) ||
  index.boundObjectByObjectMetadataId.get(flatObjectMetadata.id)?.kind ===
    'invalid' ||
  index.registryByObjectMetadataId.get(flatObjectMetadata.id)?.kind ===
    'invalid';
