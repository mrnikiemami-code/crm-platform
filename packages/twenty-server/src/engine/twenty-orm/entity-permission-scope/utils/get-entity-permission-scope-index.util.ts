import { isNonEmptyString } from '@sniptt/guards';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { FieldMetadataType } from 'twenty-shared/types';
import { isDefined, isPlainObject } from 'twenty-shared/utils';

import { RelationType } from 'src/engine/metadata-modules/field-metadata/interfaces/relation-type.interface';
import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import {
  ENTITY_PERMISSION_SCOPE_SETTINGS_KEY,
  type EntityPermissionScopeBindingSettings,
} from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-binding-settings.type';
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

const EMPTY_INDEX: EntityPermissionScopeIndex = {
  boundObjectByObjectMetadataId: new Map(),
  registryByObjectMetadataId: new Map(),
  referencesByObjectMetadataId: new Map(),
};

const indexCache = new WeakMap<
  FieldMetadataMaps,
  WeakMap<ObjectMetadataMaps, EntityPermissionScopeIndex>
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

const findObjectById = (
  flatObjectMetadataMaps: ObjectMetadataMaps,
  objectMetadataId: string | null | undefined,
): FlatObjectMetadata | undefined => {
  if (!isNonEmptyString(objectMetadataId)) {
    return undefined;
  }

  const universalIdentifier =
    flatObjectMetadataMaps.universalIdentifierById[objectMetadataId];

  return isDefined(universalIdentifier)
    ? flatObjectMetadataMaps.byUniversalIdentifier[universalIdentifier]
    : undefined;
};

const readBindingSettings = (
  flatFieldMetadata: OrmFlatFieldMetadata,
): unknown => {
  const settings: unknown = flatFieldMetadata.settings;

  return isPlainObject(settings)
    ? (settings as Record<string, unknown>)[
        ENTITY_PERMISSION_SCOPE_SETTINGS_KEY
      ]
    : undefined;
};

const isBindingSettings = (
  value: unknown,
): value is EntityPermissionScopeBindingSettings =>
  isPlainObject(value) &&
  isNonEmptyString(value.businessObjectUniversalIdentifier) &&
  isNonEmptyString(value.scopeFieldUniversalIdentifier) &&
  isNonEmptyString(value.registryAnchorFieldUniversalIdentifier);

const readRelationSettings = (
  flatFieldMetadata: OrmFlatFieldMetadata,
): { relationType?: unknown; joinColumnName?: unknown } =>
  isPlainObject(flatFieldMetadata.settings)
    ? (flatFieldMetadata.settings as {
        relationType?: unknown;
        joinColumnName?: unknown;
      })
    : {};

type ValidatedBinding =
  | {
      kind: 'bound';
      scopeFieldMetadataId: string;
      scopeJoinColumnName: string;
      registryObjectMetadataId: string;
      registryAnchorColumnName: string;
    }
  | { kind: 'invalid'; reason: string };

const validateBinding = ({
  scopeField,
  bindingSettings,
  businessObject,
  flatObjectMetadataMaps,
  flatFieldMetadataMaps,
}: {
  scopeField: OrmFlatFieldMetadata;
  bindingSettings: unknown;
  businessObject: FlatObjectMetadata | undefined;
  flatObjectMetadataMaps: ObjectMetadataMaps;
  flatFieldMetadataMaps: FieldMetadataMaps;
}): ValidatedBinding => {
  if (!isBindingSettings(bindingSettings)) {
    return { kind: 'invalid', reason: 'malformed binding settings' };
  }

  if (!isOrdinaryCustomObject(businessObject)) {
    return { kind: 'invalid', reason: 'business object is not custom' };
  }

  if (
    bindingSettings.businessObjectUniversalIdentifier !==
      businessObject.universalIdentifier ||
    bindingSettings.scopeFieldUniversalIdentifier !==
      scopeField.universalIdentifier
  ) {
    return { kind: 'invalid', reason: 'binding does not match its host' };
  }

  const { relationType, joinColumnName } = readRelationSettings(scopeField);

  if (
    !scopeField.isActive ||
    scopeField.type !== FieldMetadataType.RELATION ||
    relationType !== RelationType.MANY_TO_ONE ||
    !isNonEmptyString(joinColumnName)
  ) {
    return {
      kind: 'invalid',
      reason: 'scope field is not an active many-to-one',
    };
  }

  const registryObject = findObjectById(
    flatObjectMetadataMaps,
    scopeField.relationTargetObjectMetadataId,
  );

  if (
    !isOrdinaryCustomObject(registryObject) ||
    registryObject.id === businessObject.id
  ) {
    return { kind: 'invalid', reason: 'registry object is not custom' };
  }

  const anchorField =
    flatFieldMetadataMaps.byUniversalIdentifier[
      bindingSettings.registryAnchorFieldUniversalIdentifier
    ];

  if (
    !isDefined(anchorField) ||
    !anchorField.isActive ||
    anchorField.type !== FieldMetadataType.TEXT ||
    anchorField.objectMetadataId !== registryObject.id
  ) {
    return { kind: 'invalid', reason: 'registry anchor field is not valid' };
  }

  return {
    kind: 'bound',
    scopeFieldMetadataId: scopeField.id,
    scopeJoinColumnName: joinColumnName,
    registryObjectMetadataId: registryObject.id,
    registryAnchorColumnName: anchorField.name,
  };
};

const buildEntityPermissionScopeIndex = ({
  flatObjectMetadataMaps,
  flatFieldMetadataMaps,
}: {
  flatObjectMetadataMaps: ObjectMetadataMaps;
  flatFieldMetadataMaps: FieldMetadataMaps;
}): EntityPermissionScopeIndex => {
  const flatFieldMetadatas = Object.values(
    flatFieldMetadataMaps.byUniversalIdentifier,
  ).filter(isDefined);

  const bindingsByBusinessObjectId = new Map<string, ValidatedBinding[]>();

  for (const scopeField of flatFieldMetadatas) {
    const bindingSettings = readBindingSettings(scopeField);

    if (!isDefined(bindingSettings)) {
      continue;
    }

    const validatedBinding = validateBinding({
      scopeField,
      bindingSettings,
      businessObject: findObjectById(
        flatObjectMetadataMaps,
        scopeField.objectMetadataId,
      ),
      flatObjectMetadataMaps,
      flatFieldMetadataMaps,
    });

    bindingsByBusinessObjectId.set(scopeField.objectMetadataId, [
      ...(bindingsByBusinessObjectId.get(scopeField.objectMetadataId) ?? []),
      validatedBinding,
    ]);
  }

  if (bindingsByBusinessObjectId.size === 0) {
    return EMPTY_INDEX;
  }

  const boundObjectByObjectMetadataId = new Map<
    string,
    EntityPermissionScopeBoundObject
  >();
  const anchorColumnNamesByRegistryId = new Map<string, Set<string>>();

  for (const [objectMetadataId, bindings] of bindingsByBusinessObjectId) {
    const [binding] = bindings;

    if (bindings.length !== 1) {
      boundObjectByObjectMetadataId.set(objectMetadataId, {
        kind: 'invalid',
        objectMetadataId,
        reason: 'ambiguous binding',
      });
      continue;
    }

    if (binding.kind === 'invalid') {
      boundObjectByObjectMetadataId.set(objectMetadataId, {
        kind: 'invalid',
        objectMetadataId,
        reason: binding.reason,
      });
      continue;
    }

    boundObjectByObjectMetadataId.set(objectMetadataId, {
      kind: 'bound',
      objectMetadataId,
      scopeFieldMetadataId: binding.scopeFieldMetadataId,
      scopeJoinColumnName: binding.scopeJoinColumnName,
      registryObjectMetadataId: binding.registryObjectMetadataId,
    });

    const anchorColumnNames =
      anchorColumnNamesByRegistryId.get(binding.registryObjectMetadataId) ??
      new Set<string>();

    anchorColumnNames.add(binding.registryAnchorColumnName);
    anchorColumnNamesByRegistryId.set(
      binding.registryObjectMetadataId,
      anchorColumnNames,
    );
  }

  const registryByObjectMetadataId = new Map<
    string,
    EntityPermissionScopeRegistry
  >();

  for (const [registryId, anchorColumnNames] of anchorColumnNamesByRegistryId) {
    const isAlsoBusinessObject = boundObjectByObjectMetadataId.has(registryId);
    const [anchorColumnName] = [...anchorColumnNames];

    registryByObjectMetadataId.set(
      registryId,
      anchorColumnNames.size === 1 && !isAlsoBusinessObject
        ? { kind: 'registry', objectMetadataId: registryId, anchorColumnName }
        : {
            kind: 'invalid',
            objectMetadataId: registryId,
            reason: 'ambiguous registry',
          },
    );
  }

  for (const registryId of registryByObjectMetadataId.keys()) {
    if (boundObjectByObjectMetadataId.has(registryId)) {
      boundObjectByObjectMetadataId.set(registryId, {
        kind: 'invalid',
        objectMetadataId: registryId,
        reason: 'object is both registry and business object',
      });
    }
  }

  for (const [objectMetadataId, boundObject] of boundObjectByObjectMetadataId) {
    if (
      boundObject.kind === 'bound' &&
      registryByObjectMetadataId.get(boundObject.registryObjectMetadataId)
        ?.kind !== 'registry'
    ) {
      boundObjectByObjectMetadataId.set(objectMetadataId, {
        kind: 'invalid',
        objectMetadataId,
        reason: 'registry is not valid',
      });
    }
  }

  const scopedObjectIds = new Set([
    ...boundObjectByObjectMetadataId.keys(),
    ...registryByObjectMetadataId.keys(),
  ]);
  const scopeFieldIds = new Set(
    [...boundObjectByObjectMetadataId.values()].flatMap((boundObject) =>
      boundObject.kind === 'bound' ? [boundObject.scopeFieldMetadataId] : [],
    ),
  );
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

  return {
    boundObjectByObjectMetadataId,
    registryByObjectMetadataId,
    referencesByObjectMetadataId,
  };
};

export const getEntityPermissionScopeIndex = ({
  flatObjectMetadataMaps,
  flatFieldMetadataMaps,
}: {
  flatObjectMetadataMaps: ObjectMetadataMaps;
  flatFieldMetadataMaps: FieldMetadataMaps;
}): EntityPermissionScopeIndex => {
  let indexByObjectMaps = indexCache.get(flatFieldMetadataMaps);

  if (!isDefined(indexByObjectMaps)) {
    indexByObjectMaps = new WeakMap();
    indexCache.set(flatFieldMetadataMaps, indexByObjectMaps);
  }

  const cachedIndex = indexByObjectMaps.get(flatObjectMetadataMaps);

  if (isDefined(cachedIndex)) {
    return cachedIndex;
  }

  const index = buildEntityPermissionScopeIndex({
    flatObjectMetadataMaps,
    flatFieldMetadataMaps,
  });

  indexByObjectMaps.set(flatObjectMetadataMaps, index);

  return index;
};

export const isEntityPermissionScopedObject = (
  index: EntityPermissionScopeIndex,
  objectMetadataId: string,
): boolean =>
  index.boundObjectByObjectMetadataId.has(objectMetadataId) ||
  index.registryByObjectMetadataId.has(objectMetadataId);
