import { styled } from '@linaria/react';
import { useMemo } from 'react';
import { RecordFilterGroupLogicalOperator } from 'twenty-shared/types';
import { themeCssVariables } from 'twenty-ui/theme-constants';

import { isRecordFilterGroupChildARecordFilterGroup } from '@/object-record/advanced-filter/utils/isRecordFilterGroupChildARecordFilterGroup';
import { type RecordFilterGroup } from '@/object-record/record-filter-group/types/RecordFilterGroup';
import { type RecordFilter } from '@/object-record/record-filter/types/RecordFilter';
import { SettingsRolePermissionsObjectLevelRecordLevelPermissionFilterRow } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/components/SettingsRolePermissionsObjectLevelRecordLevelPermissionFilterRow';
import { SettingsRolePermissionsObjectLevelRecordLevelPermissionLogicalOperatorCell } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/components/SettingsRolePermissionsObjectLevelRecordLevelPermissionLogicalOperatorCell';
import {
  buildRecordAccessEditorChildren,
  type RecordAccessGroupChild,
} from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/recordAccessDraftRules';

const StyledNestedGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  padding-inline-start: ${themeCssVariables.spacing[3]};
`;

// The ORM joins top-level branches with AND. This display-only value is
// never placed in filter state; index 0/2 only renders a static label.
const topLevelDisplayGroup: RecordFilterGroup = {
  id: '',
  logicalOperator: RecordFilterGroupLogicalOperator.AND,
};

const RecordAccessGroupRows = ({
  group,
  childrenByGroupId,
}: {
  group: RecordFilterGroup;
  childrenByGroupId: Map<string, RecordAccessGroupChild[]>;
}) => (
  <>
    {(childrenByGroupId.get(group.id) ?? []).map((child, index) =>
      isRecordFilterGroupChildARecordFilterGroup(child) ? (
        <StyledNestedGroup key={child.id}>
          <SettingsRolePermissionsObjectLevelRecordLevelPermissionLogicalOperatorCell
            index={index}
            recordFilterGroup={group}
          />
          <RecordAccessGroupRows
            group={child}
            childrenByGroupId={childrenByGroupId}
          />
        </StyledNestedGroup>
      ) : (
        <SettingsRolePermissionsObjectLevelRecordLevelPermissionFilterRow
          key={child.id}
          recordFilter={child}
          index={index}
          recordFilterGroup={group}
        />
      ),
    )}
  </>
);

export const RecordAccessRulesRows = ({
  filters,
  groups,
}: {
  filters: RecordFilter[];
  groups: RecordFilterGroup[];
}) => {
  const { childrenByGroupId, topLevelChildren } = useMemo(
    () => buildRecordAccessEditorChildren(filters, groups),
    [filters, groups],
  );

  return (
    <>
      {topLevelChildren.map((child, index) =>
        isRecordFilterGroupChildARecordFilterGroup(child) ? (
          <div key={child.id}>
            {index > 0 && (
              <SettingsRolePermissionsObjectLevelRecordLevelPermissionLogicalOperatorCell
                index={2}
                recordFilterGroup={topLevelDisplayGroup}
              />
            )}
            <RecordAccessGroupRows
              group={child}
              childrenByGroupId={childrenByGroupId}
            />
          </div>
        ) : (
          <SettingsRolePermissionsObjectLevelRecordLevelPermissionFilterRow
            key={child.id}
            recordFilter={child}
            index={index === 0 ? 0 : 2}
            recordFilterGroup={topLevelDisplayGroup}
          />
        ),
      )}
    </>
  );
};
