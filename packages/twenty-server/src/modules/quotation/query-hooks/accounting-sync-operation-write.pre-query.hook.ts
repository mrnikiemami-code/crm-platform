import { Injectable } from '@nestjs/common';
import { WorkspaceQueryHook } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/decorators/workspace-query-hook.decorator';
import { type WorkspacePreQueryHookInstance } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/interfaces/workspace-query-hook.interface';
import { type CreateOneResolverArgs, type CreateManyResolverArgs, type UpdateOneResolverArgs, type UpdateManyResolverArgs, type DeleteOneResolverArgs, type DeleteManyResolverArgs, type DestroyOneResolverArgs, type DestroyManyResolverArgs, type RestoreOneResolverArgs, type RestoreManyResolverArgs, type MergeManyResolverArgs } from 'src/engine/api/graphql/workspace-resolver-builder/interfaces/workspace-resolvers-builder.interface';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { QuotationQueryValidationException, QuotationQueryValidationExceptionCode } from 'src/modules/quotation/exceptions/quotation-query-validation.exception';
import { isQuotationApplication } from 'src/modules/quotation/utils/quotation-application.util';

// The sync ledger is the no-replay evidence for every accounting write. Workspace
// roles with "all objects" grants must not reset, delete or forge a claim through the
// generic record API; only the Quotation application's worker writes it, and no
// principal removes or restores a row.
export const assertAccountingLedgerWriter = (authContext: WorkspaceAuthContext): void => {
  if (!isQuotationApplication(authContext)) {
    throw new QuotationQueryValidationException('ACCOUNTING_SYNC_OPERATION_WRITE_FORBIDDEN', QuotationQueryValidationExceptionCode.FORBIDDEN);
  }
};

const refuseLedgerRemoval = (): never => {
  throw new QuotationQueryValidationException('ACCOUNTING_SYNC_OPERATION_REMOVAL_FORBIDDEN', QuotationQueryValidationExceptionCode.FORBIDDEN);
};

@Injectable()
@WorkspaceQueryHook('accountingSyncOperation.createOne')
export class AccountingSyncOperationCreateOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(authContext: WorkspaceAuthContext, _objectName: string, payload: CreateOneResolverArgs): Promise<CreateOneResolverArgs> {
    assertAccountingLedgerWriter(authContext);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('accountingSyncOperation.createMany')
export class AccountingSyncOperationCreateManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(authContext: WorkspaceAuthContext, _objectName: string, payload: CreateManyResolverArgs): Promise<CreateManyResolverArgs> {
    assertAccountingLedgerWriter(authContext);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('accountingSyncOperation.updateOne')
export class AccountingSyncOperationUpdateOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(authContext: WorkspaceAuthContext, _objectName: string, payload: UpdateOneResolverArgs): Promise<UpdateOneResolverArgs> {
    assertAccountingLedgerWriter(authContext);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('accountingSyncOperation.updateMany')
export class AccountingSyncOperationUpdateManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(authContext: WorkspaceAuthContext, _objectName: string, payload: UpdateManyResolverArgs): Promise<UpdateManyResolverArgs> {
    assertAccountingLedgerWriter(authContext);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('accountingSyncOperation.deleteOne')
export class AccountingSyncOperationDeleteOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(_authContext: WorkspaceAuthContext, _objectName: string, _payload: DeleteOneResolverArgs): Promise<DeleteOneResolverArgs> {
    return refuseLedgerRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingSyncOperation.deleteMany')
export class AccountingSyncOperationDeleteManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(_authContext: WorkspaceAuthContext, _objectName: string, _payload: DeleteManyResolverArgs): Promise<DeleteManyResolverArgs> {
    return refuseLedgerRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingSyncOperation.destroyOne')
export class AccountingSyncOperationDestroyOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(_authContext: WorkspaceAuthContext, _objectName: string, _payload: DestroyOneResolverArgs): Promise<DestroyOneResolverArgs> {
    return refuseLedgerRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingSyncOperation.destroyMany')
export class AccountingSyncOperationDestroyManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(_authContext: WorkspaceAuthContext, _objectName: string, _payload: DestroyManyResolverArgs): Promise<DestroyManyResolverArgs> {
    return refuseLedgerRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingSyncOperation.restoreOne')
export class AccountingSyncOperationRestoreOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(_authContext: WorkspaceAuthContext, _objectName: string, _payload: RestoreOneResolverArgs): Promise<RestoreOneResolverArgs> {
    return refuseLedgerRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingSyncOperation.restoreMany')
export class AccountingSyncOperationRestoreManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(_authContext: WorkspaceAuthContext, _objectName: string, _payload: RestoreManyResolverArgs): Promise<RestoreManyResolverArgs> {
    return refuseLedgerRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingSyncOperation.mergeMany')
export class AccountingSyncOperationMergeManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(_authContext: WorkspaceAuthContext, _objectName: string, _payload: MergeManyResolverArgs): Promise<MergeManyResolverArgs> {
    return refuseLedgerRemoval();
  }
}
