import { type ObjectsPermissions } from 'twenty-shared/types';

import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type EntityPermissionScopeDeclarationCacheValue } from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-declaration.type';
import {
  DECLARED,
  accessScope,
  anchorField,
  attachment,
  attachmentTargetField,
  buildScopeEnvironment,
  buildScopeRelationField,
  grant,
  person,
  plainObject,
  workRecord,
} from 'src/engine/twenty-orm/entity-permission-scope/utils/__tests__/entity-permission-scope.fixture';
import { getEntityPermissionScopeIndex } from 'src/engine/twenty-orm/entity-permission-scope/utils/get-entity-permission-scope-index.util';
import {
  type EntityPermissionScopeWriteKind,
  resolveEntityPermissionScopeWriteRefusal,
} from 'src/engine/twenty-orm/entity-permission-scope/utils/resolve-entity-permission-scope-write-refusal.util';

const buildIndex = (
  declaration: EntityPermissionScopeDeclarationCacheValue,
) => {
  const environment = buildScopeEnvironment(
    [anchorField, buildScopeRelationField(), attachmentTargetField],
    undefined,
    declaration,
  );

  return getEntityPermissionScopeIndex({
    flatObjectMetadataMaps: environment.flatObjectMetadataMaps,
    flatFieldMetadataMaps: environment.flatFieldMetadataMaps,
    declaration,
  });
};

const OPERATOR: ObjectsPermissions = {
  [accessScope.id]: grant({ read: true, update: true }),
};
const MEMBER: ObjectsPermissions = {
  [accessScope.id]: grant({ read: true }),
};

const refusal = ({
  flatObjectMetadata = workRecord,
  kind,
  writtenRecords = [],
  objectsPermissions = MEMBER,
  declaration = DECLARED,
}: {
  flatObjectMetadata?: FlatObjectMetadata;
  kind: EntityPermissionScopeWriteKind;
  writtenRecords?: Record<string, unknown>[];
  objectsPermissions?: ObjectsPermissions;
  declaration?: EntityPermissionScopeDeclarationCacheValue;
}) =>
  resolveEntityPermissionScopeWriteRefusal({
    index: buildIndex(declaration),
    flatObjectMetadata,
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
    expect(refusal({ flatObjectMetadata: accessScope, kind: 'insert' })).toBe(
      'only an explicitly granted operator may change the permission scope registry',
    );
    expect(
      refusal({
        flatObjectMetadata: accessScope,
        kind: 'insert',
        objectsPermissions: OPERATOR,
      }),
    ).toBeUndefined();
  });

  it('never destroys a registry row that records may depend on', () => {
    expect(
      refusal({
        flatObjectMetadata: accessScope,
        kind: 'delete',
        objectsPermissions: OPERATOR,
      }),
    ).toBe('delete is not available for the permission scope registry');
  });

  it('keeps the anchor of a registry row immutable', () => {
    expect(
      refusal({
        flatObjectMetadata: accessScope,
        kind: 'update',
        objectsPermissions: OPERATOR,
        writtenRecords: [{ anchorObjectUid: 'other-anchor-uid' }],
      }),
    ).toBe('the anchor of a permission scope cannot be changed');
  });

  it('refuses linking a secondary record to a scoped record', () => {
    expect(
      refusal({
        flatObjectMetadata: attachment,
        kind: 'insert',
        writtenRecords: [{ targetWorkRecordId: 'record-1' }],
      }),
    ).toBe('records cannot be linked to a permission-scoped record');
    expect(
      refusal({
        flatObjectMetadata: attachment,
        kind: 'insert',
        writtenRecords: [{ targetWorkRecordId: null }],
      }),
    ).toBeUndefined();
  });

  it('refuses every write on custom objects while the declaration is malformed', () => {
    const malformed: EntityPermissionScopeDeclarationCacheValue = {
      status: 'malformed',
      reason: 'test',
    };

    expect(
      refusal({
        flatObjectMetadata: plainObject,
        kind: 'insert',
        declaration: malformed,
      }),
    ).toBe('the permission scope configuration of this object is not valid');
    expect(
      refusal({
        flatObjectMetadata: person,
        kind: 'delete',
        declaration: malformed,
      }),
    ).toBeUndefined();
  });

  it('does not touch unregistered objects', () => {
    expect(
      refusal({ flatObjectMetadata: person, kind: 'delete' }),
    ).toBeUndefined();
  });
});
