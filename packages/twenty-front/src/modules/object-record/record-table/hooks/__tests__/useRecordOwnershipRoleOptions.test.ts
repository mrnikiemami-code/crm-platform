import { useRecordOwnershipRoleOptions } from '@/object-record/record-table/hooks/useRecordOwnershipRoleOptions';
import { act, renderHook } from '@testing-library/react';

const mockUseQuery = jest.fn();
const mockRefetch = jest.fn();
const mockFetchMore = jest.fn();

jest.mock('@apollo/client/react', () => ({
  useQuery: (...args: unknown[]) => mockUseQuery(...args),
}));

describe('useRecordOwnershipRoleOptions', () => {
  beforeEach(() => {
    mockRefetch.mockClear().mockResolvedValue(undefined);
    mockFetchMore.mockReset().mockResolvedValue(undefined);
    mockUseQuery.mockReset().mockReturnValue({
      data: {
        recordOwnershipRoleOptionsPage: {
          nodes: [{ id: 'role-id', label: 'Sales' }],
          hasNextPage: true,
        },
      },
      loading: false,
      refetch: mockRefetch,
      fetchMore: mockFetchMore,
    });
  });

  it('starts one table-scoped query and reuses fresh options on open', () => {
    const { result } = renderHook(() =>
      useRecordOwnershipRoleOptions({
        objectMetadataId: 'object',
        enabled: true,
        preload: true,
      }),
    );

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        skip: false,
        variables: { objectMetadataId: 'object', first: 200, search: '' },
      }),
    );
    expect(result.current.roleOptions.options).toEqual([
      { id: 'role-id', label: 'Sales' },
    ]);

    act(() => result.current.refreshIfStale());
    expect(mockRefetch).not.toHaveBeenCalled();
  });

  it('does not request roles before selection and requests the next page by cursor only on scroll', async () => {
    const { result, rerender } = renderHook(
      ({ preload }) =>
        useRecordOwnershipRoleOptions({
          objectMetadataId: 'object',
          enabled: true,
          preload,
        }),
      { initialProps: { preload: false } },
    );
    expect(result.current.roleOptions.options).toBeUndefined();
    expect(mockUseQuery.mock.calls.every(([, options]) => options.skip)).toBe(
      true,
    );
    rerender({ preload: true });
    act(() => result.current.roleOptions.remoteSearch.onOpenChange(true));
    await act(async () => result.current.roleOptions.remoteSearch.onLoadMore());
    expect(mockFetchMore).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: { afterLabel: 'Sales', afterId: 'role-id' },
      }),
    );
  });

  it('refreshes stale options without suspending the warm picker', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    try {
      const { result, rerender } = renderHook(() =>
        useRecordOwnershipRoleOptions({
          objectMetadataId: 'object',
          enabled: true,
          preload: true,
        }),
      );
      now.mockReturnValue(61_001);
      act(() => result.current.refreshIfStale());
      expect(mockRefetch).toHaveBeenCalledTimes(1);

      mockUseQuery.mockReturnValue({
        data: {
          recordOwnershipRoleOptionsPage: {
            nodes: [{ id: 'role-id', label: 'Sales' }],
            hasNextPage: true,
          },
        },
        loading: true,
        refetch: mockRefetch,
        fetchMore: mockFetchMore,
      });
      rerender();

      expect(result.current.roleOptions.options).toEqual([
        { id: 'role-id', label: 'Sales' },
      ]);
      act(() => result.current.refreshIfStale());
      expect(mockRefetch).toHaveBeenCalledTimes(1);
    } finally {
      now.mockRestore();
    }
  });

  it('does not expose a previous object result while a new object is loading', () => {
    const { result, rerender } = renderHook(
      ({ objectMetadataId }) =>
        useRecordOwnershipRoleOptions({
          objectMetadataId,
          enabled: true,
          preload: true,
        }),
      { initialProps: { objectMetadataId: 'first-object' } },
    );

    mockUseQuery.mockReturnValue({
      data: {
        recordOwnershipRoleOptionsPage: {
          nodes: [{ id: 'role-id', label: 'Sales' }],
          hasNextPage: true,
        },
      },
      loading: true,
      refetch: mockRefetch,
      fetchMore: mockFetchMore,
    });
    rerender({ objectMetadataId: 'second-object' });

    expect(result.current.roleOptions.options).toBeUndefined();
  });

  it('skips the query and hides results when permission is absent', () => {
    const { result } = renderHook(() =>
      useRecordOwnershipRoleOptions({
        objectMetadataId: 'object',
        enabled: false,
        preload: true,
      }),
    );

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ skip: true }),
    );
    expect(result.current.roleOptions.options).toBeUndefined();
    act(() => result.current.refreshIfStale());
    expect(mockRefetch).not.toHaveBeenCalled();
  });
});
