import { Module } from '@nestjs/common';

import { PermissionsModule } from 'src/engine/metadata-modules/permissions/permissions.module';
import { WorkspaceManyOrAllFlatEntityMapsCacheModule } from 'src/engine/metadata-modules/flat-entity/services/workspace-many-or-all-flat-entity-maps-cache.module';
import { EntityPermissionScopeDeclarationResolver } from 'src/engine/metadata-modules/entity-permission-scope/entity-permission-scope-declaration.resolver';
import { EntityPermissionScopeDeclarationService } from 'src/engine/metadata-modules/entity-permission-scope/services/entity-permission-scope-declaration.service';
import { WorkspaceCacheModule } from 'src/engine/workspace-cache/workspace-cache.module';

@Module({
  imports: [
    PermissionsModule,
    WorkspaceManyOrAllFlatEntityMapsCacheModule,
    WorkspaceCacheModule,
  ],
  providers: [
    EntityPermissionScopeDeclarationService,
    EntityPermissionScopeDeclarationResolver,
  ],
  exports: [EntityPermissionScopeDeclarationService],
})
export class EntityPermissionScopeDeclarationModule {}
