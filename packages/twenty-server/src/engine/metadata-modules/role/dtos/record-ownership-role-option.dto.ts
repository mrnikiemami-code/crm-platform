import { Field, ObjectType } from '@nestjs/graphql';

import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';

@ObjectType('RecordOwnershipRoleOption')
export class RecordOwnershipRoleOptionDTO {
  @Field(() => UUIDScalarType)
  id: string;

  @Field(() => String)
  label: string;
}

@ObjectType('RecordOwnershipRoleOptionsPage')
export class RecordOwnershipRoleOptionsPageDTO {
  @Field(() => [RecordOwnershipRoleOptionDTO])
  nodes: RecordOwnershipRoleOptionDTO[];

  @Field(() => Boolean)
  hasNextPage: boolean;
}
