import { type FieldMetadataItem } from '@/object-metadata/types/FieldMetadataItem';
import { FieldMetadataType } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';
import { RelationType } from '~/generated-metadata/graphql';

export const getComparableWorkspaceMemberRelationTargetId = ({
  type,
  relation,
}: FieldMetadataItem): string | undefined =>
  type === FieldMetadataType.RELATION &&
  relation?.type === RelationType.MANY_TO_ONE
    ? relation.targetObjectMetadata.id
    : undefined;

export const getComparableWorkspaceMemberRelationFields = ({
  workspaceMemberFieldMetadataItems,
  targetObjectMetadataId,
}: {
  workspaceMemberFieldMetadataItems: FieldMetadataItem[];
  targetObjectMetadataId: string | undefined;
}): FieldMetadataItem[] => {
  if (!isDefined(targetObjectMetadataId)) {
    return [];
  }

  return workspaceMemberFieldMetadataItems.filter(
    (field) =>
      getComparableWorkspaceMemberRelationTargetId(field) ===
      targetObjectMetadataId,
  );
};
