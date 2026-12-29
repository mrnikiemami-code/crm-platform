import { useRecordOwnershipRoleOptions } from '@/object-record/record-table/hooks/useRecordOwnershipRoleOptions';
import { act, renderHook } from '@testing-library/react';

const mockUseQuery = jest.fn();
const mockRefetch = jest.fn();

jest.mock('@apollo/client/react', () => ({
  useQuery: (...args: unknown[]) => mockUseQuery(...args),
}));

describe('useRecordOwnershipRoleOptions', () => {
  beforeEach(() => {
    mockRefetch.mockClear().mockResolvedValue(undefined);
    mockUseQuery.mockReset().mockReturnValue({
      data: {
        recordOwnershipRoleOptions: [{ id: 'role-id', label: 'Sales' }],
      },
      loading: false,
      refetch: mockRefetch,
    });
  });

  it('starts one table-scoped query and reuses fresh options on open', () => {
    const { result } = renderHook(() =>
      useRecordOwnershipRoleOptions({
        objectMetadataId: 'object',
        enabled: true,
      }),
    );

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        skip: false,
        variables: { objectMetadataId: 'object' },
      }),
    );
    expect(result.current.roleOptions.options).toEqual([
      { id: 'role-id', label: 'Sales' },
    ]);

    act(() => result.current.refreshIfStale());
    expect(mockRefetch).not.toHaveBeenCalled();
  });

  it('refreshes stale options without suspending the warm picker', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    try {
      const { result, rerender } = renderHook(() =>
        useRecordOwnershipRoleOptions({
          objectMetadataId: 'object',
          enabled: true,
        }),
      );
      now.mockReturnValue(61_001);
      act(() => result.current.refreshIfStale());
      expect(mockRefetch).toHaveBeenCalledTimes(1);

      mockUseQuery.mockReturnValue({
        data: {
          recordOwnershipRoleOptions: [{ id: 'role-id', label: 'Sales' }],
        },
        loading: true,
        refetch: mockRefetch,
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
        useRecordOwnershipRoleOptions({ objectMetadataId, enabled: true }),
      { initialProps: { objectMetadataId: 'first-object' } },
    );

    mockUseQuery.mockReturnValue({
      data: {
        recordOwnershipRoleOptions: [{ id: 'role-id', label: 'Sales' }],
      },
      loading: true,
      refetch: mockRefetch,
    });
    rerender({ objectMetadataId: 'second-object' });

    expect(result.current.roleOptions.options).toBeUndefined();
  });

  it('skips the query and hides results when permission is absent', () => {
    const { result } = renderHook(() =>
      useRecordOwnershipRoleOptions({
        objectMetadataId: 'object',
        enabled: false,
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
