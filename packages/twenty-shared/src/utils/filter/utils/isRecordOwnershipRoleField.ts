import { FieldMetadataType } from '@/types/FieldMetadataType';

export const RECORD_OWNERSHIP_ROLE_FIELD_NAME = 'responsibleRoleId';

export const isRecordOwnershipRoleField = (field: {
  name: string;
  type: FieldMetadataType;
  isSystem?: boolean | null;
}): boolean =>
  field.isSystem === true &&
  field.name === RECORD_OWNERSHIP_ROLE_FIELD_NAME &&
  field.type === FieldMetadataType.UUID;

const RECORD_OWNERSHIP_MEMBER_FIELD_NAMES = [
  'accountOwner',
  'assignee',
  'assignedTo',
  'responsibleMember',
] as const;

export const findRecordOwnershipMemberField = <
  TField extends { name: string; isActive?: boolean | null },
>(
  fields: readonly TField[],
  isWorkspaceMemberRelation: (field: TField) => boolean,
): TField | undefined => {
  for (const name of RECORD_OWNERSHIP_MEMBER_FIELD_NAMES) {
    const field = fields.find(
      (field) =>
        field.name === name &&
        field.isActive !== false &&
        isWorkspaceMemberRelation(field),
    );

    if (field !== undefined) {
      return field;
    }
  }

  return undefined;
};
