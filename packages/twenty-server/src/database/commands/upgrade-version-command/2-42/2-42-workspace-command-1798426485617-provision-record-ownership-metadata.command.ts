import { Command, Option } from 'nest-commander';

import {
  type ProvisionedWorkspaceCommandOptions,
  ProvisionedWorkspaceCommandRunner,
} from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { ApplicationService } from 'src/engine/core-modules/application/application.service';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';
import { RecordOwnershipMetadataProvisioningService } from 'src/engine/workspace-manager/workspace-migration/services/record-ownership-metadata-provisioning.service';

type ProvisionRecordOwnershipMetadataOptions =
  ProvisionedWorkspaceCommandOptions & { down?: boolean };

@RegisteredWorkspaceCommand('2.42.0', 1798426485617)
@Command({
  name: 'upgrade:2-42:provision-record-ownership-metadata',
  description:
    'Provision ownership fields on eligible existing workspace objects without replacing individual owners',
})
export class ProvisionRecordOwnershipMetadataCommand extends ProvisionedWorkspaceCommandRunner<ProvisionRecordOwnershipMetadataOptions> {
  constructor(
    protected readonly workspaceIteratorService: WorkspaceIteratorService,
    private readonly applicationService: ApplicationService,
    private readonly recordOwnershipMetadataProvisioningService: RecordOwnershipMetadataProvisioningService,
  ) {
    super(workspaceIteratorService);
  }

  @Option({
    flags: '--down',
    description:
      'Retain provisioned ownership fields and their data during rollback',
  })
  parseDown(): boolean {
    return true;
  }

  override async runOnWorkspace({
    workspaceId,
    options,
  }: RunOnWorkspaceArgs<ProvisionRecordOwnershipMetadataOptions>): Promise<void> {
    if (options.down) {
      this.down(workspaceId);

      return;
    }

    await this.up(workspaceId, options.dryRun);
  }

  private async up(workspaceId: string, dryRun?: boolean): Promise<void> {
    const { workspaceCustomFlatApplication } =
      await this.applicationService.findWorkspaceTwentyStandardAndCustomApplicationOrThrow(
        { workspaceId },
      );

    await this.recordOwnershipMetadataProvisioningService.provisionExistingObjects(
      {
        workspaceId,
        workspaceCustomApplicationUniversalIdentifier:
          workspaceCustomFlatApplication.universalIdentifier,
        dryRun,
      },
    );
  }

  private down(workspaceId: string): void {
    // Dropping the fields could lose assignments or invalidate existing rules.
    this.logger.log(
      `Retaining record ownership metadata and data in workspace ${workspaceId}`,
    );
  }
}
