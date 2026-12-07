import { Injectable } from '@nestjs/common';
import { WorkspaceQueryHook } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/decorators/workspace-query-hook.decorator';
import { type WorkspacePreQueryHookInstance } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/interfaces/workspace-query-hook.interface';
import { type CreateOneResolverArgs, type CreateManyResolverArgs, type UpdateOneResolverArgs, type UpdateManyResolverArgs, type MergeManyResolverArgs } from 'src/engine/api/graphql/workspace-resolver-builder/interfaces/workspace-resolvers-builder.interface';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { CatalogBasePriceWriteGuardService } from 'src/modules/quotation/services/catalog-base-price-write-guard.service';

type Patch = Record<string, unknown>;

@Injectable()
@WorkspaceQueryHook('catalogItem.createOne')
export class CatalogBasePriceCreateOneHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: CreateOneResolverArgs<Patch>): Promise<CreateOneResolverArgs<Patch>> {
    if (payload.upsert) this.guard.refuseBulk(payload.data);
    await this.guard.normalize(auth, payload.data);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('catalogItem.createMany')
export class CatalogBasePriceCreateManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: CreateManyResolverArgs<Patch>): Promise<CreateManyResolverArgs<Patch>> {
    for (const row of payload.data) {
      if (payload.upsert) this.guard.refuseBulk(row);
      await this.guard.normalize(auth, row);
    }
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('catalogItem.updateOne')
export class CatalogBasePriceUpdateOneHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: UpdateOneResolverArgs<Patch>): Promise<UpdateOneResolverArgs<Patch>> {
    await this.guard.normalize(auth, payload.data, payload.id);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('catalogItem.updateMany')
export class CatalogBasePriceUpdateManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(_auth: WorkspaceAuthContext, _object: string, payload: UpdateManyResolverArgs<Patch>): Promise<UpdateManyResolverArgs<Patch>> {
    this.guard.refuseBulk(payload.data);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('catalogItem.mergeMany')
export class CatalogBasePriceMergeManyHook implements WorkspacePreQueryHookInstance {
  constructor(private readonly guard: CatalogBasePriceWriteGuardService) {}
  async execute(auth: WorkspaceAuthContext, _object: string, payload: MergeManyResolverArgs): Promise<MergeManyResolverArgs> {
    await this.guard.refusePricedMerge(auth, payload.ids);
    return payload;
  }
}
