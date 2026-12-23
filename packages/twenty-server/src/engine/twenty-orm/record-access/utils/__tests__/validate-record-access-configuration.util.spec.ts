import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { FieldMetadataType, RelationType } from 'twenty-shared/types';

import { type RecordAccessPathField } from 'src/engine/twenty-orm/record-access/utils/resolve-record-access-path-step.util';
import { validateRecordAccessConfiguration } from 'src/engine/twenty-orm/record-access/utils/validate-record-access-configuration.util';

const WORKSPACE_MEMBER = STANDARD_OBJECTS.workspaceMember.universalIdentifier;
const DEAL = '10000000-0000-4000-8000-000000000001';
const COMPANY = '10000000-0000-4000-8000-000000000002';
const DEAL_OWNER = '20000000-0000-4000-8000-000000000001';
const DEAL_COMPANY = '20000000-0000-4000-8000-000000000002';
const COMPANY_DEALS = '20000000-0000-4000-8000-000000000003';
const DEAL_NAME = '20000000-0000-4000-8000-000000000004';

const relationField = (
  universalIdentifier: string,
  objectMetadataUniversalIdentifier: string,
  relationTargetObjectMetadataUniversalIdentifier: string,
  relationType: RelationType,
): RecordAccessPathField => ({
  universalIdentifier,
  objectMetadataUniversalIdentifier,
  relationTargetObjectMetadataUniversalIdentifier,
  type: FieldMetadataType.RELATION,
  universalSettings: { relationType },
});

const FIELDS: Record<string, RecordAccessPathField> = {
  [DEAL_OWNER]: relationField(
    DEAL_OWNER,
    DEAL,
    WORKSPACE_MEMBER,
    RelationType.MANY_TO_ONE,
  ),
  [DEAL_COMPANY]: relationField(
    DEAL_COMPANY,
    DEAL,
    COMPANY,
    RelationType.MANY_TO_ONE,
  ),
  [COMPANY_DEALS]: relationField(
    COMPANY_DEALS,
    COMPANY,
    DEAL,
    RelationType.ONE_TO_MANY,
  ),
  [DEAL_NAME]: {
    universalIdentifier: DEAL_NAME,
    objectMetadataUniversalIdentifier: DEAL,
    type: FieldMetadataType.TEXT,
  },
};

const OBJECTS = new Set([DEAL, COMPANY, WORKSPACE_MEMBER]);

const validate = (
  objectMetadataUniversalIdentifier: string,
  recordAccessPolicy: unknown,
  sameRoleEntries: Parameters<
    typeof validateRecordAccessConfiguration
  >[0]['sameRoleEntries'] = [],
  inheritsObjectPermissionsFrom: string[] | null = null,
) =>
  validateRecordAccessConfiguration({
    entry: {
      objectMetadataUniversalIdentifier,
      recordAccessPolicy,
      inheritsObjectPermissionsFrom,
    },
    sameRoleEntries,
    fieldsByUniversalIdentifier: FIELDS,
    objectUniversalIdentifiers: OBJECTS,
  });

const memberPolicy = (fieldUniversalIdentifier: string) => ({
  version: 1,
  read: {
    match: 'any',
    rules: [{ kind: 'member', path: [{ fieldUniversalIdentifier }] }],
  },
});

const inheritPolicy = (fieldUniversalIdentifier: string) => ({
  version: 1,
  read: {
    match: 'any',
    rules: [{ kind: 'inherit', path: [{ fieldUniversalIdentifier }] }],
  },
});

describe('validateRecordAccessConfiguration', () => {
  it('accepts a member rule ending at a workspace member', () => {
    expect(validate(DEAL, memberPolicy(DEAL_OWNER))).toEqual([]);
  });

  it('rejects a member rule ending elsewhere', () => {
    expect(validate(DEAL, memberPolicy(DEAL_COMPANY))).toEqual([
      'Path of a member rule must end at a workspace member',
    ]);
  });

  it('rejects paths through non-relation, unknown or foreign fields', () => {
    expect(validate(DEAL, memberPolicy(DEAL_NAME))).toHaveLength(1);
    expect(
      validate(DEAL, memberPolicy('20000000-0000-4000-8000-0000000000ff')),
    ).toHaveLength(1);
    expect(validate(COMPANY, memberPolicy(DEAL_OWNER))).toHaveLength(1);
  });

  it('rejects malformed policies', () => {
    expect(validate(DEAL, { version: 1, read: 'nobody' })).toEqual([
      'Record access policy does not match the expected format',
    ]);
  });

  it('rejects record inheritance cycles within the role', () => {
    expect(
      validate(DEAL, inheritPolicy(DEAL_COMPANY), [
        {
          objectMetadataUniversalIdentifier: COMPANY,
          recordAccessPolicy: inheritPolicy(COMPANY_DEALS),
        },
      ]),
    ).toEqual(['Record inheritance forms a cycle']);
  });

  it('accepts acyclic record inheritance', () => {
    expect(
      validate(DEAL, inheritPolicy(DEAL_COMPANY), [
        {
          objectMetadataUniversalIdentifier: COMPANY,
          recordAccessPolicy: memberPolicy(DEAL_OWNER),
        },
        {
          objectMetadataUniversalIdentifier: DEAL,
          recordAccessPolicy: null,
        },
      ]),
    ).toEqual([]);
  });

  it('rejects object permission inheritance cycles and unknown sources', () => {
    expect(
      validate(
        DEAL,
        null,
        [
          {
            objectMetadataUniversalIdentifier: COMPANY,
            inheritsObjectPermissionsFrom: [DEAL],
          },
        ],
        [COMPANY],
      ),
    ).toEqual(['Object permission inheritance forms a cycle']);

    expect(validate(DEAL, null, [], [DEAL])).toContain(
      'Object permission inheritance forms a cycle',
    );
    expect(
      validate(DEAL, null, [], ['10000000-0000-4000-8000-0000000000ff']),
    ).toHaveLength(1);
  });

  it('rejects policies over the complexity budget', () => {
    const longPath = Array.from({ length: 5 }, () => ({
      fieldUniversalIdentifier: DEAL_COMPANY,
    }));

    expect(
      validate(DEAL, {
        version: 1,
        read: { match: 'any', rules: [{ kind: 'inherit', path: longPath }] },
      }),
    ).toEqual(['A path is longer than 4 steps']);
  });
});
