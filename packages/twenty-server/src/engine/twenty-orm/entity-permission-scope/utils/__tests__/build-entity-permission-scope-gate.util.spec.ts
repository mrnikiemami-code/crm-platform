import { type ObjectsPermissions } from 'twenty-shared/types';

import {
  accessScope,
  anchorField,
  attachment,
  attachmentTargetField,
  buildScopeEnvironment,
  buildScopeObject,
  buildScopeRelationField,
  esfahanAnchor,
  grant,
  person,
  tehranAnchor,
  workRecord,
} from 'src/engine/twenty-orm/entity-permission-scope/utils/__tests__/entity-permission-scope.fixture';
import { buildEntityPermissionScopeGate } from 'src/engine/twenty-orm/entity-permission-scope/utils/build-entity-permission-scope-gate.util';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import { type OperationType } from 'src/engine/twenty-orm/repository/permissions.utils';
import { type RowAccessPolicy } from 'src/engine/twenty-orm/types/row-access-policy.type';

const TEHRAN_ONLY: ObjectsPermissions = {
  [workRecord.id]: grant({ read: true, update: true }),
  [accessScope.id]: grant({ read: true }),
  [tehranAnchor.id]: grant({ read: true, update: true }),
};

const buildGate = ({
  fields = [anchorField, buildScopeRelationField()],
  objects,
  objectsPermissions = TEHRAN_ONLY,
  target = workRecord,
  operationType = 'select',
}: {
  fields?: OrmFlatFieldMetadata[];
  objects?: FlatObjectMetadata[];
  objectsPermissions?: ObjectsPermissions | null;
  target?: FlatObjectMetadata;
  operationType?: OperationType;
}): RowAccessPolicy =>
  buildEntityPermissionScopeGate({
    context: {
      subject: {
        objectsPermissions: objectsPermissions ?? undefined,
        principalIds: undefined,
        isOwningApplication: () => false,
        resolveRowLevelPermissionRecordFilter: () => null,
      },
      environment: buildScopeEnvironment(fields, objects),
    },
    target: {
      tableAlias: target.nameSingular,
      flatObjectMetadata: target,
      operationType,
      depth: 0,
    },
  });

const anchorsOf = (policy: RowAccessPolicy): unknown[] => {
  if (policy.kind !== 'gated') {
    throw new Error(`expected a gated policy, got ${policy.kind}`);
  }

  return Object.values(policy.condition.parameters);
};

describe('buildEntityPermissionScopeGate', () => {
  it('leaves an unregistered object open', () => {
    expect(buildGate({ target: person })).toEqual({ kind: 'open' });
    expect(buildGate({ fields: [anchorField] })).toEqual({ kind: 'open' });
  });

  it('gates a bound object on a registry EXISTS with the explicitly granted anchors', () => {
    const policy = buildGate({});

    expect(policy.kind).toBe('gated');
    expect(policy.kind === 'gated' && policy.condition.sql).toMatch(
      /^\("workRecord"\."scopeId" IS NOT NULL AND EXISTS \(SELECT 1 FROM "ws"\."accessScope" AS "workRecord_epiScope" WHERE "workRecord_epiScope"\."id" = "workRecord"\."scopeId" AND "workRecord_epiScope"\."deletedAt" IS NULL AND "workRecord_epiScope"\."anchorObjectUid" = ANY\(:entityPermissionScopeAnchors_[0-9a-f]{10}\)\)\)$/,
    );
    expect(anchorsOf(policy)).toEqual([[tehranAnchor.universalIdentifier]]);
  });

  it('does not admit an anchor reached only through a broad default', () => {
    const policy = buildGate({
      objectsPermissions: {
        ...TEHRAN_ONLY,
        [esfahanAnchor.id]: grant({
          read: true,
          update: true,
          explicitRead: false,
          explicitUpdate: false,
        }),
      },
    });

    expect(anchorsOf(policy)).toEqual([[tehranAnchor.universalIdentifier]]);
  });

  it('requires explicit read and update on the anchor for writes', () => {
    const readOnlyAnchor = {
      ...TEHRAN_ONLY,
      [tehranAnchor.id]: grant({ read: true }),
    };

    expect(
      anchorsOf(buildGate({ objectsPermissions: readOnlyAnchor })),
    ).toEqual([[tehranAnchor.universalIdentifier]]);
    expect(
      anchorsOf(
        buildGate({
          objectsPermissions: readOnlyAnchor,
          operationType: 'update',
        }),
      ),
    ).toEqual([[]]);
  });

  it('admits no anchor when the subject carries no permissions', () => {
    expect(anchorsOf(buildGate({ objectsPermissions: null }))).toEqual([[]]);
  });

  it('never admits a standard, system or inactive object as an anchor', () => {
    const inactiveAnchor = buildScopeObject('inactiveAnchor', {
      isActive: false,
    });
    const policy = buildGate({
      objects: [workRecord, accessScope, tehranAnchor, person, inactiveAnchor],
      objectsPermissions: {
        ...TEHRAN_ONLY,
        [person.id]: grant({ read: true, update: true }),
        [inactiveAnchor.id]: grant({ read: true, update: true }),
      },
    });

    expect(anchorsOf(policy)).toEqual([[tehranAnchor.universalIdentifier]]);
  });

  it('scopes registry reads to the admitted anchors', () => {
    const policy = buildGate({ target: accessScope });

    expect(policy.kind === 'gated' && policy.condition.sql).toMatch(
      /^\("accessScope"\."anchorObjectUid" = ANY\(:entityPermissionScopeAnchors_[0-9a-f]{10}\)\)$/,
    );
    expect(anchorsOf(policy)).toEqual([[tehranAnchor.universalIdentifier]]);
  });

  it('hides secondary records attached to a scoped record the subject cannot reach', () => {
    const policy = buildGate({
      fields: [anchorField, buildScopeRelationField(), attachmentTargetField],
      target: attachment,
    });

    expect(policy.kind === 'gated' && policy.condition.sql).toContain(
      '"attachment"."targetWorkRecordId" IS NULL OR EXISTS (SELECT 1 FROM "ws"."workRecord" AS "attachment_targetWorkRecordId_epiRef" WHERE "attachment_targetWorkRecordId_epiRef"."id" = "attachment"."targetWorkRecordId" AND ("attachment_targetWorkRecordId_epiRef"."scopeId" IS NOT NULL AND EXISTS',
    );
  });

  it.each([
    [
      'a marker copied from another object',
      buildScopeRelationField(
        {},
        { businessObjectUniversalIdentifier: 'other-object-uid' },
      ),
    ],
    [
      'a marker copied from another field',
      buildScopeRelationField(
        {},
        { scopeFieldUniversalIdentifier: 'other-field-uid' },
      ),
    ],
    [
      'an anchor field that does not exist',
      buildScopeRelationField(
        {},
        { registryAnchorFieldUniversalIdentifier: 'deleted-field-uid' },
      ),
    ],
    ['a deactivated scope field', buildScopeRelationField({ isActive: false })],
    [
      'a scope relation that is not many-to-one',
      buildScopeRelationField({
        settings: {
          relationType: 'ONE_TO_MANY',
          entityPermissionScope: {
            businessObjectUniversalIdentifier: workRecord.universalIdentifier,
            scopeFieldUniversalIdentifier: 'scope-uid',
            registryAnchorFieldUniversalIdentifier:
              anchorField.universalIdentifier,
          },
        } as never,
      }),
    ],
    [
      'a malformed marker',
      buildScopeRelationField({
        settings: {
          relationType: 'MANY_TO_ONE',
          joinColumnName: 'scopeId',
          entityPermissionScope: 'yes',
        } as never,
      }),
    ],
  ])('denies a bound object with %s', (_case, scopeField) => {
    expect(buildGate({ fields: [anchorField, scopeField] })).toEqual({
      kind: 'denied',
    });
  });

  it('denies an object bound by two scope fields', () => {
    const secondScopeField = buildScopeRelationField(
      { id: 'scope2', universalIdentifier: 'scope2-uid' },
      { scopeFieldUniversalIdentifier: 'scope2-uid' },
    );

    expect(
      buildGate({
        fields: [anchorField, buildScopeRelationField(), secondScopeField],
      }),
    ).toEqual({ kind: 'denied' });
  });

  it('denies a system business object instead of exempting it', () => {
    const systemWorkRecord = { ...workRecord, isSystem: true };

    expect(
      buildGate({
        objects: [systemWorkRecord, accessScope, tehranAnchor],
        target: systemWorkRecord,
      }),
    ).toEqual({ kind: 'denied' });
  });
});
