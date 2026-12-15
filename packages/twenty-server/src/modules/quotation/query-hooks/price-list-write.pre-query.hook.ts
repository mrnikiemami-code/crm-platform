import { Injectable } from '@nestjs/common';
import { WorkspaceQueryHook } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/decorators/workspace-query-hook.decorator';
import { type WorkspacePreQueryHookInstance } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/interfaces/workspace-query-hook.interface';
import { type CreateOneResolverArgs, type CreateManyResolverArgs, type UpdateOneResolverArgs, type UpdateManyResolverArgs, type DeleteOneResolverArgs, type DeleteManyResolverArgs, type DestroyOneResolverArgs, type DestroyManyResolverArgs, type RestoreOneResolverArgs, type RestoreManyResolverArgs, type MergeManyResolverArgs } from 'src/engine/api/graphql/workspace-resolver-builder/interfaces/workspace-resolvers-builder.interface';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { PriceListWriteGuardService } from 'src/modules/quotation/services/price-list-write-guard.service';

type Patch = Record<string, unknown>;
// Fixed lock order shared with quotation currency authority. Native mutations
// keep the locks through commit and run invariant reads on the same scope.
const PRICE_LOCK_KEYS = ['quotation-currency-catalog', 'quotation-price-list-catalog'] as const;

@Injectable()
@WorkspaceQueryHook('priceList.createOne')
export class PriceListCreateOneHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = PRICE_LOCK_KEYS;
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: CreateOneResolverArgs<Patch>, scope?: WorkspaceTransactionScope): Promise<CreateOneResolverArgs<Patch>> {
    if (payload.upsert) return this.guard.refuseUnsafeOperation();
    await this.guard.normalizeList(auth, payload.data, undefined, this.guard.assertScope(auth, scope));
    return payload;
  }
}
@Injectable()
@WorkspaceQueryHook('priceList.updateOne')
export class PriceListUpdateOneHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = PRICE_LOCK_KEYS;
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: UpdateOneResolverArgs<Patch>, scope?: WorkspaceTransactionScope): Promise<UpdateOneResolverArgs<Patch>> {
    await this.guard.normalizeList(auth, payload.data, payload.id, this.guard.assertScope(auth, scope));
    return payload;
  }
}
@Injectable()
@WorkspaceQueryHook('priceList.createMany')
export class PriceListCreateManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: CreateManyResolverArgs<Patch>): Promise<CreateManyResolverArgs<Patch>> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('priceList.updateMany')
export class PriceListUpdateManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: UpdateManyResolverArgs<Patch>): Promise<UpdateManyResolverArgs<Patch>> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('priceList.deleteMany')
export class PriceListDeleteManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: DeleteManyResolverArgs): Promise<DeleteManyResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('priceList.destroyOne')
export class PriceListDestroyOneHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: DestroyOneResolverArgs): Promise<DestroyOneResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('priceList.destroyMany')
export class PriceListDestroyManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: DestroyManyResolverArgs): Promise<DestroyManyResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('priceList.restoreOne')
export class PriceListRestoreOneHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: RestoreOneResolverArgs): Promise<RestoreOneResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('priceList.restoreMany')
export class PriceListRestoreManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: RestoreManyResolverArgs): Promise<RestoreManyResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('priceList.mergeMany')
export class PriceListMergeManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: MergeManyResolverArgs): Promise<MergeManyResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('priceList.deleteOne')
export class PriceListDeleteOneHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: DeleteOneResolverArgs): Promise<DeleteOneResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('price.createOne')
export class PriceCreateOneHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = PRICE_LOCK_KEYS;
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: CreateOneResolverArgs<Patch>, scope?: WorkspaceTransactionScope): Promise<CreateOneResolverArgs<Patch>> {
    if (payload.upsert) return this.guard.refuseUnsafeOperation();
    await this.guard.normalizePrice(auth, payload.data, undefined, this.guard.assertScope(auth, scope));
    return payload;
  }
}
@Injectable()
@WorkspaceQueryHook('price.updateOne')
export class PriceUpdateOneHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = PRICE_LOCK_KEYS;
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: UpdateOneResolverArgs<Patch>, scope?: WorkspaceTransactionScope): Promise<UpdateOneResolverArgs<Patch>> {
    await this.guard.normalizePrice(auth, payload.data, payload.id, this.guard.assertScope(auth, scope));
    return payload;
  }
}
@Injectable()
@WorkspaceQueryHook('price.deleteOne')
export class PriceDeleteOneHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = PRICE_LOCK_KEYS;
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: DeleteOneResolverArgs, scope?: WorkspaceTransactionScope): Promise<DeleteOneResolverArgs> {
    this.guard.assertScope(auth, scope);
    this.guard.assertAuthorizedActor(auth);
    await this.guard.refusePublishedPriceDelete(auth, payload.id, scope);
    return payload;
  }
}
@Injectable()
@WorkspaceQueryHook('price.createMany')
export class PriceCreateManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: CreateManyResolverArgs<Patch>): Promise<CreateManyResolverArgs<Patch>> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('price.updateMany')
export class PriceUpdateManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: UpdateManyResolverArgs<Patch>): Promise<UpdateManyResolverArgs<Patch>> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('price.deleteMany')
export class PriceDeleteManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: DeleteManyResolverArgs): Promise<DeleteManyResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('price.destroyOne')
export class PriceDestroyOneHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: DestroyOneResolverArgs): Promise<DestroyOneResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('price.destroyMany')
export class PriceDestroyManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: DestroyManyResolverArgs): Promise<DestroyManyResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('price.restoreOne')
export class PriceRestoreOneHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: RestoreOneResolverArgs): Promise<RestoreOneResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('price.restoreMany')
export class PriceRestoreManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: RestoreManyResolverArgs): Promise<RestoreManyResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('price.mergeMany')
export class PriceMergeManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: MergeManyResolverArgs): Promise<MergeManyResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
@Injectable()
@WorkspaceQueryHook('catalogItem.createOne')
export class CatalogPriceInverseCreateOneHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, payload: CreateOneResolverArgs<Patch>): Promise<CreateOneResolverArgs<Patch>> {
    this.guard.refuseInverseMembership(payload.data);
    return payload;
  }
}
@Injectable()
@WorkspaceQueryHook('catalogItem.createMany')
export class CatalogPriceInverseCreateManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, payload: CreateManyResolverArgs<Patch>): Promise<CreateManyResolverArgs<Patch>> {
    for (const row of payload.data) this.guard.refuseInverseMembership(row);
    return payload;
  }
}
@Injectable()
@WorkspaceQueryHook('catalogItem.updateOne')
export class CatalogPriceInverseUpdateOneHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, payload: UpdateOneResolverArgs<Patch>): Promise<UpdateOneResolverArgs<Patch>> {
    this.guard.refuseInverseMembership(payload.data);
    return payload;
  }
}
@Injectable()
@WorkspaceQueryHook('catalogItem.updateMany')
export class CatalogPriceInverseUpdateManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, payload: UpdateManyResolverArgs<Patch>): Promise<UpdateManyResolverArgs<Patch>> {
    this.guard.refuseInverseMembership(payload.data);
    return payload;
  }
}
@Injectable()
@WorkspaceQueryHook('catalogItem.destroyOne')
export class CatalogPriceHistoryDestroyOneHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = PRICE_LOCK_KEYS;
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: DestroyOneResolverArgs, scope?: WorkspaceTransactionScope): Promise<DestroyOneResolverArgs> {
    await this.guard.refuseCatalogHistory(auth, [payload.id], scope);
    return payload;
  }
}
@Injectable()
@WorkspaceQueryHook('catalogItem.mergeMany')
export class CatalogPriceHistoryMergeManyHook implements WorkspacePreQueryHookInstance {
  readonly transactionLockKeys = PRICE_LOCK_KEYS;
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: MergeManyResolverArgs, scope?: WorkspaceTransactionScope): Promise<MergeManyResolverArgs> {
    await this.guard.refuseCatalogHistory(auth, payload.ids, scope);
    return payload;
  }
}
@Injectable()
@WorkspaceQueryHook('catalogItem.destroyMany')
export class CatalogPriceHistoryDestroyManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: PriceListWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, _payload: DestroyManyResolverArgs): Promise<DestroyManyResolverArgs> {
    return this.guard.refuseUnsafeOperation();
  }
}
