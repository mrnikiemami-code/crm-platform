import { gql, type TypedDocumentNode } from '@apollo/client';

export type RecordOwnershipRoleOption = { id: string; label: string };

export type RecordOwnershipRolePage = {
  nodes: RecordOwnershipRoleOption[];
  hasNextPage: boolean;
};

export const RECORD_OWNERSHIP_ROLE_OPTIONS_PAGE: TypedDocumentNode<
  { recordOwnershipRoleOptionsPage: RecordOwnershipRolePage },
  {
    objectMetadataId: string;
    first: number;
    search: string;
    afterLabel?: string;
    afterId?: string;
  }
> = gql`
  query RecordOwnershipRoleOptionsPage(
    $objectMetadataId: UUID!
    $first: Int!
    $search: String!
    $afterLabel: String
    $afterId: UUID
  ) {
    recordOwnershipRoleOptionsPage(
      objectMetadataId: $objectMetadataId
      first: $first
      search: $search
      afterLabel: $afterLabel
      afterId: $afterId
    ) {
      nodes {
        id
        label
      }
      hasNextPage
    }
  }
`;

export const RECORD_OWNERSHIP_ROLE_OPTION: TypedDocumentNode<
  { recordOwnershipRoleOption: RecordOwnershipRoleOption | null },
  { objectMetadataId: string; roleId: string }
> = gql`
  query RecordOwnershipRoleOption($objectMetadataId: UUID!, $roleId: UUID!) {
    recordOwnershipRoleOption(objectMetadataId: $objectMetadataId, roleId: $roleId) {
      id
      label
    }
  }
`;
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
