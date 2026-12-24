import { Field, ObjectType } from '@nestjs/graphql';

import GraphQLJSON from 'graphql-type-json';
import {
  RecordAccessPolicy,
  RestrictedFieldsPermissions,
} from 'twenty-shared/types';

import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { RowLevelPermissionPredicateGroupDTO } from 'src/engine/metadata-modules/row-level-permission-predicate/dtos/row-level-permission-predicate-group.dto';
import { RowLevelPermissionPredicateDTO } from 'src/engine/metadata-modules/row-level-permission-predicate/dtos/row-level-permission-predicate.dto';

@ObjectType('ObjectPermission')
export class ObjectPermissionDTO {
  @Field(() => UUIDScalarType, { nullable: false })
  objectMetadataId: string;

  @Field(() => Boolean, { nullable: true })
  canReadObjectRecords?: boolean | null;

  @Field(() => Boolean, { nullable: true })
  canUpdateObjectRecords?: boolean | null;

  @Field(() => Boolean, { nullable: true })
  canSoftDeleteObjectRecords?: boolean | null;

  @Field(() => Boolean, { nullable: true })
  canDestroyObjectRecords?: boolean | null;

  @Field(() => GraphQLJSON, {
    nullable: true,
  })
  restrictedFields?: RestrictedFieldsPermissions;

  @Field(() => GraphQLJSON, { nullable: true })
  recordAccessPolicy?: RecordAccessPolicy | null;

  @Field(() => String, { nullable: true })
  recordAccessPolicyState?: string | null;

  @Field(() => [String], { nullable: true })
  inheritsObjectPermissionsFrom?: string[] | null;

  @Field(() => [RowLevelPermissionPredicateDTO], { nullable: true })
  rowLevelPermissionPredicates?: RowLevelPermissionPredicateDTO[];

  @Field(() => [RowLevelPermissionPredicateGroupDTO], { nullable: true })
  rowLevelPermissionPredicateGroups?: RowLevelPermissionPredicateGroupDTO[];
}
