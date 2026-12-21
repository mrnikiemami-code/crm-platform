import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';

// Serializes "exactly one workspace default destination" mutations. Clearing the previous
// default and setting the next are two statements; without this lock two concurrent
// set-default requests can interleave and leave two defaults behind.
const accountingConnectionLockKey = (workspaceId: string): string =>
  `quotation-accounting-connection:${workspaceId}`;

export const acquireAccountingConnectionExclusiveLock = async (
  transactionScope: WorkspaceTransactionScope,
): Promise<void> => {
  await transactionScope.executeRawQuery(
    'SELECT pg_advisory_xact_lock(hashtext($1))',
    [accountingConnectionLockKey(transactionScope.workspaceId)],
  );
};

// New work that can write records holds a shared lock until its private function and
// any in-process apply finish. Settings saves and retirement take the exclusive side.
// Independent operations may proceed together; this is not their idempotency claim.
export const acquireAccountingConnectionWorkLock = async (
  transactionScope: WorkspaceTransactionScope,
): Promise<void> => {
  await transactionScope.executeRawQuery(
    'SELECT pg_advisory_xact_lock_shared(hashtext($1))',
    [accountingConnectionLockKey(transactionScope.workspaceId)],
  );
};

// The lifecycle lock is always acquired first. This narrower lock serializes
// a quotation's export and reconciliation window at the Nest boundary, without
// making unrelated quotations wait. It is not keyed by connection: the same
// document sent through two destinations at once must also wait its turn.
// Durable claim uniqueness remains required.
export const acquireAccountingQuotationWorkLock = async (
  scope: WorkspaceTransactionScope,
  quotationId: string,
): Promise<void> => {
  await scope.executeRawQuery('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    [JSON.stringify(['accounting-quotation-work', scope.workspaceId, quotationId])]);
};

// The mock vendor stores its whole state as one key-value document and the store has no
// compare-and-set, so two concurrent writes would silently drop one of them. Every
// mutating mock request takes this lock last, after any customer/item/quotation lock,
// and holds it until its worker call returns.
export const acquireMockVendorStateLock = async (
  scope: WorkspaceTransactionScope,
  connectionId: string,
): Promise<void> => {
  await scope.executeRawQuery('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    [JSON.stringify(['accounting-mock-vendor-state', scope.workspaceId, connectionId])]);
};
