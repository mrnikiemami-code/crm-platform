import { renderHook } from '@testing-library/react';
import {
  FieldMetadataType,
  RecordFilterGroupLogicalOperator,
} from 'twenty-shared/types';

import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { useRecordLevelPermissionFilterInitialization } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/hooks/useRecordLevelPermissionFilterInitialization';
import { useRecordLevelPermissionSyncToDraftRole } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/hooks/useRecordLevelPermissionSyncToDraftRole';
import { settingsDraftRoleFamilyState } from '@/settings/roles/states/settingsDraftRoleFamilyState';
import { jotaiStore } from '@/ui/utilities/state/jotai/jotaiStore';
import {
  RowLevelPermissionPredicateGroupLogicalOperator,
  RowLevelPermissionPredicateOperand,
} from '~/generated-metadata/graphql';
import {
  BASE_ROLE_MOCK_GRANTS_ALL,
  rolesMockHookWrapper,
} from '~/testing/mock-data/roles/roles-mock';

const ROLE_ID = BASE_ROLE_MOCK_GRANTS_ALL.id;
const COMPANY_OBJECT = { id: 'company' } as EnrichedObjectMetadataItem;
const CUSTOM_OBJECT = { id: 'eventLead' } as EnrichedObjectMetadataItem;
const FIELD = {
  id: 'field',
  label: 'Name',
  type: FieldMetadataType.TEXT,
} as FieldMetadataItem;

const companyRoot = {
  id: 'company-root',
  objectMetadataId: COMPANY_OBJECT.id,
  roleId: ROLE_ID,
  logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.AND,
};
const companyBranch = {
  ...companyRoot,
  id: 'company-branch',
  parentRowLevelPermissionPredicateGroupId: companyRoot.id,
  logicalOperator: RowLevelPermissionPredicateGroupLogicalOperator.OR,
  positionInRowLevelPermissionPredicateGroup: 0,
};
const companyLeaf = {
  ...companyRoot,
  id: 'company-leaf',
  parentRowLevelPermissionPredicateGroupId: companyBranch.id,
};
const customRoot = {
  ...companyRoot,
  id: 'custom-root',
  objectMetadataId: CUSTOM_OBJECT.id,
};
const companyPredicate = {
  id: 'company-predicate',
  roleId: ROLE_ID,
  objectMetadataId: COMPANY_OBJECT.id,
  fieldMetadataId: FIELD.id,
  operand: RowLevelPermissionPredicateOperand.IS,
  rowLevelPermissionPredicateGroupId: companyLeaf.id,
  workspaceMemberFieldMetadataId: 'member-field',
  workspaceMemberSubFieldName: 'city',
  positionInRowLevelPermissionPredicateGroup: 0,
};
const customPredicate = {
  ...companyPredicate,
  id: 'custom-predicate',
  objectMetadataId: CUSTOM_OBJECT.id,
  rowLevelPermissionPredicateGroupId: customRoot.id,
};
const draft = {
  ...BASE_ROLE_MOCK_GRANTS_ALL,
  rowLevelPermissionPredicates: [companyPredicate, customPredicate],
  rowLevelPermissionPredicateGroups: [
    companyRoot,
    companyBranch,
    companyLeaf,
    customRoot,
  ],
};
const draftAtom = settingsDraftRoleFamilyState.atomFamily(ROLE_ID);

it('loads ordered nested groups and dynamic values only for the active role and object', () => {
  const setCurrentRecordFilters = jest.fn();
  const setCurrentRecordFilterGroups = jest.fn();
  const setRecordFilterUsedInAdvancedFilterDropdownRow = jest.fn();
  const otherRoleGroup = {
    ...companyRoot,
    id: 'other-role-root',
    roleId: 'other-role',
  };
  const { result, rerender } = renderHook(
    ({ objectMetadataItem }) =>
      useRecordLevelPermissionFilterInitialization({
        roleId: ROLE_ID,
        objectMetadataItem,
        settingsDraftRole: {
          ...draft,
          rowLevelPermissionPredicateGroups: [
            ...draft.rowLevelPermissionPredicateGroups,
            otherRoleGroup,
          ],
        },
        filterableFieldMetadataItems: [FIELD],
        setCurrentRecordFilters,
        setCurrentRecordFilterGroups,
        setRecordFilterUsedInAdvancedFilterDropdownRow,
      }),
    { initialProps: { objectMetadataItem: COMPANY_OBJECT } },
  );

  expect(result.current.hasInitialized).toBe(true);
  expect(setCurrentRecordFilterGroups).toHaveBeenLastCalledWith([
    expect.objectContaining({
      id: companyRoot.id,
      logicalOperator: RecordFilterGroupLogicalOperator.AND,
    }),
    expect.objectContaining({
      id: companyBranch.id,
      parentRecordFilterGroupId: companyRoot.id,
      logicalOperator: RecordFilterGroupLogicalOperator.OR,
      positionInRecordFilterGroup: 0,
    }),
    expect.objectContaining({
      id: companyLeaf.id,
      parentRecordFilterGroupId: companyBranch.id,
    }),
  ]);
  expect(setCurrentRecordFilters).toHaveBeenLastCalledWith([
    expect.objectContaining({
      id: companyPredicate.id,
      recordFilterGroupId: companyLeaf.id,
      positionInRecordFilterGroup: 0,
      rlsDynamicValue: {
        workspaceMemberFieldMetadataId: 'member-field',
        workspaceMemberSubFieldName: 'city',
      },
    }),
  ]);

  rerender({ objectMetadataItem: CUSTOM_OBJECT });

  expect(setCurrentRecordFilterGroups).toHaveBeenLastCalledWith([
    expect.objectContaining({ id: customRoot.id }),
  ]);
  expect(setCurrentRecordFilters).toHaveBeenLastCalledWith([
    expect.objectContaining({ id: customPredicate.id }),
  ]);
});

it('does not overwrite the draft before initialization and removes only the active object’s rules', () => {
  jotaiStore.set(draftAtom, draft);

  const { rerender } = renderHook(
    ({ hasInitialized }) =>
      useRecordLevelPermissionSyncToDraftRole({
        roleId: ROLE_ID,
        objectMetadataItem: COMPANY_OBJECT,
        currentRecordFilters: [],
        currentRecordFilterGroups: [],
        hasInitialized,
      }),
    { initialProps: { hasInitialized: false }, wrapper: rolesMockHookWrapper },
  );

  expect(jotaiStore.get(draftAtom)).toBe(draft);

  rerender({ hasInitialized: true });

  expect(jotaiStore.get(draftAtom).rowLevelPermissionPredicates).toEqual([
    customPredicate,
  ]);
  expect(jotaiStore.get(draftAtom).rowLevelPermissionPredicateGroups).toEqual([
    customRoot,
  ]);
});
