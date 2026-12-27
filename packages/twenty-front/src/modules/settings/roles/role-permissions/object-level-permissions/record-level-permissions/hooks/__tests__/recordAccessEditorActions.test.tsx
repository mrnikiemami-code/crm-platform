import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { getAdvancedFilterObjectFilterDropdownComponentInstanceId } from '@/object-record/advanced-filter/utils/getAdvancedFilterObjectFilterDropdownComponentInstanceId';
import { objectFilterDropdownCurrentRecordFilterComponentState } from '@/object-record/object-filter-dropdown/states/objectFilterDropdownCurrentRecordFilterComponentState';
import { RecordComponentInstanceContextsWrapper } from '@/object-record/components/RecordComponentInstanceContextsWrapper';
import { currentRecordFilterGroupsComponentState } from '@/object-record/record-filter-group/states/currentRecordFilterGroupsComponentState';
import { currentRecordFiltersComponentState } from '@/object-record/record-filter/states/currentRecordFiltersComponentState';
import { getComparableWorkspaceMemberRelationFields } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/getComparableWorkspaceMemberRelationFields';
import { useRecordLevelPermissionFilterActions } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/useRecordLevelPermissionFilterActions';
import { act, renderHook } from '@testing-library/react';
import { Provider, createStore } from 'jotai';
import { type ReactNode } from 'react';
import {
  FieldMetadataType,
  RecordFilterGroupLogicalOperator,
} from 'twenty-shared/types';
import { RelationType } from '~/generated-metadata/graphql';

const INSTANCE_ID = 'record-access-editor';
const AMOUNT_FIELD = {
  id: 'amount',
  name: 'amount',
  label: 'Amount',
  type: FieldMetadataType.NUMERIC,
  isActive: true,
} as FieldMetadataItem;
const OBJECT = {
  id: 'custom-object',
  readableFields: [
    { ...AMOUNT_FIELD, id: 'inactive', label: 'A', isActive: false },
    { ...AMOUNT_FIELD, id: 'second', label: 'Amount' },
    AMOUNT_FIELD,
    { ...AMOUNT_FIELD, id: 'first-by-label', label: 'Balance' },
  ],
} as EnrichedObjectMetadataItem;

const setupActions = () => {
  const store = createStore();
  const filters = currentRecordFiltersComponentState.atomFamily({
    instanceId: INSTANCE_ID,
  });
  const groups = currentRecordFilterGroupsComponentState.atomFamily({
    instanceId: INSTANCE_ID,
  });
  const { result } = renderHook(
    () => useRecordLevelPermissionFilterActions({ objectMetadataItem: OBJECT }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Provider store={store}>
          <RecordComponentInstanceContextsWrapper
            componentInstanceId={INSTANCE_ID}
          >
            {children}
          </RecordComponentInstanceContextsWrapper>
        </Provider>
      ),
    },
  );

  return { store, filters, groups, result };
};

it('creates one AND root and initializes its NUMERIC filter and dropdown', () => {
  const { store, filters, groups, result } = setupActions();

  act(() => result.current.handleCreateFirstFilter());

  const [root] = store.get(groups);
  const [filter] = store.get(filters);
  expect(root.logicalOperator).toBe(RecordFilterGroupLogicalOperator.AND);
  expect(filter).toMatchObject({
    fieldMetadataId: 'second',
    recordFilterGroupId: root.id,
    type: 'NUMBER',
    value: '',
    displayValue: '',
  });
  expect(
    store.get(
      objectFilterDropdownCurrentRecordFilterComponentState.atomFamily({
        instanceId: getAdvancedFilterObjectFilterDropdownComponentInstanceId(
          filter.id,
        ),
      }),
    ),
  ).toEqual(filter);

  act(() => result.current.handleCreateFirstFilter());

  expect(store.get(groups)).toEqual([root]);
  expect(store.get(filters)).toEqual([filter]);
});

it('appends a filter after an existing OR subgroup without changing either group', () => {
  const { store, filters, groups, result } = setupActions();

  act(() => result.current.handleCreateFirstFilter());

  const [root] = store.get(groups);
  const [firstFilter] = store.get(filters);
  const subgroup = {
    id: 'subgroup',
    logicalOperator: RecordFilterGroupLogicalOperator.OR,
    parentRecordFilterGroupId: root.id,
    positionInRecordFilterGroup: 4,
  };
  act(() => store.set(groups, [root, subgroup]));
  act(() => result.current.handleAddFilter(root));

  expect(store.get(groups)).toEqual([root, subgroup]);
  expect(store.get(filters)).toEqual([
    firstFilter,
    expect.objectContaining({
      fieldMetadataId: firstFilter.fieldMetadataId,
      type: 'NUMBER',
      recordFilterGroupId: root.id,
      positionInRecordFilterGroup: 5,
    }),
  ]);
});

it('preserves source order and matches only many-to-one WorkspaceMember relations with the same target ID', () => {
  const relation = {
    id: 'region',
    type: FieldMetadataType.RELATION,
    relation: {
      type: RelationType.MANY_TO_ONE,
      targetObjectMetadata: { id: 'region-object' },
    },
  } as FieldMetadataItem;
  const anotherRelation = { ...relation, id: 'other-region' };
  const fields = [
    anotherRelation,
    {
      ...relation,
      id: 'team',
      relation: {
        ...relation.relation!,
        targetObjectMetadata: {
          ...relation.relation!.targetObjectMetadata,
          id: 'team-object',
        },
      },
    },
    {
      ...relation,
      id: 'inverse',
      relation: { ...relation.relation!, type: RelationType.ONE_TO_MANY },
    },
    { ...relation, id: 'incomplete', relation: null },
    AMOUNT_FIELD,
    relation,
  ];

  expect(
    getComparableWorkspaceMemberRelationFields({
      workspaceMemberFieldMetadataItems: fields,
      targetObjectMetadataId: 'region-object',
    }),
  ).toEqual([anotherRelation, relation]);
  expect(
    getComparableWorkspaceMemberRelationFields({
      workspaceMemberFieldMetadataItems: fields,
      targetObjectMetadataId: undefined,
    }),
  ).toEqual([]);
});
