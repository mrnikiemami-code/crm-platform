import { type EntityPermissionScopeDeclarationCacheValue } from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-declaration.type';

export type EntityPermissionScopeDeclarationClassification =
  | 'absent'
  | 'empty'
  | 'active'
  | 'malformed';

// 'empty' covers a declaration whose every entry is retired: nothing is
// scoped any more, so the row can be removed without changing behaviour
export const classifyEntityPermissionScopeDeclaration = (
  declaration: EntityPermissionScopeDeclarationCacheValue | undefined,
): EntityPermissionScopeDeclarationClassification => {
  if (declaration === undefined || declaration.status === 'absent') {
    return 'absent';
  }

  if (declaration.status === 'malformed') {
    return 'malformed';
  }

  const { registries, anchors, bindings } = declaration.declaration;

  const hasActiveEntry = [...registries, ...anchors, ...bindings].some(
    (entry) => entry.state === 'active',
  );

  return hasActiveEntry ? 'active' : 'empty';
};

// a residual declaration is no longer enforced record by record; ordinary
// custom objects stay denied until it is migrated to a native policy
export const isResidualEntityPermissionScopeDeclaration = (
  declaration: EntityPermissionScopeDeclarationCacheValue | undefined,
): boolean => {
  const classification = classifyEntityPermissionScopeDeclaration(declaration);

  return classification === 'active' || classification === 'malformed';
};
