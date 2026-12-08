import { type QueryResultFieldValue } from 'src/engine/api/graphql/workspace-query-runner/factories/query-result-getters/interfaces/query-result-field-value';
import { type ResolverArgs } from 'src/engine/api/graphql/workspace-resolver-builder/interfaces/workspace-resolvers-builder.interface';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';

import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';

export interface WorkspacePreQueryHookInstance {
  // Singleton hooks may opt into a transaction spanning validation and mutation.
  // Keys are sorted and scoped to the workspace by the common runner.
  readonly transactionLockKeys?: readonly string[];
  execute(
    authContext: WorkspaceAuthContext,
    objectName: string,
    payload: ResolverArgs,
    transactionScope?: WorkspaceTransactionScope,
  ): Promise<ResolverArgs>;
}

export interface WorkspacePostQueryHookInstance {
  execute(
    authContext: WorkspaceAuthContext,
    objectName: string,
    payload: QueryResultFieldValue,
  ): Promise<void>;
}
