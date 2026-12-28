import { gql, type TypedDocumentNode } from '@apollo/client';

export const RECORD_OWNERSHIP_ROLE_OPTIONS: TypedDocumentNode<
  { recordOwnershipRoleOptions: { id: string; label: string }[] },
  { objectMetadataId: string }
> = gql`
  query RecordOwnershipRoleOptions($objectMetadataId: UUID!) {
    recordOwnershipRoleOptions(objectMetadataId: $objectMetadataId) {
      id
      label
    }
  }
`;
