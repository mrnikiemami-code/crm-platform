import { Injectable } from '@nestjs/common';

import { type WorkspacePreQueryHookInstance } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/interfaces/workspace-query-hook.interface';
import {
  type CreateManyResolverArgs,
  type CreateOneResolverArgs,
} from 'src/engine/api/graphql/workspace-resolver-builder/interfaces/workspace-resolvers-builder.interface';
import { WorkspaceQueryHook } from 'src/engine/api/graphql/workspace-query-runner/workspace-query-hook/decorators/workspace-query-hook.decorator';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  QuotationQueryValidationException,
  QuotationQueryValidationExceptionCode,
} from 'src/modules/quotation/exceptions/quotation-query-validation.exception';
import { CANONICAL_DRAFT_FIELDS } from 'src/modules/quotation/query-hooks/quotation-update-one.pre-query.hook';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import {
  findClientAccountingSnapshotOverrides,
  stripAccountingSnapshotFields,
} from 'src/modules/quotation/utils/quotation-accounting-snapshot.util';

@Injectable()
@WorkspaceQueryHook('quotation.createOne')
export class QuotationCreateOnePreQueryHook implements WorkspacePreQueryHookInstance {
  constructor(
    private readonly quotationPermissionService: QuotationPermissionService,
  ) {}

  async execute(
    authContext: WorkspaceAuthContext,
    _objectName: string,
    payload: CreateOneResolverArgs<Record<string, unknown>>,
  ): Promise<CreateOneResolverArgs<Record<string, unknown>>> {
    const rawData = payload.data ?? {};

    if (findClientAccountingSnapshotOverrides(rawData).length > 0) {
      throw new QuotationQueryValidationException(
        'ACCOUNTING_SNAPSHOT_CLIENT_FORBIDDEN: tax/currency accounting snapshots are server-owned',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    if (
      Object.keys(rawData).some(
        (key) => CANONICAL_DRAFT_FIELDS.has(key) && rawData[key] !== undefined,
      )
    ) {
      throw new QuotationQueryValidationException(
        'QUOTATION_DRAFT_SAVE_REQUIRED: use canonical draft save to set pricing, financial totals, issuer, or seller identity',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    if (
      rawData.quotationNumber !== undefined &&
      rawData.quotationNumber !== null &&
      String(rawData.quotationNumber).trim() !== ''
    ) {
      throw new QuotationQueryValidationException(
        'QUOTATION_NUMBER_IMMUTABLE: quotationNumber is assigned only on issuance',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    if (rawData.status !== undefined && rawData.status !== 'DRAFT') {
      throw new QuotationQueryValidationException(
        'QUOTATION_STATUS_TRANSITION_INVALID: new quotations must start in DRAFT',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    const heldPermissions =
      await this.quotationPermissionService.resolveHeldPermissions(authContext);

    if (!heldPermissions.includes('quotation.edit')) {
      throw new QuotationQueryValidationException(
        'PERMISSION_MISSING: quotation.edit is required to create a quotation',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    return {
      ...payload,
      data: stripAccountingSnapshotFields(rawData),
    };
  }
}

@Injectable()
@WorkspaceQueryHook('quotation.createMany')
export class QuotationCreateManyPreQueryHook implements WorkspacePreQueryHookInstance {
  async execute(): Promise<CreateManyResolverArgs> {
    throw new QuotationQueryValidationException(
      'quotation.createMany is not allowed; create quotations through canonical draft save',
      QuotationQueryValidationExceptionCode.FORBIDDEN,
    );
  }
}
