import {
  type ObjectsPermissions,
  FieldMetadataType,
} from 'twenty-shared/types';

import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import { type EntityPermissionScopeDeclarationCacheValue } from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-declaration.type';
import {
  ALL_SCOPE_OBJECTS,
  DECLARED,
  accessScope,
  anchorField,
  attachment,
  attachmentTargetField,
  buildDeclaration,
  buildScopeEnvironment,
  buildScopeField,
  buildScopeObject,
  buildScopeRelationField,
  esfahanAnchor,
  grant,
  person,
  plainObject,
  tehranAnchor,
  workRecord,
} from 'src/engine/twenty-orm/entity-permission-scope/utils/__tests__/entity-permission-scope.fixture';
import { buildEntityPermissionScopeGate } from 'src/engine/twenty-orm/entity-permission-scope/utils/build-entity-permission-scope-gate.util';
import { type OperationType } from 'src/engine/twenty-orm/repository/permissions.utils';
import {
  type RowAccessPolicy,
  type RowAccessPolicyContext,
} from 'src/engine/twenty-orm/types/row-access-policy.type';
import { buildRowAccessPolicy } from 'src/engine/twenty-orm/utils/build-row-access-policy.util';

const TEHRAN_ONLY: ObjectsPermissions = {
  [workRecord.id]: grant({ read: true, update: true }),
  [accessScope.id]: grant({ read: true }),
  [tehranAnchor.id]: grant({ read: true, update: true }),
  [attachment.id]: grant({ read: true, update: true }),
};

const DEFAULT_FIELDS = [anchorField, buildScopeRelationField()];

const buildGate = ({
  fields = DEFAULT_FIELDS,
  objects = ALL_SCOPE_OBJECTS,
  declaration = DECLARED,
  objectsPermissions = TEHRAN_ONLY,
  target = workRecord,
  operationType = 'select',
}: {
  fields?: OrmFlatFieldMetadata[];
  objects?: FlatObjectMetadata[];
  declaration?: EntityPermissionScopeDeclarationCacheValue;
  objectsPermissions?: ObjectsPermissions | null;
  target?: FlatObjectMetadata;
  operationType?: OperationType;
}): RowAccessPolicy => {
  const context: RowAccessPolicyContext = {
    subject: {
      objectsPermissions: objectsPermissions ?? undefined,
      principalIds: undefined,
      isOwningApplication: () => false,
      resolveRowLevelPermissionRecordFilter: () => null,
    },
    environment: buildScopeEnvironment(fields, objects, declaration),
  };

  return buildEntityPermissionScopeGate({
    context,
    target: {
      tableAlias: target.nameSingular,
      flatObjectMetadata: target,
      operationType,
      depth: 0,
    },
    buildReferencedPolicy: (referencedTarget) =>
      buildRowAccessPolicy({ ...context, ...referencedTarget }),
  });
};

const anchorsOf = (policy: RowAccessPolicy): unknown[] => {
  if (policy.kind !== 'gated') {
    throw new Error(`expected a gated policy, got ${policy.kind}`);
  }

  return Object.values(policy.condition.parameters);
};

const sqlOf = (policy: RowAccessPolicy): string => {
  if (policy.kind !== 'gated') {
    throw new Error(`expected a gated policy, got ${policy.kind}`);
  }

  return policy.condition.sql;
};

describe('buildEntityPermissionScopeGate', () => {
  it('leaves unregistered objects and workspaces without a declaration open', () => {
    expect(buildGate({ target: person })).toEqual({ kind: 'open' });
    expect(buildGate({ declaration: { status: 'absent' } })).toEqual({
      kind: 'open',
    });
  });

  it('gates a declared binding without any field marker', () => {
    expect(sqlOf(buildGate({}))).toMatch(
      /^\("workRecord"\."scopeId" IS NOT NULL AND EXISTS \(SELECT 1 FROM "ws"\."accessScope" AS "workRecord_epiScope" WHERE "workRecord_epiScope"\."id" = "workRecord"\."scopeId" AND "workRecord_epiScope"\."deletedAt" IS NULL AND "workRecord_epiScope"\."anchorObjectUid" = ANY\(:entityPermissionScopeAnchors_[0-9a-f]{10}\)\)\)$/,
    );
    expect(anchorsOf(buildGate({}))).toEqual([
      [tehranAnchor.universalIdentifier],
    ]);
  });

  describe('fails closed once declared (A1)', () => {
    it.each<[string, OrmFlatFieldMetadata[]]>([
      ['a deleted scope field', [anchorField]],
      [
        'a deactivated scope field',
        [anchorField, buildScopeRelationField({ isActive: false })],
      ],
      [
        'a scope field pointing at another object',
        [
          anchorField,
          buildScopeRelationField({
            relationTargetObjectMetadataId: plainObject.id,
          }),
        ],
      ],
      [
        'a scope relation that is not many-to-one',
        [
          anchorField,
          buildScopeRelationField({
            settings: { relationType: 'ONE_TO_MANY' } as never,
          }),
        ],
      ],
      ['a deleted anchor field', [buildScopeRelationField()]],
      [
        'an anchor field that lost its unique key',
        [{ ...anchorField, isUnique: false }, buildScopeRelationField()],
      ],
      [
        'a files field on the business object',
        [
          ...DEFAULT_FIELDS,
          buildScopeField('documents', {
            objectMetadataId: workRecord.id,
            type: FieldMetadataType.FILES,
          }),
        ],
      ],
    ])('denies the business object with %s', (_case, fields) => {
      expect(buildGate({ fields })).toEqual({ kind: 'denied' });
    });

    it('denies the registry when its anchor field is gone', () => {
      expect(
        buildGate({ fields: [buildScopeRelationField()], target: accessScope }),
      ).toEqual({ kind: 'denied' });
    });

    it('denies a retired binding and a retired registry', () => {
      const retired = buildDeclaration({
        registries: [
          {
            registryObjectUniversalIdentifier: accessScope.universalIdentifier,
            anchorFieldUniversalIdentifier: anchorField.universalIdentifier,
            state: 'retired',
          },
        ],
      });

      expect(buildGate({ declaration: retired })).toEqual({ kind: 'denied' });
      expect(buildGate({ declaration: retired, target: accessScope })).toEqual({
        kind: 'denied',
      });
    });

    it('denies an object declared by two bindings', () => {
      const declaration = buildDeclaration();

      if (declaration.status === 'declared') {
        declaration.declaration.bindings.push({
          ...declaration.declaration.bindings[0],
        });
      }

      expect(buildGate({ declaration })).toEqual({ kind: 'denied' });
    });

    it('denies every custom object while the declaration is malformed', () => {
      const malformed: EntityPermissionScopeDeclarationCacheValue = {
        status: 'malformed',
        reason: 'declaration value is not valid',
      };

      expect(buildGate({ declaration: malformed })).toEqual({
        kind: 'denied',
      });
      expect(
        buildGate({ declaration: malformed, target: plainObject }),
      ).toEqual({ kind: 'denied' });
      expect(buildGate({ declaration: malformed, target: person })).toEqual({
        kind: 'open',
      });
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

  describe('admits only designated anchors (A2)', () => {
    it('ignores an ordinary custom object granted explicitly', () => {
      expect(
        anchorsOf(
          buildGate({
            objectsPermissions: {
              ...TEHRAN_ONLY,
              [plainObject.id]: grant({ read: true, update: true }),
            },
          }),
        ),
      ).toEqual([[tehranAnchor.universalIdentifier]]);
    });

    it('ignores retired anchors and anchors designated twice', () => {
      const tehranDesignation = {
        anchorObjectUniversalIdentifier: tehranAnchor.universalIdentifier,
        registryObjectUniversalIdentifier: accessScope.universalIdentifier,
      };

      expect(
        anchorsOf(
          buildGate({
            declaration: buildDeclaration({
              anchors: [{ ...tehranDesignation, state: 'retired' }],
            }),
          }),
        ),
      ).toEqual([[]]);
      expect(
        anchorsOf(
          buildGate({
            declaration: buildDeclaration({
              anchors: [
                { ...tehranDesignation, state: 'active' },
                { ...tehranDesignation, state: 'active' },
              ],
            }),
          }),
        ),
      ).toEqual([[]]);
    });

    it('does not admit an anchor reached only through a broad default', () => {
      expect(
        anchorsOf(
          buildGate({
            objectsPermissions: {
              ...TEHRAN_ONLY,
              [esfahanAnchor.id]: grant({
                read: true,
                update: true,
                explicitRead: false,
                explicitUpdate: false,
              }),
            },
          }),
        ),
      ).toEqual([[tehranAnchor.universalIdentifier]]);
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

    it('never admits an inactive designated anchor', () => {
      const inactiveTehran = { ...tehranAnchor, isActive: false };

      expect(
        anchorsOf(
          buildGate({
            objects: [workRecord, accessScope, inactiveTehran, person],
          }),
        ),
      ).toEqual([[]]);
    });

    it('scopes registry reads to the admitted anchors', () => {
      const policy = buildGate({ target: accessScope });

      expect(sqlOf(policy)).toMatch(
        /^\("accessScope"\."anchorObjectUid" = ANY\(:entityPermissionScopeAnchors_[0-9a-f]{10}\)\)$/,
      );
      expect(anchorsOf(policy)).toEqual([[tehranAnchor.universalIdentifier]]);
    });
  });

  describe('guards references to scoped records (A3)', () => {
    const fields = [...DEFAULT_FIELDS, attachmentTargetField];

    it('reads a reference only through a live target that passes its own policy', () => {
      const sql = sqlOf(buildGate({ fields, target: attachment }));

      expect(sql).toContain(
        '"attachment"."targetWorkRecordId" IS NULL OR EXISTS (SELECT 1 FROM "ws"."workRecord" AS "attachment_targetWorkRecordId_epiRef" WHERE "attachment_targetWorkRecordId_epiRef"."id" = "attachment"."targetWorkRecordId" AND "attachment_targetWorkRecordId_epiRef"."deletedAt" IS NULL AND ((("attachment_targetWorkRecordId_epiRef"."scopeId" IS NOT NULL AND EXISTS',
      );
    });

    it('admits only empty references when the target object is not readable', () => {
      const { [workRecord.id]: _workRecordGrant, ...withoutWorkRecord } =
        TEHRAN_ONLY;

      expect(
        sqlOf(
          buildGate({
            fields,
            target: attachment,
            objectsPermissions: withoutWorkRecord,
          }),
        ),
      ).toBe('("attachment"."targetWorkRecordId" IS NULL)');
    });

    it.each<OperationType>(['update', 'delete', 'soft-delete', 'restore'])(
      'lets %s reach only rows whose scoped references are empty',
      (operationType) => {
        expect(
          sqlOf(buildGate({ fields, target: attachment, operationType })),
        ).toBe('("attachment"."targetWorkRecordId" IS NULL)');
      },
    );

    it('admits only empty references to an object denied by its declaration', () => {
      expect(
        sqlOf(
          buildGate({
            fields: [anchorField, attachmentTargetField],
            target: attachment,
          }),
        ),
      ).toBe('("attachment"."targetWorkRecordId" IS NULL)');
    });

    it('treats references to every custom object as scoped while malformed', () => {
      const plainReference = buildScopeField('targetPlain', {
        objectMetadataId: attachment.id,
        type: FieldMetadataType.MORPH_RELATION,
        relationTargetObjectMetadataId: plainObject.id,
        settings: {
          relationType: 'MANY_TO_ONE',
          joinColumnName: 'targetPlainId',
        } as never,
      });

      expect(
        sqlOf(
          buildGate({
            fields: [plainReference],
            target: attachment,
            declaration: { status: 'malformed', reason: 'test' },
            objectsPermissions: {
              ...TEHRAN_ONLY,
              [plainObject.id]: grant({ read: true }),
            },
          }),
        ),
      ).toBe('("attachment"."targetPlainId" IS NULL)');
    });
  });

  it('guards an undeclared relation to the registry as a reference, not a binding', () => {
    const undeclared = buildScopeObject('undeclared');
    const undeclaredScope = buildScopeRelationField({
      id: 'undeclaredScope',
      universalIdentifier: 'undeclaredScope-uid',
      objectMetadataId: undeclared.id,
    });

    expect(
      buildGate({
        fields: [...DEFAULT_FIELDS, undeclaredScope],
        objects: [...ALL_SCOPE_OBJECTS, undeclared],
        target: undeclared,
      }).kind,
    ).toBe('gated');
  });
});
