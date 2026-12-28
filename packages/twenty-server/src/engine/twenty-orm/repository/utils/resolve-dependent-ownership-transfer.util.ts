import { isValidUuid } from 'twenty-shared/utils';

import { type WorkspaceTableShape } from 'src/engine/twenty-orm/table-shape/types/workspace-table-shape.type';

// The legacy customer-owner triggers exist only on these four tables.
export const DEPENDENT_OWNERSHIP_COLUMNS = {
  _eventLead: { owner: 'assignedToId', parent: 'personId' },
  _eventRegistration: { owner: 'assigneeId', parent: 'personId' },
  _registrationPayment: { owner: 'assigneeId', parent: 'eventRegistrationId' },
  _salesInteraction: { owner: 'assigneeId', parent: 'eventLeadId' },
} as const;

export const DEPENDENT_OWNERSHIP_TRANSFER_SETTING =
  'twenty.record_access_ownership_transfer';

type TransferArgs = {
  tableShape: WorkspaceTableShape;
  setColumns: Record<string, unknown>;
  memberColumn: string;
  roleColumn: string;
  recordIds: string[];
};

// Called only after the repository has validated the explicit targets, object
// and field permissions, role ids, and the original and proposed row policy.
export const resolveDependentOwnershipTransfer = ({
  tableShape,
  setColumns,
  memberColumn,
  roleColumn,
  recordIds,
}: TransferArgs) => {
  const config =
    DEPENDENT_OWNERSHIP_COLUMNS[
      tableShape.tableName as keyof typeof DEPENDENT_OWNERSHIP_COLUMNS
    ];

  if (
    !config ||
    config.owner !== memberColumn ||
    recordIds.length === 0 ||
    !recordIds.every(isValidUuid)
  ) {
    return undefined;
  }

  const memberId = setColumns[memberColumn];

  if (
    memberId !== null &&
    (typeof memberId !== 'string' || !isValidUuid(memberId))
  ) {
    return undefined;
  }

  // No re-parenting or other business data may accompany the transfer.
  // updatedBy is injected by the native GraphQL actor hook.
  if (
    Object.keys(setColumns).some((column) => {
      const shape = tableShape.columnShapeByColumnName[column];

      return (
        column !== memberColumn &&
        column !== roleColumn &&
        column !== 'updatedAt' &&
        shape?.fieldName !== 'updatedBy' &&
        shape?.compositeParentFieldName !== 'updatedBy'
      );
    })
  ) {
    return undefined;
  }

  return JSON.stringify({
    schema: tableShape.schemaName,
    table: tableShape.tableName,
    recordIds,
    memberId: memberId === null ? null : memberId.toLowerCase(),
  });
};
