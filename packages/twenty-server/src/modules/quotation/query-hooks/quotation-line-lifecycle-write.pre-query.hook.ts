import { Injectable } from '@nestjs/common';
import { WorkspaceQueryHook } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/decorators/workspace-query-hook.decorator';
import { type WorkspacePreQueryHookInstance } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/interfaces/workspace-query-hook.interface';
import { type RestoreOneResolverArgs, type RestoreManyResolverArgs, type DestroyManyResolverArgs, type MergeManyResolverArgs } from 'src/engine/api/graphql/workspace-resolver-builder/interfaces/workspace-resolvers-builder.interface';
import { QuotationQueryValidationException, QuotationQueryValidationExceptionCode } from 'src/modules/quotation/exceptions/quotation-query-validation.exception';

const refuse = (): never => {
  throw new QuotationQueryValidationException(
    'QUOTATION_DRAFT_SAVE_REQUIRED: use canonical draft save to modify or remove lines',
    QuotationQueryValidationExceptionCode.FORBIDDEN,
  );
};

@Injectable()
@WorkspaceQueryHook('quotationLine.restoreOne')
export class QuotationLineRestoreOnePreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(): Promise<RestoreOneResolverArgs> {
    return refuse();
  }
}

@Injectable()
@WorkspaceQueryHook('quotationLine.restoreMany')
export class QuotationLineRestoreManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(): Promise<RestoreManyResolverArgs> {
    return refuse();
  }
}

@Injectable()
@WorkspaceQueryHook('quotationLine.destroyMany')
export class QuotationLineDestroyManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(): Promise<DestroyManyResolverArgs> {
    return refuse();
  }
}

@Injectable()
@WorkspaceQueryHook('quotationLine.mergeMany')
export class QuotationLineMergeManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(): Promise<MergeManyResolverArgs> {
    return refuse();
  }
}
