import {
  type RecordAccessOperation,
  type RecordAccessPolicy,
  type RecordAccessScope,
} from 'twenty-shared/types';
import { resolveRecordAccessScope } from 'twenty-shared/utils';

import { type OperationType } from 'src/engine/twenty-orm/repository/permissions.utils';

// insert and update-after are checked on the written rows, so a WHERE clause
// only ever needs the before-state scope of a write
const RECORD_ACCESS_OPERATION_BY_OPERATION_TYPE = {
  select: 'read',
  insert: 'create',
  update: 'update-before',
  'soft-delete': 'delete',
  restore: 'restore',
  delete: 'destroy',
} as const satisfies Record<OperationType, RecordAccessOperation>;

export const resolveRecordAccessOperation = (
  operationType: OperationType,
): RecordAccessOperation =>
  RECORD_ACCESS_OPERATION_BY_OPERATION_TYPE[operationType];

export const resolveRecordAccessScopeForOperation = ({
  policy,
  operationType,
}: {
  policy: RecordAccessPolicy;
  operationType: OperationType;
}): RecordAccessScope =>
  resolveRecordAccessScope(policy, resolveRecordAccessOperation(operationType));
