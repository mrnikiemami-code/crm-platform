import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import {
  FieldMetadataType,
  MetadataReadability,
  type ObjectPermissions,
  type RecordAccessPolicy,
  type RecordAccessRule,
} from 'twenty-shared/types';

import { type OrmFlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/orm-flat-field-metadata.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import {
  type RowAccessPolicyEnvironment,
  type RowAccessPolicySubject,
} from 'src/engine/twenty-orm/types/row-access-policy.type';

export const ME = '00000000-0000-4000-8000-0000000000aa';

const buildObject = (
  id: string,
  overrides: Partial<FlatObjectMetadata> = {},
): FlatObjectMetadata =>
  ({
    id,
    universalIdentifier: `${id}-uid`,
    nameSingular: id,
    isActive: true,
    isSystem: false,
    applicationId: 'application-id',
    readability: MetadataReadability.OPEN,
    readabilityParentFieldUniversalIdentifiers: null,
    fieldIds: [],
    ...overrides,
  }) as FlatObjectMetadata;

const buildField = (
  id: string,
  overrides: Partial<OrmFlatFieldMetadata> & Record<string, unknown>,
): OrmFlatFieldMetadata =>
  ({
    id,
    universalIdentifier: `${id}-uid`,
    name: id,
    isActive: true,
    settings: null,
    relationTargetObjectMetadataId: null,
    relationTargetFieldMetadataId: null,
    morphId: null,
    ...overrides,
  }) as OrmFlatFieldMetadata;

const manyToOne = (
  id: string,
  name: string,
  objectMetadataId: string,
  relationTargetObjectMetadataId: string,
  overrides: Record<string, unknown> = {},
) =>
  buildField(id, {
    name,
    objectMetadataId,
    type: FieldMetadataType.RELATION,
    relationTargetObjectMetadataId,
    settings: { relationType: 'MANY_TO_ONE', joinColumnName: `${name}Id` },
    ...overrides,
  } as never);

const oneToMany = (
  id: string,
  name: string,
  objectMetadataId: string,
  relationTargetObjectMetadataId: string,
  relationTargetFieldMetadataId: string,
) =>
  buildField(id, {
    name,
    objectMetadataId,
    type: FieldMetadataType.RELATION,
    relationTargetObjectMetadataId,
    relationTargetFieldMetadataId,
    settings: { relationType: 'ONE_TO_MANY' },
  } as never);

const creator = (id: string, objectMetadataId: string) =>
  buildField(id, {
    name: 'createdBy',
    objectMetadataId,
    type: FieldMetadataType.ACTOR,
  });

export const workspaceMember = buildObject('workspaceMember', {
  universalIdentifier: STANDARD_OBJECTS.workspaceMember.universalIdentifier,
  isSystem: true,
});
export const deal = buildObject('deal');
export const company = buildObject('company');
export const branch = buildObject('branch');
export const branchMembership = buildObject('branchMembership');
export const attachment = buildObject('attachment', {
  readability: MetadataReadability.INHERITED,
  readabilityParentFieldUniversalIdentifiers: ['attachmentTargetDeal-uid'],
});

export const FIELDS = {
  dealOwner: manyToOne('dealOwner', 'owner', deal.id, workspaceMember.id),
  dealCompany: manyToOne('dealCompany', 'company', deal.id, company.id),
  dealBranch: manyToOne('dealBranch', 'branch', deal.id, branch.id),
  dealCreatedBy: creator('dealCreatedBy', deal.id),
  companyAccountOwner: manyToOne(
    'companyAccountOwner',
    'accountOwner',
    company.id,
    workspaceMember.id,
  ),
  companyDeals: oneToMany(
    'companyDeals',
    'deals',
    company.id,
    deal.id,
    'dealCompany',
  ),
  branchMemberships: oneToMany(
    'branchMemberships',
    'memberships',
    branch.id,
    branchMembership.id,
    'membershipBranch',
  ),
  membershipBranch: manyToOne(
    'membershipBranch',
    'branch',
    branchMembership.id,
    branch.id,
  ),
  membershipMember: manyToOne(
    'membershipMember',
    'workspaceMember',
    branchMembership.id,
    workspaceMember.id,
  ),
  attachmentTargetDeal: manyToOne(
    'attachmentTargetDeal',
    'targetDeal',
    attachment.id,
    deal.id,
    { type: FieldMetadataType.MORPH_RELATION, morphId: 'attachment-target' },
  ),
  attachmentTargetCompany: manyToOne(
    'attachmentTargetCompany',
    'targetCompany',
    attachment.id,
    company.id,
    { type: FieldMetadataType.MORPH_RELATION, morphId: 'attachment-target' },
  ),
  attachmentCreatedBy: creator('attachmentCreatedBy', attachment.id),
};

const toMaps = <TEntity extends { id: string; universalIdentifier: string }>(
  entities: TEntity[],
) => ({
  byUniversalIdentifier: Object.fromEntries(
    entities.map((entity) => [entity.universalIdentifier, entity]),
  ),
  universalIdentifierById: Object.fromEntries(
    entities.map((entity) => [entity.id, entity.universalIdentifier]),
  ),
  universalIdentifiersByApplicationId: {},
});

export const ENVIRONMENT: RowAccessPolicyEnvironment = {
  isRecordSharingEnabled: false,
  entityPermissionScopeDeclaration: { status: 'absent' },
  flatFieldMetadataMaps: toMaps(Object.values(FIELDS)) as never,
  flatObjectMetadataMaps: toMaps([
    workspaceMember,
    deal,
    company,
    branch,
    branchMembership,
    attachment,
  ]) as never,
  recordShareTableExpression: '"workspace"."recordShare"',
  resolveTableExpression: (objectMetadataId) =>
    `"workspace"."${objectMetadataId}"`,
};

export const path = (...fieldIds: string[]) =>
  fieldIds.map((fieldId) => ({ fieldUniversalIdentifier: `${fieldId}-uid` }));

export const OWNER_RULE: RecordAccessRule = {
  kind: 'member',
  path: path('dealOwner'),
};
export const BRANCH_RULE: RecordAccessRule = {
  kind: 'member',
  path: path('dealBranch', 'branchMemberships', 'membershipMember'),
};
export const COMPANY_RULE: RecordAccessRule = {
  kind: 'inherit',
  path: path('dealCompany'),
};

export const readPolicy = (
  match: 'any' | 'all',
  rules: RecordAccessRule[],
): RecordAccessPolicy => ({ version: 1, read: { match, rules } });

const READ_ALL: ObjectPermissions = {
  canReadObjectRecords: true,
  canUpdateObjectRecords: true,
  canSoftDeleteObjectRecords: true,
  canDestroyObjectRecords: true,
  restrictedFields: {},
  rowLevelPermissionPredicates: [],
  rowLevelPermissionPredicateGroups: [],
};

export const buildSubject = (
  policies: Partial<Record<string, (RecordAccessPolicy | null)[]>>,
  overrides: Partial<Record<string, Partial<ObjectPermissions>>> = {},
  workspaceMemberId: string | null = ME,
): RowAccessPolicySubject => ({
  objectsPermissions: Object.fromEntries(
    [workspaceMember, deal, company, branch, branchMembership, attachment].map(
      (flatObjectMetadata) => [
        flatObjectMetadata.id,
        {
          ...READ_ALL,
          recordAccessPolicies: policies[flatObjectMetadata.id],
          ...overrides[flatObjectMetadata.id],
        },
      ],
    ),
  ),
  principalIds: undefined,
  workspaceMemberId: workspaceMemberId ?? undefined,
  isOwningApplication: () => false,
  resolveRowLevelPermissionRecordFilter: () => null,
});
