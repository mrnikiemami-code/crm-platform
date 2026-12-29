import { gql, type TypedDocumentNode } from '@apollo/client';

export type RecordOwnershipRoleOption = { id: string; label: string };

export const RECORD_OWNERSHIP_ROLE_OPTIONS: TypedDocumentNode<
  { recordOwnershipRoleOptions: RecordOwnershipRoleOption[] },
  { objectMetadataId: string }
> = gql`
  query RecordOwnershipRoleOptions($objectMetadataId: UUID!) {
    recordOwnershipRoleOptions(objectMetadataId: $objectMetadataId) {
      id
      label
    }
  }
`;
