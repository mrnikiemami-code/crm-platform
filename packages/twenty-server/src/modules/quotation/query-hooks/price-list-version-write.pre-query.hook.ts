import { Injectable } from '@nestjs/common';

import { WorkspaceQueryHook } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/decorators/workspace-query-hook.decorator';
import { type WorkspacePreQueryHookInstance } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/interfaces/workspace-query-hook.interface';
import { PriceListWriteGuardService } from 'src/modules/quotation/services/price-list-write-guard.service';

// Version rows are written only by the pricing workspace so a generic record
// mutation cannot publish, overlap, or reopen a sealed interval.
class PriceListVersionWriteHook implements WorkspacePreQueryHookInstance {
  constructor(protected readonly guard: PriceListWriteGuardService) {}
  async execute(): Promise<never> {
    return this.guard.refuseDirectVersionWrite();
  }
}

@Injectable()
@WorkspaceQueryHook('priceListVersion.createOne')
export class PriceListVersionCreateOneHook extends PriceListVersionWriteHook {
  constructor(guard: PriceListWriteGuardService) { super(guard); }
}
@Injectable()
@WorkspaceQueryHook('priceListVersion.createMany')
export class PriceListVersionCreateManyHook extends PriceListVersionWriteHook {
  constructor(guard: PriceListWriteGuardService) { super(guard); }
}
@Injectable()
@WorkspaceQueryHook('priceListVersion.updateOne')
export class PriceListVersionUpdateOneHook extends PriceListVersionWriteHook {
  constructor(guard: PriceListWriteGuardService) { super(guard); }
}
@Injectable()
@WorkspaceQueryHook('priceListVersion.updateMany')
export class PriceListVersionUpdateManyHook extends PriceListVersionWriteHook {
  constructor(guard: PriceListWriteGuardService) { super(guard); }
}
@Injectable()
@WorkspaceQueryHook('priceListVersion.deleteOne')
export class PriceListVersionDeleteOneHook extends PriceListVersionWriteHook {
  constructor(guard: PriceListWriteGuardService) { super(guard); }
}
@Injectable()
@WorkspaceQueryHook('priceListVersion.deleteMany')
export class PriceListVersionDeleteManyHook extends PriceListVersionWriteHook {
  constructor(guard: PriceListWriteGuardService) { super(guard); }
}
@Injectable()
@WorkspaceQueryHook('priceListVersion.destroyOne')
export class PriceListVersionDestroyOneHook extends PriceListVersionWriteHook {
  constructor(guard: PriceListWriteGuardService) { super(guard); }
}
@Injectable()
@WorkspaceQueryHook('priceListVersion.destroyMany')
export class PriceListVersionDestroyManyHook extends PriceListVersionWriteHook {
  constructor(guard: PriceListWriteGuardService) { super(guard); }
}
@Injectable()
@WorkspaceQueryHook('priceListVersion.restoreOne')
export class PriceListVersionRestoreOneHook extends PriceListVersionWriteHook {
  constructor(guard: PriceListWriteGuardService) { super(guard); }
}
@Injectable()
@WorkspaceQueryHook('priceListVersion.restoreMany')
export class PriceListVersionRestoreManyHook extends PriceListVersionWriteHook {
  constructor(guard: PriceListWriteGuardService) { super(guard); }
}
@Injectable()
@WorkspaceQueryHook('priceListVersion.mergeMany')
export class PriceListVersionMergeManyHook extends PriceListVersionWriteHook {
  constructor(guard: PriceListWriteGuardService) { super(guard); }
}
