import { isDefined } from 'twenty-shared/utils';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import {
  TwentyOrmException,
  TwentyOrmExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';
import {
  createRecordMatcher,
  isRecordMatchingRLSRowLevelPermissionPredicate,
} from 'src/engine/twenty-orm/utils/independent-record-access/is-record-matching-rls-row-level-permission-predicate.util';
import { resolveRowLevelPermissionRecordFilter } from 'src/engine/twenty-orm/utils/independent-record-access/resolve-row-level-permission-record-filter.util';

export const validateRLSPredicatesForRecords = ({
  records,
  objectMetadata,
  internalContext,
  authContext,
  shouldBypassPermissionChecks,
  errorMessage = 'Record does not satisfy row-level security constraints of your current role',
}: {
  records: Record<string, unknown>[];
  objectMetadata: FlatObjectMetadata;
  internalContext: Parameters<
    typeof resolveRowLevelPermissionRecordFilter
  >[0]['internalContext'];
  authContext: WorkspaceAuthContext;
  shouldBypassPermissionChecks: boolean;
  errorMessage?: string;
}): void => {
  if (shouldBypassPermissionChecks || records.length === 0) {
    return;
  }

  const filter = resolveRowLevelPermissionRecordFilter({
    internalContext,
    authContext,
    objectMetadata,
  });

  if (!isDefined(filter)) {
    return;
  }

  validateRecordsAgainstRLSFilter({
    records,
    filter,
    objectMetadata,
    internalContext,
    errorMessage,
  });
};

// Batch updates already resolved this filter for their writable-id query.
export const validateRecordsAgainstRLSFilter = ({
  records,
  filter,
  objectMetadata,
  internalContext,
  errorMessage,
}: {
  records: Record<string, unknown>[];
  filter: NonNullable<ReturnType<typeof resolveRowLevelPermissionRecordFilter>>;
  objectMetadata: FlatObjectMetadata;
  internalContext: Parameters<
    typeof resolveRowLevelPermissionRecordFilter
  >[0]['internalContext'];
  errorMessage: string;
}): void => {
  const context = {
    filter,
    flatObjectMetadata: objectMetadata,
    flatFieldMetadataMaps: internalContext.flatFieldMetadataMaps,
  };
  const valid =
    records.length === 1
      ? isRecordMatchingRLSRowLevelPermissionPredicate({
          ...context,
          record: records[0],
        })
      : records.every(createRecordMatcher(context));

  if (!valid) {
    throw new TwentyOrmException(
      errorMessage,
      TwentyOrmExceptionCode.RLS_VALIDATION_FAILED,
    );
  }
};
