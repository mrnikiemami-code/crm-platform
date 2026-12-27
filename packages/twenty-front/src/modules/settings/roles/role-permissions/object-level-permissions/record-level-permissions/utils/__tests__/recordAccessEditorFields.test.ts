import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { getCompatibleWorkspaceMemberFields } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/getCompatibleWorkspaceMemberFields';
import {
  getComparableWorkspaceMemberRelationTargetIds,
  isPredicateFieldMetadataItem,
} from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/isPredicateFieldMetadataItem';
import { CoreObjectNameSingular, FieldMetadataType } from 'twenty-shared/types';
import { RelationType } from '~/generated-metadata/graphql';

const buildField = (
  name: string,
  type: FieldMetadataType,
): FieldMetadataItem => ({
  id: `field-${name}`,
  name,
  label: name,
  type,
  universalIdentifier: `field-${name}`,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
});

const buildRelationField = (
  name: string,
  targetObjectName: string,
  relationType = RelationType.MANY_TO_ONE,
): FieldMetadataItem => ({
  ...buildField(name, FieldMetadataType.RELATION),
  relation: {
    type: relationType,
    sourceFieldMetadata: { id: `field-${name}`, name },
    targetFieldMetadata: { id: `field-${targetObjectName}-id`, name: 'id' },
    sourceObjectMetadata: {
      id: 'object-source',
      nameSingular: 'source',
      namePlural: 'sources',
    },
    targetObjectMetadata: {
      id: `object-${targetObjectName}`,
      nameSingular: targetObjectName,
      namePlural: `${targetObjectName}s`,
    },
  },
});

const memberIdField = buildField('id', FieldMetadataType.UUID);
const memberJobTitleField = buildField('jobTitle', FieldMetadataType.TEXT);
const memberNameField = buildField('name', FieldMetadataType.FULL_NAME);
const memberQuotaField = buildField('quota', FieldMetadataType.NUMERIC);
const memberRegionField = buildRelationField('region', 'region');
const memberRegionsField = buildRelationField(
  'regions',
  'region',
  RelationType.ONE_TO_MANY,
);
const memberTeamsField = buildRelationField(
  'teams',
  'team',
  RelationType.ONE_TO_MANY,
);
const regionField = buildRelationField('assignedRegion', 'region');
const ownerField = buildRelationField(
  'owner',
  CoreObjectNameSingular.WorkspaceMember,
);
const unresolvedRelationField = buildField(
  'pendingRelation',
  FieldMetadataType.RELATION,
);

const memberTimestampFields = ['createdAt', 'updatedAt', 'deletedAt'].map(
  (name) => buildField(name, FieldMetadataType.DATE_TIME),
);

const workspaceMemberFieldMetadataItems = [
  memberIdField,
  ...memberTimestampFields,
  memberNameField,
  memberJobTitleField,
  memberQuotaField,
  memberRegionField,
  memberRegionsField,
  memberTeamsField,
];

describe('isPredicateFieldMetadataItem', () => {
  it('keeps supported fields and direct WorkspaceMember relations without a member relation match', () => {
    const fieldMetadataItems = [
      memberQuotaField,
      ownerField,
      buildField('rawData', FieldMetadataType.RAW_JSON),
      unresolvedRelationField,
    ];

    expect(
      fieldMetadataItems.filter((fieldMetadataItem) =>
        isPredicateFieldMetadataItem({
          fieldMetadataItem,
          comparableWorkspaceMemberRelationTargetIds: new Set(),
        }),
      ),
    ).toEqual([memberQuotaField, ownerField]);
  });

  it('offers relations that share a target with an owning WorkspaceMember relation', () => {
    const fallbackRegionField = buildRelationField('fallbackRegion', 'region');
    const fieldMetadataItems = [
      regionField,
      fallbackRegionField,
      buildRelationField('assignedTeam', 'team'),
      buildRelationField('assignedCompany', 'company'),
      buildRelationField('reverseRegion', 'region', RelationType.ONE_TO_MANY),
      buildRelationField(
        'reverseOwner',
        CoreObjectNameSingular.WorkspaceMember,
        RelationType.ONE_TO_MANY,
      ),
    ];
    const comparableWorkspaceMemberRelationTargetIds =
      getComparableWorkspaceMemberRelationTargetIds(
        workspaceMemberFieldMetadataItems,
      );

    expect(
      fieldMetadataItems.filter((fieldMetadataItem) =>
        isPredicateFieldMetadataItem({
          fieldMetadataItem,
          comparableWorkspaceMemberRelationTargetIds,
        }),
      ),
    ).toEqual([regionField, fallbackRegionField]);
  });
});

describe('getCompatibleWorkspaceMemberFields', () => {
  it('offers exact and composite sub-field type matches in metadata order', () => {
    expect(
      getCompatibleWorkspaceMemberFields({
        workspaceMemberFieldMetadataItems,
        selectedFieldMetadataItem: buildField(
          'customerName',
          FieldMetadataType.FULL_NAME,
        ),
        targetFieldType: FieldMetadataType.TEXT,
      }),
    ).toEqual([memberNameField, memberJobTitleField]);
  });

  it('excludes ID and timestamp fields when the target type is not selected', () => {
    expect(
      getCompatibleWorkspaceMemberFields({
        workspaceMemberFieldMetadataItems,
        selectedFieldMetadataItem: undefined,
        targetFieldType: null,
      }),
    ).toEqual([
      memberNameField,
      memberJobTitleField,
      memberQuotaField,
      memberRegionField,
      memberRegionsField,
      memberTeamsField,
    ]);
  });

  it('offers no matches for unsupported target types or missing WorkspaceMember metadata', () => {
    const rawField = buildField('rawData', FieldMetadataType.RAW_JSON);

    expect(
      getCompatibleWorkspaceMemberFields({
        workspaceMemberFieldMetadataItems: [rawField],
        selectedFieldMetadataItem: rawField,
        targetFieldType: FieldMetadataType.RAW_JSON,
      }),
    ).toEqual([]);
    expect(
      getCompatibleWorkspaceMemberFields({
        workspaceMemberFieldMetadataItems: undefined,
        selectedFieldMetadataItem: rawField,
        targetFieldType: FieldMetadataType.RAW_JSON,
      }),
    ).toEqual([]);
  });

  it('only offers owning relations to the same target and does not treat an unresolved relation as unrestricted', () => {
    expect(
      getCompatibleWorkspaceMemberFields({
        workspaceMemberFieldMetadataItems,
        selectedFieldMetadataItem: regionField,
        targetFieldType: FieldMetadataType.RELATION,
      }),
    ).toEqual([memberRegionField]);
    expect(
      getCompatibleWorkspaceMemberFields({
        workspaceMemberFieldMetadataItems,
        selectedFieldMetadataItem: unresolvedRelationField,
        targetFieldType: FieldMetadataType.RELATION,
      }),
    ).toEqual([]);
    expect(
      getCompatibleWorkspaceMemberFields({
        workspaceMemberFieldMetadataItems,
        selectedFieldMetadataItem: memberRegionsField,
        targetFieldType: FieldMetadataType.RELATION,
      }),
    ).toEqual([]);
  });
});
