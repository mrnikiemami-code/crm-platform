import { type ObjectsPermissions } from 'twenty-shared/types';

import {
  accessScope,
  anchorField,
  attachment,
  attachmentTargetField,
  buildScopeEnvironment,
  buildScopeRelationField,
  grant,
  person,
  workRecord,
} from 'src/engine/twenty-orm/entity-permission-scope/utils/__tests__/entity-permission-scope.fixture';
import { getEntityPermissionScopeIndex } from 'src/engine/twenty-orm/entity-permission-scope/utils/get-entity-permission-scope-index.util';
import {
  type EntityPermissionScopeWriteKind,
  resolveEntityPermissionScopeWriteRefusal,
} from 'src/engine/twenty-orm/entity-permission-scope/utils/resolve-entity-permission-scope-write-refusal.util';

const environment = buildScopeEnvironment([
  anchorField,
  buildScopeRelationField(),
  attachmentTargetField,
]);
const index = getEntityPermissionScopeIndex({
  flatObjectMetadataMaps: environment.flatObjectMetadataMaps,
  flatFieldMetadataMaps: environment.flatFieldMetadataMaps,
});

const OPERATOR: ObjectsPermissions = {
  [accessScope.id]: grant({ read: true, update: true }),
};
const MEMBER: ObjectsPermissions = {
  [accessScope.id]: grant({ read: true }),
};

const refusal = ({
  objectMetadataId = workRecord.id,
  kind,
  writtenRecords = [],
  objectsPermissions = MEMBER,
}: {
  objectMetadataId?: string;
  kind: EntityPermissionScopeWriteKind;
  writtenRecords?: Record<string, unknown>[];
  objectsPermissions?: ObjectsPermissions;
}) =>
  resolveEntityPermissionScopeWriteRefusal({
    index,
    objectMetadataId,
    kind,
    objectsPermissions,
    writtenRecords,
  });

describe('resolveEntityPermissionScopeWriteRefusal', () => {
  it('leaves creation and ordinary updates of a bound object to the gate', () => {
    expect(
      refusal({ kind: 'insert', writtenRecords: [{ scopeId: 'scope-1' }] }),
    ).toBeUndefined();
    expect(
      refusal({ kind: 'update', writtenRecords: [{ title: 'renamed' }] }),
    ).toBeUndefined();
  });

  it('keeps the scope of a record immutable', () => {
    expect(
      refusal({ kind: 'update', writtenRecords: [{ scopeId: 'scope-2' }] }),
    ).toBe('the permission scope of a record cannot be changed');
  });

  it.each<EntityPermissionScopeWriteKind>([
    'batch-update',
    'upsert',
    'soft-delete',
    'restore',
    'delete',
  ])('refuses %s on a bound object', (kind) => {
    expect(refusal({ kind })).toBe(
      `${kind} is not available for permission-scoped records`,
    );
  });

  it('lets only an explicitly granted operator write the registry', () => {
    expect(refusal({ objectMetadataId: accessScope.id, kind: 'insert' })).toBe(
      'only an explicitly granted operator may change the permission scope registry',
    );
    expect(
      refusal({
        objectMetadataId: accessScope.id,
        kind: 'insert',
        objectsPermissions: OPERATOR,
      }),
    ).toBeUndefined();
  });

  it('keeps the anchor of a registry row immutable', () => {
    expect(
      refusal({
        objectMetadataId: accessScope.id,
        kind: 'update',
        objectsPermissions: OPERATOR,
        writtenRecords: [{ anchorObjectUid: 'other-anchor-uid' }],
      }),
    ).toBe('the anchor of a permission scope cannot be changed');
  });

  it('refuses linking a secondary record to a scoped record', () => {
    expect(
      refusal({
        objectMetadataId: attachment.id,
        kind: 'insert',
        writtenRecords: [{ targetWorkRecordId: 'record-1' }],
      }),
    ).toBe('records cannot be linked to a permission-scoped record');
    expect(
      refusal({
        objectMetadataId: attachment.id,
        kind: 'update',
        writtenRecords: [{ targetWorkRecordId: null }],
      }),
    ).toBeUndefined();
  });

  it('does not touch unregistered objects', () => {
    expect(
      refusal({ objectMetadataId: person.id, kind: 'delete' }),
    ).toBeUndefined();
  });
});
