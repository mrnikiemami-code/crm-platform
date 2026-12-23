import { InjectDataSource } from '@nestjs/typeorm';

import { Command } from 'nest-commander';
import { DataSource, IsNull } from 'typeorm';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { KeyValuePairEntity } from 'src/engine/core-modules/key-value-pair/key-value-pair.entity';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';
import { ENTITY_PERMISSION_SCOPE_DECLARATION_KEY } from 'src/engine/twenty-orm/entity-permission-scope/constants/entity-permission-scope-declaration-key.constant';
import { parseEntityPermissionScopeDeclaration } from 'src/engine/twenty-orm/entity-permission-scope/utils/parse-entity-permission-scope-declaration.util';
import { classifyEntityPermissionScopeDeclaration } from 'src/engine/twenty-orm/record-access/utils/classify-entity-permission-scope-declaration.util';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';

// Only a declaration with no active entry is removed; an active or malformed
// one keeps denying ordinary custom objects and must be migrated by hand
@RegisteredWorkspaceCommand('2.42.0', 1798032600002)
@Command({
  name: 'upgrade:2-42:remove-retired-entity-permission-scope-declaration',
  description:
    'Remove the entity permission scope declaration when none of its entries is active',
})
export class RemoveRetiredEntityPermissionScopeDeclarationCommand extends ProvisionedWorkspaceCommandRunner {
  constructor(
    protected readonly workspaceIteratorService: WorkspaceIteratorService,
    @InjectDataSource()
    private readonly coreDataSource: DataSource,
    private readonly workspaceCacheService: WorkspaceCacheService,
  ) {
    super(workspaceIteratorService);
  }

  override async runOnWorkspace({
    workspaceId,
    options,
  }: RunOnWorkspaceArgs): Promise<void> {
    const isDryRun = options.dryRun ?? false;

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

    const classification = classifyEntityPermissionScopeDeclaration(
      parseEntityPermissionScopeDeclaration(rows),
    );

    if (classification === 'absent') {
      return;
    }

    if (classification !== 'empty') {
      throw new Error(
        `Entity permission scope declaration of workspace ${workspaceId} is ${classification}; migrate it to a record access policy before removing it`,
      );
    }

    this.logger.log(
      `${isDryRun ? '[DRY RUN] ' : ''}Removing retired entity permission scope declaration for workspace ${workspaceId}`,
    );

    if (isDryRun) {
      return;
    }

    await this.coreDataSource
      .getRepository(KeyValuePairEntity)
      .delete(rows.map((row) => row.id));

    await this.workspaceCacheService.invalidateAndRecompute(workspaceId, [
      'entityPermissionScopeDeclaration',
    ]);
  }
}
