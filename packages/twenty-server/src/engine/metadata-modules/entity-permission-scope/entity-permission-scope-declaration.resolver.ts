import { UseFilters, UseGuards, UsePipes } from '@nestjs/common';
import { Args, Mutation, Query } from '@nestjs/graphql';

import { GraphQLJSON } from 'graphql-type-json';
import { PermissionFlagType } from 'twenty-shared/constants';

import { MetadataResolver } from 'src/engine/api/graphql/graphql-config/decorators/metadata-resolver.decorator';
import { UUIDScalarType } from 'src/engine/api/graphql/workspace-schema-builder/graphql-types/scalars';
import { PreventNestToAutoLogGraphqlErrorsFilter } from 'src/engine/core-modules/graphql/filters/prevent-nest-to-auto-log-graphql-errors.filter';
import { ResolverValidationPipe } from 'src/engine/core-modules/graphql/pipes/resolver-validation.pipe';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { AuthUserWorkspaceId } from 'src/engine/decorators/auth/auth-user-workspace-id.decorator';
import { AuthWorkspace } from 'src/engine/decorators/auth/auth-workspace.decorator';
import { SettingsPermissionGuard } from 'src/engine/guards/settings-permission.guard';
import { UserAuthGuard } from 'src/engine/guards/user-auth.guard';
import { WorkspaceAuthGuard } from 'src/engine/guards/workspace-auth.guard';
import { EntityPermissionScopeDeclarationService } from 'src/engine/metadata-modules/entity-permission-scope/services/entity-permission-scope-declaration.service';
import { PermissionsGraphqlApiExceptionFilter } from 'src/engine/metadata-modules/permissions/utils/permissions-graphql-api-exception.filter';

// Only a signed-in user holding the roles settings permission may change
// which objects are permission-scoped; API keys and agents never can
@MetadataResolver()
@UsePipes(ResolverValidationPipe)
@UseGuards(
  WorkspaceAuthGuard,
  UserAuthGuard,
  SettingsPermissionGuard(PermissionFlagType.ROLES),
)
@UseFilters(
  PermissionsGraphqlApiExceptionFilter,
  PreventNestToAutoLogGraphqlErrorsFilter,
)
export class EntityPermissionScopeDeclarationResolver {
  constructor(
    private readonly entityPermissionScopeDeclarationService: EntityPermissionScopeDeclarationService,
  ) {}

  @Query(() => GraphQLJSON)
  async entityPermissionScopeDeclaration(
    @AuthWorkspace() workspace: WorkspaceEntity,
  ) {
    return this.entityPermissionScopeDeclarationService.getDeclaration(
      workspace.id,
    );
  }

  @Mutation(() => GraphQLJSON)
  async registerEntityPermissionScopeRegistry(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @AuthUserWorkspaceId() actorUserWorkspaceId: string,
    @Args('registryObjectMetadataId', { type: () => UUIDScalarType })
    registryObjectMetadataId: string,
    @Args('anchorFieldMetadataId', { type: () => UUIDScalarType })
    anchorFieldMetadataId: string,
  ) {
    return this.entityPermissionScopeDeclarationService.registerRegistry({
      workspaceId: workspace.id,
      actorUserWorkspaceId,
      registryObjectMetadataId,
      anchorFieldMetadataId,
    });
  }

  @Mutation(() => GraphQLJSON)
  async designateEntityPermissionScopeAnchor(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @AuthUserWorkspaceId() actorUserWorkspaceId: string,
    @Args('anchorObjectMetadataId', { type: () => UUIDScalarType })
    anchorObjectMetadataId: string,
    @Args('registryObjectMetadataId', { type: () => UUIDScalarType })
    registryObjectMetadataId: string,
  ) {
    return this.entityPermissionScopeDeclarationService.designateAnchor({
      workspaceId: workspace.id,
      actorUserWorkspaceId,
      anchorObjectMetadataId,
      registryObjectMetadataId,
    });
  }

  @Mutation(() => GraphQLJSON)
  async registerEntityPermissionScopeBinding(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @AuthUserWorkspaceId() actorUserWorkspaceId: string,
    @Args('scopeFieldMetadataId', { type: () => UUIDScalarType })
    scopeFieldMetadataId: string,
  ) {
    return this.entityPermissionScopeDeclarationService.registerBinding({
      workspaceId: workspace.id,
      actorUserWorkspaceId,
      scopeFieldMetadataId,
    });
  }

  @Mutation(() => GraphQLJSON)
  async retireEntityPermissionScopeSubject(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @AuthUserWorkspaceId() actorUserWorkspaceId: string,
    @Args('objectMetadataId', { type: () => UUIDScalarType })
    objectMetadataId: string,
  ) {
    return this.entityPermissionScopeDeclarationService.retireSubject({
      workspaceId: workspace.id,
      actorUserWorkspaceId,
      objectMetadataId,
    });
  }

  @Mutation(() => GraphQLJSON)
  async forgetEntityPermissionScopeSubject(
    @AuthWorkspace() workspace: WorkspaceEntity,
    @AuthUserWorkspaceId() actorUserWorkspaceId: string,
    @Args('subjectUniversalIdentifier', { type: () => UUIDScalarType })
    subjectUniversalIdentifier: string,
  ) {
    return this.entityPermissionScopeDeclarationService.forgetSubject({
      workspaceId: workspace.id,
      actorUserWorkspaceId,
      subjectUniversalIdentifier,
    });
  }
}
