import { Injectable } from '@nestjs/common';
import { WorkspaceQueryHook } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/decorators/workspace-query-hook.decorator';
import { type WorkspacePreQueryHookInstance } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/interfaces/workspace-query-hook.interface';
import { type CreateOneResolverArgs, type CreateManyResolverArgs, type UpdateOneResolverArgs, type UpdateManyResolverArgs, type MergeManyResolverArgs, type DeleteOneResolverArgs, type DeleteManyResolverArgs, type RestoreOneResolverArgs, type RestoreManyResolverArgs } from 'src/engine/api/graphql/workspace-resolver-builder/interfaces/workspace-resolvers-builder.interface';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { CatalogBasePriceWriteGuardService } from 'src/modules/quotation/services/catalog-base-price-write-guard.service';

import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';

type Patch = Record<string, unknown>;
// Use the existing T05 exclusive currency key, not a new lock namespace.
// The common runner acquires it before validation and holds it through mutation.
const CATALOG_LOCK_KEYS = ['quotation-currency-catalog'] as const;

@Injectable()
@WorkspaceQueryHook('catalogItem.createOne')
export class CatalogBasePriceCreateOneHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = CATALOG_LOCK_KEYS;
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: CreateOneResolverArgs<Patch>, scope?: WorkspaceTransactionScope): Promise<CreateOneResolverArgs<Patch>> {
    if (payload.upsert) this.guard.refuseBulk(payload.data);
    await this.guard.normalize(auth, payload.data, undefined, scope);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('catalogItem.createMany')
export class CatalogBasePriceCreateManyHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = CATALOG_LOCK_KEYS;
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: CreateManyResolverArgs<Patch>, scope?: WorkspaceTransactionScope): Promise<CreateManyResolverArgs<Patch>> {
    for (const row of payload.data) {
      if (payload.upsert) this.guard.refuseBulk(row);
      await this.guard.normalize(auth, row, undefined, scope);
    }
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('catalogItem.updateOne')
export class CatalogBasePriceUpdateOneHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = CATALOG_LOCK_KEYS;
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: UpdateOneResolverArgs<Patch>, scope?: WorkspaceTransactionScope): Promise<UpdateOneResolverArgs<Patch>> {
    await this.guard.normalize(auth, payload.data, payload.id, scope);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('catalogItem.updateMany')
export class CatalogBasePriceUpdateManyHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = CATALOG_LOCK_KEYS;
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: UpdateManyResolverArgs<Patch>, scope?: WorkspaceTransactionScope): Promise<UpdateManyResolverArgs<Patch>> {
    this.guard.assertScope(auth, scope);
    this.guard.refuseBulk(payload.data);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('catalogItem.mergeMany')
export class CatalogBasePriceMergeManyHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = CATALOG_LOCK_KEYS;
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: MergeManyResolverArgs, scope?: WorkspaceTransactionScope): Promise<MergeManyResolverArgs> {
    await this.guard.refusePricedMerge(auth, payload.ids, scope);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('catalogItem.deleteOne')
export class CatalogAvailabilityDeleteOneHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = CATALOG_LOCK_KEYS;
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: DeleteOneResolverArgs, scope?: WorkspaceTransactionScope): Promise<DeleteOneResolverArgs> {
    this.guard.assertScope(auth, scope);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('catalogItem.deleteMany')
export class CatalogAvailabilityDeleteManyHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = CATALOG_LOCK_KEYS;
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: DeleteManyResolverArgs, scope?: WorkspaceTransactionScope): Promise<DeleteManyResolverArgs> {
    this.guard.assertScope(auth, scope);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('catalogItem.restoreOne')
export class CatalogAvailabilityRestoreOneHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = CATALOG_LOCK_KEYS;
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: RestoreOneResolverArgs, scope?: WorkspaceTransactionScope): Promise<RestoreOneResolverArgs> {
    this.guard.assertScope(auth, scope);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('catalogItem.restoreMany')
export class CatalogAvailabilityRestoreManyHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = CATALOG_LOCK_KEYS;
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: RestoreManyResolverArgs, scope?: WorkspaceTransactionScope): Promise<RestoreManyResolverArgs> {
    this.guard.assertScope(auth, scope);
    return payload;
  }
}
