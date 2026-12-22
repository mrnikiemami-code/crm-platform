import { Injectable } from '@nestjs/common';

import { IsNull } from 'typeorm';

import { WorkspaceCacheProvider } from 'src/engine/workspace-cache/interfaces/workspace-cache-provider.service';

import { ENTITY_PERMISSION_SCOPE_DECLARATION_KEY } from 'src/engine/twenty-orm/entity-permission-scope/constants/entity-permission-scope-declaration-key.constant';
import { type EntityPermissionScopeDeclarationCacheValue } from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-declaration.type';
import { parseEntityPermissionScopeDeclaration } from 'src/engine/twenty-orm/entity-permission-scope/utils/parse-entity-permission-scope-declaration.util';
import { WorkspaceCache } from 'src/engine/workspace-cache/decorators/workspace-cache.decorator';
import { type WorkspaceCacheProviderContext } from 'src/engine/workspace-cache/types/workspace-cache-provider-context.type';
import { type WorkspaceCacheRowsRequirement } from 'src/engine/workspace-cache/types/workspace-cache-rows-requirement.type';

// Loaded by key alone: a row whose type was changed must surface as
// malformed instead of disappearing from the declaration
const ENTITY_PERMISSION_SCOPE_DECLARATION_ROWS_REQUIREMENT = {
  keyValuePair: {
    columns: ['type', 'value', 'deletedAt'],
    where: {
      key: ENTITY_PERMISSION_SCOPE_DECLARATION_KEY,
      userId: IsNull(),
      applicationId: IsNull(),
    },
  },
} as const satisfies WorkspaceCacheRowsRequirement;

@Injectable()
@WorkspaceCache('entityPermissionScopeDeclaration', { packingPonderation: 1 })
export class WorkspaceEntityPermissionScopeDeclarationCacheService extends WorkspaceCacheProvider<EntityPermissionScopeDeclarationCacheValue> {
  override readonly rowsRequirement =
    ENTITY_PERMISSION_SCOPE_DECLARATION_ROWS_REQUIREMENT;

  computeForCache({
    rows,
  }: WorkspaceCacheProviderContext<
    typeof ENTITY_PERMISSION_SCOPE_DECLARATION_ROWS_REQUIREMENT
  >): EntityPermissionScopeDeclarationCacheValue {
    return parseEntityPermissionScopeDeclaration(rows.keyValuePair);
  }
}
