import { Injectable } from '@nestjs/common';
import { WorkspaceQueryHook } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/decorators/workspace-query-hook.decorator';
import { type WorkspacePreQueryHookInstance } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/interfaces/workspace-query-hook.interface';
import {
  type CreateOneResolverArgs,
  type CreateManyResolverArgs,
  type UpdateOneResolverArgs,
  type UpdateManyResolverArgs,
  type DeleteOneResolverArgs,
  type DeleteManyResolverArgs,
  type DestroyOneResolverArgs,
  type DestroyManyResolverArgs,
  type RestoreOneResolverArgs,
  type RestoreManyResolverArgs,
  type MergeManyResolverArgs,
} from 'src/engine/api/graphql/workspace-resolver-builder/interfaces/workspace-resolvers-builder.interface';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  QuotationQueryValidationException,
  QuotationQueryValidationExceptionCode,
} from 'src/modules/quotation/exceptions/quotation-query-validation.exception';
import { isNativeAccountingPartyLinkWrite } from 'src/modules/quotation/services/accounting-party-write-guard.service';
import { isQuotationApplication } from 'src/modules/quotation/utils/quotation-application.util';

// A destination link decides which vendor record a push, a document send or a finance
// report targets. Only the Quotation application, after its own identity and scope checks,
// creates or settles links through the record API. Server domain services write them
// through their own transactions, and the native party apply only inside its in-process
// scope for the exact link record. No principal removes, restores or merges a link, so a
// forged or reparented link can never be introduced through the generic record API.
export const assertAccountingLinkWriter = (
  authContext: WorkspaceAuthContext,
): void => {
  if (!isQuotationApplication(authContext)) {
    throw new QuotationQueryValidationException(
      'ACCOUNTING_LINK_WRITE_FORBIDDEN',
      QuotationQueryValidationExceptionCode.FORBIDDEN,
    );
  }
};

const refuseLinkRemoval = (): never => {
  throw new QuotationQueryValidationException(
    'ACCOUNTING_LINK_REMOVAL_FORBIDDEN',
    QuotationQueryValidationExceptionCode.FORBIDDEN,
  );
};

@Injectable()
@WorkspaceQueryHook('accountingItemLink.createOne')
export class AccountingItemLinkCreateOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    authContext: WorkspaceAuthContext,
    _objectName: string,
    payload: CreateOneResolverArgs,
  ): Promise<CreateOneResolverArgs> {
    assertAccountingLinkWriter(authContext);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('accountingItemLink.createMany')
export class AccountingItemLinkCreateManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    authContext: WorkspaceAuthContext,
    _objectName: string,
    payload: CreateManyResolverArgs,
  ): Promise<CreateManyResolverArgs> {
    assertAccountingLinkWriter(authContext);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('accountingItemLink.updateOne')
export class AccountingItemLinkUpdateOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    authContext: WorkspaceAuthContext,
    _objectName: string,
    payload: UpdateOneResolverArgs,
  ): Promise<UpdateOneResolverArgs> {
    assertAccountingLinkWriter(authContext);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('accountingItemLink.updateMany')
export class AccountingItemLinkUpdateManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    authContext: WorkspaceAuthContext,
    _objectName: string,
    payload: UpdateManyResolverArgs,
  ): Promise<UpdateManyResolverArgs> {
    assertAccountingLinkWriter(authContext);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('accountingItemLink.deleteOne')
export class AccountingItemLinkDeleteOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: DeleteOneResolverArgs,
  ): Promise<DeleteOneResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingItemLink.deleteMany')
export class AccountingItemLinkDeleteManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: DeleteManyResolverArgs,
  ): Promise<DeleteManyResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingItemLink.destroyOne')
export class AccountingItemLinkDestroyOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: DestroyOneResolverArgs,
  ): Promise<DestroyOneResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingItemLink.destroyMany')
export class AccountingItemLinkDestroyManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: DestroyManyResolverArgs,
  ): Promise<DestroyManyResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingItemLink.restoreOne')
export class AccountingItemLinkRestoreOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: RestoreOneResolverArgs,
  ): Promise<RestoreOneResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingItemLink.restoreMany')
export class AccountingItemLinkRestoreManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: RestoreManyResolverArgs,
  ): Promise<RestoreManyResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingItemLink.mergeMany')
export class AccountingItemLinkMergeManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: MergeManyResolverArgs,
  ): Promise<MergeManyResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingPartyLink.createOne')
export class AccountingPartyLinkCreateOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    authContext: WorkspaceAuthContext,
    _objectName: string,
    payload: CreateOneResolverArgs,
  ): Promise<CreateOneResolverArgs> {
    if (
      payload.upsert === true ||
      !isNativeAccountingPartyLinkWrite(
        authContext,
        'createOne',
        payload.data?.id,
      )
    ) {
      assertAccountingLinkWriter(authContext);
    }
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('accountingPartyLink.createMany')
export class AccountingPartyLinkCreateManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    authContext: WorkspaceAuthContext,
    _objectName: string,
    payload: CreateManyResolverArgs,
  ): Promise<CreateManyResolverArgs> {
    assertAccountingLinkWriter(authContext);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('accountingPartyLink.updateOne')
export class AccountingPartyLinkUpdateOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    authContext: WorkspaceAuthContext,
    _objectName: string,
    payload: UpdateOneResolverArgs,
  ): Promise<UpdateOneResolverArgs> {
    if (
      !isNativeAccountingPartyLinkWrite(authContext, 'updateOne', payload.id)
    ) {
      assertAccountingLinkWriter(authContext);
    }
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('accountingPartyLink.updateMany')
export class AccountingPartyLinkUpdateManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    authContext: WorkspaceAuthContext,
    _objectName: string,
    payload: UpdateManyResolverArgs,
  ): Promise<UpdateManyResolverArgs> {
    assertAccountingLinkWriter(authContext);
    return payload;
  }
}

@Injectable()
@WorkspaceQueryHook('accountingPartyLink.deleteOne')
export class AccountingPartyLinkDeleteOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: DeleteOneResolverArgs,
  ): Promise<DeleteOneResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingPartyLink.deleteMany')
export class AccountingPartyLinkDeleteManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: DeleteManyResolverArgs,
  ): Promise<DeleteManyResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingPartyLink.destroyOne')
export class AccountingPartyLinkDestroyOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: DestroyOneResolverArgs,
  ): Promise<DestroyOneResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingPartyLink.destroyMany')
export class AccountingPartyLinkDestroyManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: DestroyManyResolverArgs,
  ): Promise<DestroyManyResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingPartyLink.restoreOne')
export class AccountingPartyLinkRestoreOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: RestoreOneResolverArgs,
  ): Promise<RestoreOneResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingPartyLink.restoreMany')
export class AccountingPartyLinkRestoreManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: RestoreManyResolverArgs,
  ): Promise<RestoreManyResolverArgs> {
    return refuseLinkRemoval();
  }
}

@Injectable()
@WorkspaceQueryHook('accountingPartyLink.mergeMany')
export class AccountingPartyLinkMergeManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(
    _authContext: WorkspaceAuthContext,
    _objectName: string,
    _payload: MergeManyResolverArgs,
  ): Promise<MergeManyResolverArgs> {
    return refuseLinkRemoval();
  }
}
