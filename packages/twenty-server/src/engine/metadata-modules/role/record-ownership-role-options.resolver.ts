import { UseFilters, UseGuards, UsePipes } from '@nestjs/common';
import { Args, Int, Query } from '@nestjs/graphql';
import { QUERY_MAX_RECORDS } from 'twenty-shared/constants';
import { And, Equal, ILike, MoreThan, type FindOptionsWhere } from 'typeorm';

import { MetadataWritability } from 'twenty-shared/types';
import {
  isDefined,
  isRecordOwnershipObjectEligible,
} from 'twenty-shared/utils';

import { MetadataResolver } from 'src/engine/api/graphql/graphql-config/decorators/metadata-resolver.decorator';
import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { AuthGraphqlApiExceptionFilter } from 'src/engine/core-modules/auth/filters/auth-graphql-api-exception.filter';
import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { PreventNestToAutoLogGraphqlErrorsFilter } from 'src/engine/core-modules/graphql/filters/prevent-nest-to-auto-log-graphql-errors.filter';
import { ResolverValidationPipe } from 'src/engine/core-modules/graphql/pipes/resolver-validation.pipe';
import { UserAuthGuard } from 'src/engine/guards/user-auth.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { findFlatEntityByIdInFlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-id-in-flat-entity-maps.util';
import { buildObjectIdByNameMaps } from 'src/engine/metadata-modules/flat-object-metadata/utils/build-object-id-by-name-maps.util';
import {
  RecordOwnershipRoleOptionDTO,
  RecordOwnershipRoleOptionsPageDTO,
} from 'src/engine/metadata-modules/role/dtos/record-ownership-role-option.dto';
import { RoleEntity } from 'src/engine/metadata-modules/role/role.entity';
import {
  hasRecordOwnershipWritePermission,
  resolveRecordOwnershipFields,
} from 'src/engine/twenty-orm/repository/utils/resolve-record-ownership-fields.util';
import { resolveObjectRecordsPermissions } from 'src/engine/twenty-orm/utils/resolve-object-records-permissions.util';
import { resolveRolePermissionConfig } from 'src/engine/twenty-orm/utils/resolve-role-permission-config.util';
import { InjectWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/inject-workspace-scoped-repository.decorator';
import { WorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/workspace-scoped-repository';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

@MetadataResolver()
@UseGuards(WorkspaceAuthGuard, UserAuthGuard)
@UsePipes(ResolverValidationPipe)
@UseFilters(
  PreventNestToAutoLogGraphqlErrorsFilter,
  AuthGraphqlApiExceptionFilter,
)
export class RecordOwnershipRoleOptionsResolver {
  constructor(
    private readonly workspaceCacheService: WorkspaceCacheService,
    @InjectWorkspaceScopedRepository(RoleEntity)
    private readonly roleRepository: WorkspaceScopedRepository<RoleEntity>,
  ) {}

  @Query(() => [RecordOwnershipRoleOptionDTO])
  async recordOwnershipRoleOptions(
    @Args('objectMetadataId', { type: () => UUIDScalarType })
    objectMetadataId: string,
  ): Promise<RecordOwnershipRoleOptionDTO[]> {
    const page = await this.recordOwnershipRoleOptionsPage(objectMetadataId);

    return page.nodes;
  }

  @Query(() => RecordOwnershipRoleOptionsPageDTO)
  async recordOwnershipRoleOptionsPage(
    @Args('objectMetadataId', { type: () => UUIDScalarType })
    objectMetadataId: string,
    @Args('first', { type: () => Int, nullable: true })
    first?: number,
    @Args('search', { type: () => String, nullable: true })
    search?: string,
    @Args('afterLabel', { type: () => String, nullable: true })
    afterLabel?: string,
    @Args('afterId', { type: () => UUIDScalarType, nullable: true })
    afterId?: string,
  ): Promise<RecordOwnershipRoleOptionsPageDTO> {
    const workspaceId = await this.getAuthorizedWorkspaceId(objectMetadataId);

    if (
      !isDefined(workspaceId) ||
      isDefined(afterLabel) !== isDefined(afterId)
    ) {
      return { nodes: [], hasNextPage: false };
    }

    const limit = Math.max(
      1,
      Math.min(first ?? QUERY_MAX_RECORDS, QUERY_MAX_RECORDS),
    );
    const searchText = search?.trim().slice(0, 200);
    const searchFilter = searchText
      ? ILike('%' + searchText.replace(/[\\%_]/g, (char) => '\\' + char) + '%')
      : undefined;
    const where: FindOptionsWhere<RoleEntity>[] =
      isDefined(afterLabel) && isDefined(afterId)
        ? [
            {
              label: searchFilter
                ? And(searchFilter, MoreThan(afterLabel))
                : MoreThan(afterLabel),
            },
            {
              label: searchFilter
                ? And(searchFilter, Equal(afterLabel))
                : Equal(afterLabel),
              id: MoreThan(afterId),
            },
          ]
        : [searchFilter ? { label: searchFilter } : {}];

    const roles = await this.roleRepository.find(workspaceId, {
      select: { id: true, label: true },
      where,
      order: { label: 'ASC', id: 'ASC' },
      take: limit + 1,
    });

    return {
      nodes: roles.slice(0, limit).map(({ id, label }) => ({ id, label })),
      hasNextPage: roles.length > limit,
    };
  }

  @Query(() => RecordOwnershipRoleOptionDTO, { nullable: true })
  async recordOwnershipRoleOption(
    @Args('objectMetadataId', { type: () => UUIDScalarType })
    objectMetadataId: string,
    @Args('roleId', { type: () => UUIDScalarType })
    roleId: string,
  ): Promise<RecordOwnershipRoleOptionDTO | null> {
    const workspaceId = await this.getAuthorizedWorkspaceId(objectMetadataId);

    if (!isDefined(workspaceId)) {
      return null;
    }

    const role = await this.roleRepository.findOne(workspaceId, {
      select: { id: true, label: true },
      where: { id: roleId },
    });

    return isDefined(role) ? { id: role.id, label: role.label } : null;
  }

  private async getAuthorizedWorkspaceId(
    objectMetadataId: string,
  ): Promise<string | undefined> {
    const authContext = getWorkspaceAuthContext();
    const workspaceId = authContext.workspace.id;
    const {
      flatObjectMetadataMaps,
      flatFieldMetadataMapsOrm,
      rolesPermissions,
      userWorkspaceRoleMap,
      apiKeyRoleMap,
    } = await this.workspaceCacheService.getOrRecompute(workspaceId, [
      'flatObjectMetadataMaps',
      'flatFieldMetadataMapsOrm',
      'rolesPermissions',
      'userWorkspaceRoleMap',
      'apiKeyRoleMap',
    ]);
    const objectMetadata = findFlatEntityByIdInFlatEntityMaps({
      flatEntityId: objectMetadataId,
      flatEntityMaps: flatObjectMetadataMaps,
    });

    if (
      !isDefined(objectMetadata) ||
      objectMetadata.workspaceId !== workspaceId ||
      !isRecordOwnershipObjectEligible(objectMetadata)
    ) {
      return undefined;
    }

    const fields = resolveRecordOwnershipFields(objectMetadata, {
      flatFieldMetadataMaps: flatFieldMetadataMapsOrm,
      objectIdByNameSingular: buildObjectIdByNameMaps(flatObjectMetadataMaps)
        .idByNameSingular,
    });
    const rolePermissionConfig = resolveRolePermissionConfig({
      authContext,
      userWorkspaceRoleMap,
      apiKeyRoleMap,
    });

    if (
      fields?.role.isActive !== true ||
      fields.role.writability !== MetadataWritability.OPEN ||
      !isDefined(fields.member) ||
      !isDefined(rolePermissionConfig)
    ) {
      return undefined;
    }

    const { objectRecordsPermissions } = resolveObjectRecordsPermissions({
      rolePermissionConfig,
      objectPermissionsByRoleId: rolesPermissions,
    });
    const permissions = objectRecordsPermissions[objectMetadata.id];

    if (
      permissions?.canReadObjectRecords !== true ||
      permissions.restrictedFields[fields.role.id]?.canRead === false ||
      !hasRecordOwnershipWritePermission(permissions, [fields.role.id])
    ) {
      return undefined;
    }

    return workspaceId;
  }
}
