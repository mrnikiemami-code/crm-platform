import {
  DEPENDENT_OWNERSHIP_COLUMNS,
  resolveDependentOwnershipTransfer,
} from 'src/engine/twenty-orm/repository/utils/resolve-dependent-ownership-transfer.util';
import { type WorkspaceTableShape } from 'src/engine/twenty-orm/table-shape/types/workspace-table-shape.type';

const RECORD_IDS = [
  '89b11637-b32d-4ef2-b2be-9f42f6cc3780',
  '6e92d0fe-6113-4663-9b27-400a1727471e',
];
const MEMBER_ID = '6289d853-5a89-4f60-9e0a-0a468257dbd4';

const makeArgs = (tableName: string, memberColumn: string) => ({
  tableShape: {
    schemaName: 'workspace_test',
    tableName,
    columnShapeByColumnName: {
      updatedBySource: { fieldName: 'updatedBy' },
    },
  } as unknown as WorkspaceTableShape,
  recordIds: RECORD_IDS,
  memberColumn,
  roleColumn: 'responsibleRoleId',
  setColumns: {
    [memberColumn]: MEMBER_ID,
    responsibleRoleId: MEMBER_ID,
    updatedBySource: 'MANUAL',
  },
});

describe('resolveDependentOwnershipTransfer', () => {
  it.each(Object.entries(DEPENDENT_OWNERSHIP_COLUMNS))(
    'limits the ownership transfer on %s to the selected rows and member',
    (table, { owner }) => {
      const result = resolveDependentOwnershipTransfer(makeArgs(table, owner));

      expect(result).toBeDefined();
      expect(JSON.parse(result ?? '{}')).toEqual({
        schema: 'workspace_test',
        table,
        recordIds: RECORD_IDS,
        memberId: MEMBER_ID,
      });
    },
  );

  it('does not arm ordinary or re-parenting updates', () => {
    const args = makeArgs('_eventLead', 'assignedToId');

    expect(
      resolveDependentOwnershipTransfer({
        ...args,
        setColumns: { ...args.setColumns, personId: MEMBER_ID },
      }),
    ).toBeUndefined();
    expect(
      resolveDependentOwnershipTransfer({
        ...args,
        setColumns: { ...args.setColumns, name: 'New name' },
      }),
    ).toBeUndefined();
    expect(
      resolveDependentOwnershipTransfer({
        ...args,
        setColumns: { responsibleRoleId: MEMBER_ID },
      }),
    ).toBeUndefined();
    expect(
      resolveDependentOwnershipTransfer(makeArgs('company', 'accountOwnerId')),
    ).toBeUndefined();
    expect(
      resolveDependentOwnershipTransfer({ ...args, recordIds: [] }),
    ).toBeUndefined();
  });

  it('distinguishes clearing from an invalid member id', () => {
    const args = makeArgs('_eventLead', 'assignedToId');

    expect(
      resolveDependentOwnershipTransfer({
        ...args,
        setColumns: { assignedToId: 'not-a-uuid' },
      }),
    ).toBeUndefined();
    const result = resolveDependentOwnershipTransfer({
      ...args,
      setColumns: { assignedToId: null },
    });

    expect(result).toBeDefined();
    expect(JSON.parse(result ?? '{}').memberId).toBeNull();
  });
});
