import { randomUUID } from 'node:crypto';

import {
  MetadataReadability,
  type RecordAccessPolicy,
  type RecordAccessRule,
} from 'twenty-shared/types';

import {
  attachment,
  branch,
  branchMembership,
  company,
  deal,
  FIELDS,
  plainCompany,
  workspaceMember,
} from 'src/engine/twenty-orm/record-access/utils/__tests__/record-access.fixture';
import { getRecordAccessRelationType } from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-relation-step.util';
import {
  type CommittedRecordAccessMetadata,
  getCommittedRecordAccessDependency,
} from 'src/engine/workspace-manager/workspace-migration/workspace-migration-builder/validators/utils/get-committed-record-access-dependency.util';

const objects = [
  attachment,
  branch,
  branchMembership,
  company,
  deal,
  plainCompany,
  workspaceMember,
];
const fieldIdentifierById = new Map(
  Object.values(FIELDS).map(({ id }) => [id, randomUUID()]),
);
const fields = Object.values(FIELDS).map((field) => ({
  ...field,
  universalIdentifier: fieldIdentifierById.get(field.id)!,
  objectMetadataUniversalIdentifier: objects.find(
    ({ id }) => id === field.objectMetadataId,
  )?.universalIdentifier,
  relationTargetObjectMetadataUniversalIdentifier: objects.find(
    ({ id }) => id === field.relationTargetObjectMetadataId,
  )?.universalIdentifier,
  relationTargetFieldMetadataUniversalIdentifier:
    field.relationTargetFieldMetadataId
      ? fieldIdentifierById.get(field.relationTargetFieldMetadataId)
      : undefined,
  relationType: getRecordAccessRelationType(field.settings),
}));

const makePolicy = (
  kind: 'member' | 'inherit',
  ...fieldIds: string[]
): RecordAccessPolicy => ({
  version: 1,
  read: 'all',
  update: {
    after: {
      match: 'any',
      rules: [
        {
          kind,
          path: fieldIds.map((fieldId) => ({
            fieldUniversalIdentifier: fieldIdentifierById.get(fieldId)!,
          })),
        } satisfies RecordAccessRule,
      ],
    },
  },
});

const permission = {
  universalIdentifier: 'permission',
  roleUniversalIdentifier: 'role',
  objectMetadataUniversalIdentifier: deal.universalIdentifier,
  recordAccessPolicyState: 'active',
  recordAccessPolicy: makePolicy('member', 'dealOwner'),
  isRecordAccessPolicyJsonNull: false,
  inheritsObjectPermissionsFrom: null,
};
const expectedPermission = {
  kind: 'permission',
  universalIdentifier: permission.universalIdentifier,
};
const openObjects = objects.map((object) => ({
  ...object,
  readability: MetadataReadability.OPEN,
}));
const committed: CommittedRecordAccessMetadata = {
  objects: openObjects,
  fields,
  permissions: [permission],
};
const emptyChanges = {
  objectUniversalIdentifiers: new Set<string>(),
  fieldUniversalIdentifiers: new Set<string>(),
  deletedObjectUniversalIdentifiers: new Set<string>(),
  deletedRoleUniversalIdentifiers: new Set<string>(),
  deletedPermissionUniversalIdentifiers: new Set<string>(),
};

const dropField = (fieldId: string) => ({
  ...emptyChanges,
  fieldUniversalIdentifiers: new Set([fieldIdentifierById.get(fieldId)!]),
});
const dropObject = (universalIdentifier: string) => ({
  ...emptyChanges,
  deletedObjectUniversalIdentifiers: new Set([universalIdentifier]),
});

describe('committed record-access metadata dependencies', () => {
  it('uses only the supplied committed snapshot even when identifiers are reused', () => {
    const changes = dropField('dealOwner');
    const cleared = {
      ...committed,
      permissions: [
        {
          ...permission,
          recordAccessPolicy: null,
          recordAccessPolicyState: 'cleared',
        },
      ],
    };

    expect(getCommittedRecordAccessDependency({ committed, changes })).toEqual(
      expectedPermission,
    );
    expect(
      getCommittedRecordAccessDependency({ committed: cleared, changes }),
    ).toBeUndefined();
    expect(getCommittedRecordAccessDependency({ committed, changes })).toEqual(
      expectedPermission,
    );
    expect(
      getCommittedRecordAccessDependency({
        committed,
        changes: dropField('dealBranch'),
      }),
    ).toBeUndefined();
  });

  it.each([
    {
      source: deal,
      policy: makePolicy(
        'member',
        'dealBranch',
        'branchMemberships',
        'membershipMember',
      ),
      removedField: 'membershipBranch',
    },
    {
      source: company,
      policy: makePolicy('inherit', 'companyDeals'),
      removedField: 'dealCompany',
    },
    {
      source: attachment,
      policy: makePolicy('inherit', 'attachmentTargetDeal'),
      removedField: 'attachmentTargetCompany',
    },
  ])(
    'protects reverse, junction and MORPH metadata: $removedField',
    ({ source, policy, removedField }) => {
      expect(
        getCommittedRecordAccessDependency({
          committed: {
            ...committed,
            permissions: [
              {
                ...permission,
                objectMetadataUniversalIdentifier: source.universalIdentifier,
                recordAccessPolicy: policy,
              },
            ],
          },
          changes: dropField(removedField),
        }),
      ).toEqual(expectedPermission);
    },
  );

  it('protects the member terminal object', () => {
    expect(
      getCommittedRecordAccessDependency({
        committed,
        changes: dropObject(workspaceMember.universalIdentifier),
      }),
    ).toEqual(expectedPermission);
  });

  it('distinguishes stored JSON null from an explicitly cleared policy', () => {
    const cleared = {
      ...permission,
      recordAccessPolicyState: 'cleared',
      recordAccessPolicy: null,
    };
    const changes = dropField('dealBranch');

    expect(
      getCommittedRecordAccessDependency({
        committed: { ...committed, permissions: [cleared] },
        changes,
      }),
    ).toBeUndefined();
    expect(
      getCommittedRecordAccessDependency({
        committed: {
          ...committed,
          permissions: [{ ...cleared, isRecordAccessPolicyJsonNull: true }],
        },
        changes,
      }),
    ).toEqual(expectedPermission);
  });

  it('blocks a role cascade only in the role that owns the active row', () => {
    expect(
      getCommittedRecordAccessDependency({
        committed,
        changes: {
          ...emptyChanges,
          deletedRoleUniversalIdentifiers: new Set(['role']),
        },
      }),
    ).toEqual(expectedPermission);
    expect(
      getCommittedRecordAccessDependency({
        committed,
        changes: {
          ...emptyChanges,
          deletedRoleUniversalIdentifiers: new Set(['unrelated']),
        },
      }),
    ).toBeUndefined();
  });

  it('blocks deletion of a permission row that is an inheritance source for the same role', () => {
    const inactive = {
      ...permission,
      recordAccessPolicyState: 'never_defined',
      recordAccessPolicy: null,
    };
    const source = {
      ...inactive,
      universalIdentifier: 'source',
      objectMetadataUniversalIdentifier: company.universalIdentifier,
    };
    const recipient = {
      ...inactive,
      inheritsObjectPermissionsFrom: [company.universalIdentifier],
    };
    const changes = {
      ...emptyChanges,
      deletedPermissionUniversalIdentifiers: new Set([
        source.universalIdentifier,
      ]),
    };

    expect(
      getCommittedRecordAccessDependency({
        committed: { ...committed, permissions: [source, recipient] },
        changes,
      }),
    ).toEqual(expectedPermission);
    expect(
      getCommittedRecordAccessDependency({
        committed: {
          ...committed,
          permissions: [
            source,
            { ...recipient, roleUniversalIdentifier: 'different-role' },
          ],
        },
        changes,
      }),
    ).toBeUndefined();
  });

  it('protects an implicit parent while allowing removal of the unreferenced leaf', () => {
    const implicitLeaf = {
      ...attachment,
      readabilityParentFieldUniversalIdentifiers: [
        fieldIdentifierById.get('attachmentTargetDeal')!,
      ],
    };
    const snapshot = {
      ...committed,
      objects: [
        implicitLeaf,
        ...openObjects.filter(({ id }) => id !== implicitLeaf.id),
      ],
      permissions: [],
    };

    expect(
      getCommittedRecordAccessDependency({
        committed: snapshot,
        changes: dropObject(company.universalIdentifier),
      }),
    ).toEqual({
      kind: 'implicit-readability',
      universalIdentifier: attachment.universalIdentifier,
    });
    expect(
      getCommittedRecordAccessDependency({
        committed: snapshot,
        changes: dropObject(attachment.universalIdentifier),
      }),
    ).toBeUndefined();
  });
});
