import { isDefined } from 'twenty-shared/utils';
import { buildRecordShareGate } from 'src/engine/core-modules/record-share/utils/build-record-share-gate.util';
import {
  type RowAccessPolicy,
  type RowAccessPolicyContext,
  type RowAccessPolicyTarget,
  type SqlCondition,
} from 'src/engine/twenty-orm/types/row-access-policy.type';
import { combineSqlConditions } from 'src/engine/twenty-orm/utils/combine-sql-conditions.util';
import { isObjectOperationPermitted } from 'src/engine/twenty-orm/utils/is-object-operation-permitted.util';
import { renderMetadataRecordAccessCondition } from 'src/engine/twenty-orm/utils/apply-metadata-record-access.util';
import { renderRowLevelPermissionFilterToSql as renderIndependentRowLevelPermissionFilterToSql } from 'src/engine/twenty-orm/utils/independent-record-access/render-row-level-permission-filter-to-sql.util';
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

  const recordShareGate = buildRecordShareGate({
    context,
    target,
    buildParentPolicy: (parentTarget) =>
      buildRowAccessPolicy({ ...context, ...parentTarget }),
  });

  if (recordShareGate.kind === 'denied') {
    return { kind: 'denied' };
  }

  const metadataAccess = subject.resolveMetadataRecordAccess?.(
    target.flatObjectMetadata,
  );

  if (metadataAccess?.kind === 'denied') {
    return { kind: 'denied' };
  }

  const conditions = [
    buildRolePredicate(
      context,
      target,
      metadataAccess?.kind === 'all' || metadataAccess?.kind === 'restricted',
    ),
    metadataAccess?.kind === 'restricted'
      ? renderMetadataRecordAccessCondition(
          metadataAccess.condition,
          target.tableAlias,
        )
      : undefined,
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
  useIndependentRenderer: boolean,
): SqlCondition | undefined => {
  const recordFilter =
    subject.resolveRowLevelPermissionRecordFilter(flatObjectMetadata);

  if (!isDefined(recordFilter)) {
    return undefined;
  }

  const renderFilter = useIndependentRenderer
    ? renderIndependentRowLevelPermissionFilterToSql
    : renderRowLevelPermissionFilterToSql;

  return (
    renderFilter({
      recordFilter,
      tableAlias,
      objectMetadata: flatObjectMetadata,
      flatFieldMetadataMaps: environment.flatFieldMetadataMaps,
    }) ?? undefined
  );
};
