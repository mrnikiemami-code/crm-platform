import { InjectDataSource } from '@nestjs/typeorm';

import { Command } from 'nest-commander';
import { DataSource, IsNull } from 'typeorm';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { KeyValuePairEntity } from 'src/engine/core-modules/key-value-pair/key-value-pair.entity';
import { ENTITY_PERMISSION_SCOPE_DECLARATION_KEY } from 'src/engine/twenty-orm/entity-permission-scope/constants/entity-permission-scope-declaration-key.constant';
import { parseEntityPermissionScopeDeclaration } from 'src/engine/twenty-orm/entity-permission-scope/utils/parse-entity-permission-scope-declaration.util';
import { classifyEntityPermissionScopeDeclaration } from 'src/engine/twenty-orm/record-access/utils/classify-entity-permission-scope-declaration.util';

@Command({
  name: 'epi:inventory',
  description:
    'Report, without changing anything, the entity permission scope declaration state of every workspace',
})
export class EntityPermissionScopeInventoryCommand extends ProvisionedWorkspaceCommandRunner {
  constructor(
    protected readonly workspaceIteratorService: WorkspaceIteratorService,
    @InjectDataSource()
    private readonly coreDataSource: DataSource,
  ) {
    super(workspaceIteratorService);
  }

  override async runOnWorkspace({
    workspaceId,
  }: RunOnWorkspaceArgs): Promise<void> {
    const rows = await this.coreDataSource
      .getRepository(KeyValuePairEntity)
      .find({
        where: {
          key: ENTITY_PERMISSION_SCOPE_DECLARATION_KEY,
          workspaceId,
          userId: IsNull(),
          applicationId: IsNull(),
        },
        withDeleted: true,
      });

    const declaration = parseEntityPermissionScopeDeclaration(rows);

    this.logger.log(
      `Workspace ${workspaceId}: entity permission scope declaration ${classifyEntityPermissionScopeDeclaration(declaration)}${
        declaration.status === 'declared'
          ? ` (${declaration.declaration.registries.length} registries, ${declaration.declaration.anchors.length} anchors, ${declaration.declaration.bindings.length} bindings)`
          : ''
      }`,
    );
  }
}
