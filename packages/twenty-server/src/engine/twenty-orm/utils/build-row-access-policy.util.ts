import { isDefined } from 'twenty-shared/utils';

import { buildRecordShareGate } from 'src/engine/core-modules/record-share/utils/build-record-share-gate.util';
import { isOrdinaryCustomObject } from 'src/engine/twenty-orm/entity-permission-scope/utils/get-entity-permission-scope-index.util';
import { buildRecordAccessGate } from 'src/engine/twenty-orm/record-access/utils/build-record-access-gate.util';
import { isResidualEntityPermissionScopeDeclaration } from 'src/engine/twenty-orm/record-access/utils/classify-entity-permission-scope-declaration.util';
import {
  type RowAccessPolicy,
  type RowAccessPolicyContext,
  type RowAccessPolicyTarget,
  type SqlCondition,
} from 'src/engine/twenty-orm/types/row-access-policy.type';
import { combineSqlConditions } from 'src/engine/twenty-orm/utils/combine-sql-conditions.util';
import { isObjectOperationPermitted } from 'src/engine/twenty-orm/utils/is-object-operation-permitted.util';
import { renderRowLevelPermissionFilterToSql } from 'src/engine/twenty-orm/utils/render-row-level-permission-filter-to-sql.util';

export const buildRowAccessPolicy = ({
  subject,
  environment,
  ...target
}: RowAccessPolicyContext & RowAccessPolicyTarget): RowAccessPolicy => {
  const context = { subject, environment };

  if (
    isDefined(subject.objectsPermissions) &&
    !isObjectOperationPermitted({
      objectMetadata: target.flatObjectMetadata,
      operationType: target.operationType,
      objectsPermissions: subject.objectsPermissions,
    })
  ) {
    return { kind: 'denied' };
  }

  if (
    isResidualEntityPermissionScopeDeclaration(
      environment.entityPermissionScopeDeclaration,
    ) &&
    isOrdinaryCustomObject(target.flatObjectMetadata)
  ) {
    return { kind: 'denied' };
  }

  const recordAccessGate = buildRecordAccessGate({
    context,
    target,
    buildReferencedPolicy: (referencedTarget) =>
      buildRowAccessPolicy({ ...context, ...referencedTarget }),
    visitedObjectMetadataIds: target.visitedObjectMetadataIds ?? new Set(),
  });

  if (recordAccessGate.kind === 'denied') {
    return { kind: 'denied' };
  }

  const recordShareGate = buildRecordShareGate({
    context,
    target,
    buildParentPolicy: (parentTarget) =>
      buildRowAccessPolicy({ ...context, ...parentTarget }),
  });

  if (recordShareGate.kind === 'denied') {
    return { kind: 'denied' };
  }

  const conditions = [
    recordAccessGate.kind === 'gated' ? recordAccessGate.condition : undefined,
    buildRolePredicate(context, target),
    recordShareGate.kind === 'gated' ? recordShareGate.condition : undefined,
  ].filter(isDefined);

  if (conditions.length === 0) {
    return { kind: 'open' };
  }

  return { kind: 'gated', condition: combineSqlConditions(conditions) };
};

const buildRolePredicate = (
  { subject, environment }: RowAccessPolicyContext,
  { tableAlias, flatObjectMetadata }: RowAccessPolicyTarget,
): SqlCondition | undefined => {
  const recordFilter =
    subject.resolveRowLevelPermissionRecordFilter(flatObjectMetadata);

  if (!isDefined(recordFilter)) {
    return undefined;
  }

  return (
    renderRowLevelPermissionFilterToSql({
      recordFilter,
      tableAlias,
      objectMetadata: flatObjectMetadata,
      flatFieldMetadataMaps: environment.flatFieldMetadataMaps,
    }) ?? undefined
  );
};
