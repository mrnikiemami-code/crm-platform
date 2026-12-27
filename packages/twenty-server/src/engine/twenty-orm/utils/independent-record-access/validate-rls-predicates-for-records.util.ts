import { isDefined } from 'twenty-shared/utils';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import {
  TwentyOrmException,
  TwentyOrmExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';
import { isRecordMatchingRLSRowLevelPermissionPredicate } from 'src/engine/twenty-orm/utils/independent-record-access/is-record-matching-rls-row-level-permission-predicate.util';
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
  if (shouldBypassPermissionChecks) {
    return;
  }

  const filter = resolveRowLevelPermissionRecordFilter({
    internalContext,
    authContext,
    objectMetadata,
  });

  if (
    isDefined(filter) &&
    records.some(
      (record) =>
        !isRecordMatchingRLSRowLevelPermissionPredicate({
          record,
          filter,
          flatObjectMetadata: objectMetadata,
          flatFieldMetadataMaps: internalContext.flatFieldMetadataMaps,
        }),
    )
  ) {
    throw new TwentyOrmException(
      errorMessage,
      TwentyOrmExceptionCode.RLS_VALIDATION_FAILED,
    );
  }
};
