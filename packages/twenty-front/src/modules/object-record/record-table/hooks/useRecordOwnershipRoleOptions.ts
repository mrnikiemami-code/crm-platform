import {
  RECORD_OWNERSHIP_ROLE_OPTIONS_PAGE,
  type RecordOwnershipRoleOption,
} from '@/object-record/record-table/graphql/queries/recordOwnershipRoleOptions';
import { type SelectProps } from '@/ui/input/components/Select';
import { useQuery } from '@apollo/client/react';
import { useEffect, useRef, useState } from 'react';
import { QUERY_MAX_RECORDS } from 'twenty-shared/constants';
import { useDebounce } from 'use-debounce';

const ROLE_OPTIONS_MAX_AGE_MS = 60_000;
const ROLE_OPTIONS_DEBOUNCE_MS = 300;

export type RecordOwnershipRoleOptionsState = {
  options: RecordOwnershipRoleOption[] | undefined;
  firstPageOptions: RecordOwnershipRoleOption[] | undefined;
  remoteSearch: NonNullable<SelectProps<string>['remoteSearch']>;
};

export const useRecordOwnershipRoleOptions = ({
  objectMetadataId,
  enabled,
  preload,
}: {
  objectMetadataId: string;
  enabled: boolean;
  preload: boolean;
}) => {
  const [startedObjectId, setStartedObjectId] = useState<string>();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch] = useDebounce(search.trim(), ROLE_OPTIONS_DEBOUNCE_MS);
  const active = enabled && (preload || startedObjectId === objectMetadataId);
  const searching = isOpen && search.trim().length > 0;
  const searchPending = searching && search.trim() !== debouncedSearch;
  const paging = useRef<symbol | null>(null);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setStartedObjectId(undefined);
    } else if (preload) {
      setStartedObjectId(objectMetadataId);
    }
  }, [enabled, objectMetadataId, preload]);

  // Preload only after an explicit selection, and only the bounded first
  // page. Keep the unfiltered page warm independently of dropdown searches.
  const baseQuery = useQuery(RECORD_OWNERSHIP_ROLE_OPTIONS_PAGE, {
    skip: !active,
    variables: { objectMetadataId, first: QUERY_MAX_RECORDS, search: '' },
    fetchPolicy: 'network-only',
    notifyOnNetworkStatusChange: true,
  });
  const searchQuery = useQuery(RECORD_OWNERSHIP_ROLE_OPTIONS_PAGE, {
    skip: !active || !searching || searchPending,
    variables: {
      objectMetadataId,
      first: QUERY_MAX_RECORDS,
      search: debouncedSearch,
    },
    fetchPolicy: 'network-only',
    notifyOnNetworkStatusChange: true,
  });
  const lastLoaded = useRef<{ objectMetadataId: string; at: number } | undefined>(undefined);
  useEffect(() => {
    if (!active) {
      lastLoaded.current = undefined;
    } else if (!baseQuery.loading && !baseQuery.error && baseQuery.data) {
      lastLoaded.current = { objectMetadataId, at: Date.now() };
    }
  }, [
    active,
    baseQuery.data,
    baseQuery.error,
    baseQuery.loading,
    objectMetadataId,
  ]);

  const firstPage =
    active &&
    !baseQuery.error &&
    (!baseQuery.loading ||
      lastLoaded.current?.objectMetadataId === objectMetadataId)
      ? baseQuery.data?.recordOwnershipRoleOptionsPage
      : undefined;
  const query = searching ? searchQuery : baseQuery;
  const page = searching
    ? !searchPending &&
      !searchQuery.error &&
      (!searchQuery.loading || isLoadingMore)
      ? searchQuery.data?.recordOwnershipRoleOptionsPage
      : undefined
    : firstPage;

  const refreshIfStale = () => {
    const previous = lastLoaded.current;
    if (
      active &&
      !baseQuery.loading &&
      (baseQuery.error ||
        !previous ||
        previous.objectMetadataId !== objectMetadataId ||
        Date.now() - previous.at >= ROLE_OPTIONS_MAX_AGE_MS)
    ) {
      void baseQuery.refetch().catch(() => undefined);
    }
  };

  const loadMore = async () => {
    const last = page?.nodes.at(-1);
    if (
      !active ||
      !isOpen ||
      searchPending ||
      query.loading ||
      !page?.hasNextPage ||
      !last ||
      paging.current !== null
    ) {
      return;
    }

    const request = Symbol();
    paging.current = request;
    setIsLoadingMore(true);
    setLoadMoreError(false);
    try {
      await query.fetchMore({
        variables: { afterLabel: last.label, afterId: last.id },
        updateQuery: (previous, { fetchMoreResult }) => {
          const next = fetchMoreResult?.recordOwnershipRoleOptionsPage;
          if (!next) {
            return previous;
          }
          return {
            recordOwnershipRoleOptionsPage: {
              ...next,
              nodes: [
                ...new Map(
                  [...previous.recordOwnershipRoleOptionsPage.nodes, ...next.nodes]
                    .map((role) => [role.id, role]),
                ).values(),
              ],
            },
          };
        },
      });
    } catch {
      if (paging.current === request) {
        setLoadMoreError(true);
      }
    } finally {
      if (paging.current === request) {
        paging.current = null;
        setIsLoadingMore(false);
      }
    }
  };

  const onSearchChange = (value: string) => {
    paging.current = null;
    setIsLoadingMore(false);
    setLoadMoreError(false);
    setSearch(value);
  };

  const roleOptions: RecordOwnershipRoleOptionsState = {
    options: active ? page?.nodes : undefined,
    firstPageOptions: firstPage?.nodes,
    remoteSearch: {
      onOpenChange: setIsOpen,
      onSearchChange,
      hasMore: active && !!page?.hasNextPage && !searchPending,
      loading: active && (query.loading || searchPending || isLoadingMore),
      hasError: active && (!!query.error || loadMoreError),
      onLoadMore: () => void loadMore(),
      onRetry: () => {
        if (loadMoreError) {
          void loadMore();
        } else if (active && !searchPending) {
          void query.refetch().catch(() => undefined);
        }
      },
    },
  };

  return { roleOptions, refreshIfStale };
};
