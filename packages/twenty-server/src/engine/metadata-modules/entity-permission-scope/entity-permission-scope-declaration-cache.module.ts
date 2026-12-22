import { Module } from '@nestjs/common';

import { WorkspaceEntityPermissionScopeDeclarationCacheService } from 'src/engine/metadata-modules/entity-permission-scope/services/workspace-entity-permission-scope-declaration-cache.service';

@Module({
  providers: [WorkspaceEntityPermissionScopeDeclarationCacheService],
  exports: [WorkspaceEntityPermissionScopeDeclarationCacheService],
})
export class EntityPermissionScopeDeclarationCacheModule {}
