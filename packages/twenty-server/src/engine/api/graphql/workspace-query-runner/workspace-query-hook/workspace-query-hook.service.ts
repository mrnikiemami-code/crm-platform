import { Injectable } from '@nestjs/common';

import merge from 'lodash.merge';

import { type QueryResultFieldValue } from 'src/engine/api/graphql/workspace-query-runner/factories/query-result-getters/interfaces/query-result-field-value';
import { type WorkspaceResolverBuilderMethodNames } from 'src/engine/api/graphql/workspace-resolver-builder/interfaces/workspace-resolvers-builder.interface';

import { CommonQueryNames } from 'src/engine/api/common/types/common-query-args.type';
import { type WorkspaceQueryHookKey } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/decorators/workspace-query-hook.decorator';
import { WorkspaceQueryHookStorage } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/storage/workspace-query-hook.storage';
import { type WorkspacePreQueryHookPayload } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/types/workspace-query-hook.type';
import { WorkspaceQueryHookExplorer } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/workspace-query-hook.explorer';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';

import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';

@Injectable()
export class WorkspaceQueryHookService {
  constructor(
    private readonly workspaceQueryHookStorage: WorkspaceQueryHookStorage,
    private readonly workspaceQueryHookExplorer: WorkspaceQueryHookExplorer,
  ) {}

  public getPreQueryTransactionLockKeys(
    objectName: string,
    methodName: WorkspaceResolverBuilderMethodNames | CommonQueryNames,
  ): string[] {
    const key: WorkspaceQueryHookKey = `${objectName}.${methodName}`;
    const hooks = this.workspaceQueryHookStorage.getWorkspaceQueryPreHookInstances(key);

    return [...new Set(hooks.flatMap(({ instance }) => instance.transactionLockKeys ?? []))].sort();
  }

  //TODO : Refacto-common - Should be Common
  public async executePreQueryHooks<
    T extends WorkspaceResolverBuilderMethodNames | CommonQueryNames,
  >(
    authContext: WorkspaceAuthContext,
    // TODO: We should allow wildcard for object name
    objectName: string,
    methodName: T,
    payload: WorkspacePreQueryHookPayload<T>,
    transactionScope?: WorkspaceTransactionScope,
  ): Promise<WorkspacePreQueryHookPayload<T>> {
    const key: WorkspaceQueryHookKey = `${objectName}.${methodName}`;
    const preHookInstances =
      this.workspaceQueryHookStorage.getWorkspaceQueryPreHookInstances(key);

    if (!preHookInstances) {
      return payload;
    }

    for (const preHookInstance of preHookInstances) {
      const needsTransaction = (preHookInstance.instance.transactionLockKeys?.length ?? 0) > 0;
      if (needsTransaction && !transactionScope) {
        throw new Error('Transactional pre-query hook invoked without a workspace transaction');
      }
      const executeParams: Parameters<import('./interfaces/workspace-query-hook.interface').WorkspacePreQueryHookInstance['execute']> =
        needsTransaction ? [authContext, objectName, payload, transactionScope] : [authContext, objectName, payload];
      const hookPayload = await this.workspaceQueryHookExplorer.handlePreHook(
        executeParams,
        preHookInstance.instance,
        preHookInstance.host,
        preHookInstance.isRequestScoped,
      );

      // TODO: Is it really a good idea ?
      payload = merge(payload, hookPayload);
    }

    return payload;
  }

  public async executePostQueryHooks<
    T extends WorkspaceResolverBuilderMethodNames,
  >(
    authContext: WorkspaceAuthContext,
    // TODO: We should allow wildcard for object name
    objectName: string,
    methodName: T,
    payload: QueryResultFieldValue,
  ): Promise<void> {
    const key: WorkspaceQueryHookKey = `${objectName}.${methodName}`;
    const postHookInstances =
      this.workspaceQueryHookStorage.getWorkspacePostQueryHookInstances(key);

    if (!postHookInstances) {
      return;
    }

    for (const postHookInstance of postHookInstances) {
      await this.workspaceQueryHookExplorer.handlePostHook(
        [authContext, objectName, payload],
        postHookInstance.instance,
        postHookInstance.host,
        postHookInstance.isRequestScoped,
      );
    }
  }
}
