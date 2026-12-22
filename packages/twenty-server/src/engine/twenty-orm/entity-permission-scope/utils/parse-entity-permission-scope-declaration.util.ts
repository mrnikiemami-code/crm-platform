import { isNonEmptyString } from '@sniptt/guards';
import { isDefined, isPlainObject } from 'twenty-shared/utils';

import { KeyValuePairType } from 'src/engine/core-modules/key-value-pair/key-value-pair.entity';
import {
  type EntityPermissionScopeAnchorDeclaration,
  type EntityPermissionScopeBindingDeclaration,
  type EntityPermissionScopeDeclaration,
  type EntityPermissionScopeDeclarationCacheValue,
  type EntityPermissionScopeRegistryDeclaration,
} from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-declaration.type';

type DeclarationRow = {
  type: KeyValuePairType;
  value: unknown;
  deletedAt: Date | null;
};

const isState = (value: unknown): value is 'active' | 'retired' =>
  value === 'active' || value === 'retired';

const isRegistryDeclaration = (
  value: unknown,
): value is EntityPermissionScopeRegistryDeclaration =>
  isPlainObject(value) &&
  isNonEmptyString(value.registryObjectUniversalIdentifier) &&
  isNonEmptyString(value.anchorFieldUniversalIdentifier) &&
  isState(value.state);

const isAnchorDeclaration = (
  value: unknown,
): value is EntityPermissionScopeAnchorDeclaration =>
  isPlainObject(value) &&
  isNonEmptyString(value.anchorObjectUniversalIdentifier) &&
  isNonEmptyString(value.registryObjectUniversalIdentifier) &&
  isState(value.state);

const isBindingDeclaration = (
  value: unknown,
): value is EntityPermissionScopeBindingDeclaration =>
  isPlainObject(value) &&
  isNonEmptyString(value.businessObjectUniversalIdentifier) &&
  isNonEmptyString(value.scopeFieldUniversalIdentifier) &&
  isNonEmptyString(value.registryObjectUniversalIdentifier) &&
  isState(value.state);

const isListOf = <TItem>(
  value: unknown,
  isItem: (item: unknown) => item is TItem,
): value is TItem[] => Array.isArray(value) && value.every(isItem);

export const parseEntityPermissionScopeDeclaration = (
  rows: DeclarationRow[],
): EntityPermissionScopeDeclarationCacheValue => {
  if (rows.length === 0) {
    return { status: 'absent' };
  }

  if (rows.length > 1) {
    return { status: 'malformed', reason: 'several declaration rows' };
  }

  const [row] = rows;

  if (
    isDefined(row.deletedAt) ||
    row.type !== KeyValuePairType.CONFIG_VARIABLE
  ) {
    return { status: 'malformed', reason: 'declaration row is not usable' };
  }

  const value = row.value;

  if (
    !isPlainObject(value) ||
    value.version !== 1 ||
    !isListOf(value.registries, isRegistryDeclaration) ||
    !isListOf(value.anchors, isAnchorDeclaration) ||
    !isListOf(value.bindings, isBindingDeclaration) ||
    !Array.isArray(value.audit)
  ) {
    return { status: 'malformed', reason: 'declaration value is not valid' };
  }

  return {
    status: 'declared',
    declaration: value as EntityPermissionScopeDeclaration,
  };
};
