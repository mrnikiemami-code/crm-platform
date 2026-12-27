import { type EnrichedObjectMetadataItem } from '@/object-metadata/types/EnrichedObjectMetadataItem';
import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { useChildRecordFiltersAndRecordFilterGroups } from '@/object-record/advanced-filter/hooks/useChildRecordFiltersAndRecordFilterGroups';
import { useGetDefaultFieldMetadataItemForFilter } from '@/object-record/advanced-filter/hooks/useGetDefaultFieldMetadataItemForFilter';
import { useSetRecordFilterUsedInAdvancedFilterDropdownRow } from '@/object-record/advanced-filter/hooks/useSetRecordFilterUsedInAdvancedFilterDropdownRow';
import { rootLevelRecordFilterGroupComponentSelector } from '@/object-record/advanced-filter/states/rootLevelRecordFilterGroupComponentSelector';
import { isCompositeFieldType } from '@/object-record/object-filter-dropdown/utils/isCompositeFieldType';
import { useUpsertRecordFilterGroup } from '@/object-record/record-filter-group/hooks/useUpsertRecordFilterGroup';
import { type RecordFilterGroup } from '@/object-record/record-filter-group/types/RecordFilterGroup';
import { useCreateEmptyRecordFilterFromFieldMetadataItem } from '@/object-record/record-filter/hooks/useCreateEmptyRecordFilterFromFieldMetadataItem';
import { useUpsertRecordFilter } from '@/object-record/record-filter/hooks/useUpsertRecordFilter';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { getDefaultSubFieldNameForCompositeFilterableFieldType } from '@/object-record/record-filter/utils/getDefaultSubFieldNameForCompositeFilterableFieldType';
import { getRecordFilterOperands } from '@/object-record/record-filter/utils/getRecordFilterOperands';
import { RECORD_LEVEL_PERMISSION_PREDICATE_FIELD_TYPES } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/constants/RecordLevelPermissionPredicateFieldTypes';
import { useRecordAccessFilterableFields } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/useRecordAccessFilterableFields';
import { useAtomComponentSelectorValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentSelectorValue';
import {
  CoreObjectNameSingular,
  FieldMetadataType,
  RecordFilterGroupLogicalOperator,
} from 'twenty-shared/types';
import { getFilterTypeFromFieldType, isDefined } from 'twenty-shared/utils';
import { v4 } from 'uuid';

const findPreferredField = (fields: FieldMetadataItem[]) => {
  let preferredField: FieldMetadataItem | undefined;
  let firstEligibleIdField: FieldMetadataItem | undefined;

  for (const field of fields) {
    if (
      !RECORD_LEVEL_PERMISSION_PREDICATE_FIELD_TYPES.includes(field.type) &&
      !(
        field.type === FieldMetadataType.RELATION &&
        field.relation?.targetObjectMetadata.nameSingular ===
          CoreObjectNameSingular.WorkspaceMember
      )
    ) {
      continue;
    }

    if (field.name === 'id') {
      firstEligibleIdField ??= field;
    }

    if (isCompositeFieldType(getFilterTypeFromFieldType(field.type))) {
      continue;
    }

    if (
      !isDefined(preferredField) ||
      (field.name !== 'id' && preferredField.name === 'id') ||
      ((field.name === 'id') === (preferredField.name === 'id') &&
        field.label.localeCompare(preferredField.label) < 0)
    ) {
      preferredField = field;
    }
  }

  return preferredField ?? firstEligibleIdField;
};

type UseRecordLevelPermissionFilterActionsProps = {
  objectMetadataItem: EnrichedObjectMetadataItem;
};

export const useRecordLevelPermissionFilterActions = ({
  objectMetadataItem,
}: UseRecordLevelPermissionFilterActionsProps) => {
  const { upsertRecordFilter } = useUpsertRecordFilter();
  const { upsertRecordFilterGroup } = useUpsertRecordFilterGroup();
  const { createEmptyRecordFilterFromFieldMetadataItem } =
    useCreateEmptyRecordFilterFromFieldMetadataItem();
  const { getDefaultFieldMetadataItemForFilter } =
    useGetDefaultFieldMetadataItemForFilter();
  const { setRecordFilterUsedInAdvancedFilterDropdownRow } =
    useSetRecordFilterUsedInAdvancedFilterDropdownRow();
  const availableFields = useRecordAccessFilterableFields(objectMetadataItem);
  const rootGroup = useAtomComponentSelectorValue(
    rootLevelRecordFilterGroupComponentSelector,
  );
  const { lastChildPosition } = useChildRecordFiltersAndRecordFilterGroups({
    recordFilterGroupId: rootGroup?.id,
  });

  const getDefaultField = () =>
    findPreferredField(availableFields) ??
    getDefaultFieldMetadataItemForFilter(objectMetadataItem)
      .defaultFieldMetadataItemForFilter;

  const addFilterToEditor = (filter: RecordFilter) => {
    upsertRecordFilter(filter);
    setRecordFilterUsedInAdvancedFilterDropdownRow(filter);
  };

  const handleCreateFirstFilter = () => {
    if (isDefined(rootGroup)) {
      return;
    }

    const group = {
      id: v4(),
      logicalOperator: RecordFilterGroupLogicalOperator.AND,
    };

    upsertRecordFilterGroup(group);

    const field = getDefaultField();

    if (!isDefined(field)) {
      throw new Error('Missing default filter definition');
    }

    const { newRecordFilter } =
      createEmptyRecordFilterFromFieldMetadataItem(field);

    newRecordFilter.recordFilterGroupId = group.id;
    addFilterToEditor(newRecordFilter);
  };

  const handleAddFilter = (group: RecordFilterGroup) => {
    const field = getDefaultField();

    if (!isDefined(field)) {
      throw new Error('Missing default field metadata item for filter');
    }

    const filterType = getFilterTypeFromFieldType(field.type);

    addFilterToEditor({
      id: v4(),
      fieldMetadataId: field.id,
      label: field.label,
      type: filterType,
      operand: getRecordFilterOperands({ filterType })[0],
      value: '',
      displayValue: '',
      subFieldName:
        getDefaultSubFieldNameForCompositeFilterableFieldType(filterType),
      recordFilterGroupId: group.id,
      positionInRecordFilterGroup: lastChildPosition + 1,
    });
  };

  return { handleCreateFirstFilter, handleAddFilter };
};
