import {
  RECORD_OWNERSHIP_ROLE_OPTIONS,
  type RecordOwnershipRoleOption,
} from '@/object-record/record-table/graphql/queries/recordOwnershipRoleOptions';
import { useQuery } from '@apollo/client/react';
import { useEffect, useRef } from 'react';
import { isDefined } from 'twenty-shared/utils';

const ROLE_OPTIONS_MAX_AGE_MS = 60_000;

export type RecordOwnershipRoleOptionsState = {
  options: RecordOwnershipRoleOption[] | undefined;
  loading: boolean;
  hasError: boolean;
  retry: () => void;
};

export const useRecordOwnershipRoleOptions = ({
  objectMetadataId,
  enabled,
}: {
  objectMetadataId: string;
  enabled: boolean;
}) => {
  // Keep the permission-checked query mounted with the table, not the dialog.
  // A new table/session still obtains its own server-authorized result.
  const { data, loading, error, refetch } = useQuery(
    RECORD_OWNERSHIP_ROLE_OPTIONS,
    {
      skip: !enabled,
      variables: { objectMetadataId },
      fetchPolicy: 'network-only',
      notifyOnNetworkStatusChange: true,
    },
  );
  const lastLoaded = useRef<{ objectMetadataId: string; at: number } | undefined>(
    undefined,
  );

  useEffect(() => {
    if (!enabled) {
      lastLoaded.current = undefined;
    } else if (!loading && !isDefined(error) && isDefined(data)) {
      lastLoaded.current = { objectMetadataId, at: Date.now() };
    }
  }, [data, enabled, error, loading, objectMetadataId]);

  const retry = () => {
    if (enabled && !loading) {
      void refetch().catch(() => undefined);
    }
  };

  const refreshIfStale = () => {
    const previous = lastLoaded.current;

    if (
      enabled &&
      !loading &&
      (isDefined(error) ||
        !isDefined(previous) ||
        previous.objectMetadataId !== objectMetadataId ||
        Date.now() - previous.at >= ROLE_OPTIONS_MAX_AGE_MS)
    ) {
      retry();
    }
  };

  const roleOptions: RecordOwnershipRoleOptionsState = {
    options:
      enabled &&
      !isDefined(error) &&
      (!loading || lastLoaded.current?.objectMetadataId === objectMetadataId)
        ? data?.recordOwnershipRoleOptions
        : undefined,
    loading: enabled && loading,
    hasError: enabled && isDefined(error),
    retry,
  };

  return { roleOptions, refreshIfStale };
};
