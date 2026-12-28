import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { isManyToOneRelationField } from '@/object-metadata/utils/isManyToOneRelationField';
import { CoreObjectNameSingular } from 'twenty-shared/types';
import {
  findRecordOwnershipMemberField,
  isRecordOwnershipRoleField,
} from 'twenty-shared/utils';

export const getRecordOwnershipFields = (
  fields: readonly FieldMetadataItem[],
) => ({
  roleField: fields.find(
    (field) => field.isActive && isRecordOwnershipRoleField(field),
  ),
  memberField: findRecordOwnershipMemberField<FieldMetadataItem>(
    fields,
    (field) =>
      isManyToOneRelationField(field) &&
      field.relation.targetObjectMetadata.nameSingular ===
        CoreObjectNameSingular.WorkspaceMember,
  ),
});
