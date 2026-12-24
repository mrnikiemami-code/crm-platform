import { Command } from 'nest-commander';
import { isDefined } from 'twenty-shared/utils';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { type WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';

// rows that already carry a decided state are never touched again, so a rerun
// keeps an explicitly cleared or active policy exactly as it is
@RegisteredWorkspaceCommand('2.42.0', 1798032600004)
@Command({
  name: 'upgrade:2-42:backfill-record-access-policy-state',
  description:
    'Backfill recordAccessPolicyState on existing objectPermission rows',
})
export class BackfillRecordAccessPolicyStateCommand extends ProvisionedWorkspaceCommandRunner {
  constructor(
    protected readonly workspaceIteratorService: WorkspaceIteratorService,
  ) {
    super(workspaceIteratorService);
  }

  override async runOnWorkspace({
    workspaceId,
    dataSource,
    options,
  }: RunOnWorkspaceArgs): Promise<void> {
    if (!isDefined(dataSource)) {
      this.logger.warn(
        `No data source for workspace ${workspaceId}, skipping recordAccessPolicyState backfill`,
      );

      return;
    }

    if (options.dryRun ?? false) {
      const [{ count }] = await dataSource.query(
        `SELECT count(*)::int AS count
         FROM core."objectPermission"
         WHERE "workspaceId" = $1
           AND "recordAccessPolicyState" IS NULL`,
        [workspaceId],
      );

      this.logger.log(
        `[DRY RUN] ${count} objectPermission row(s) would get a recordAccessPolicyState in workspace ${workspaceId}`,
      );
      return;
    }

    const activeResult = await dataSource.query(
      `UPDATE core."objectPermission"
       SET "recordAccessPolicyState" = 'active'
       WHERE "workspaceId" = $1
         AND "recordAccessPolicyState" IS NULL
         AND "recordAccessPolicy" IS NOT NULL`,
      [workspaceId],
    );
    const neverDefinedResult = await dataSource.query(
      `UPDATE core."objectPermission"
       SET "recordAccessPolicyState" = 'never_defined'
       WHERE "workspaceId" = $1
         AND "recordAccessPolicyState" IS NULL
         AND "recordAccessPolicy" IS NULL`,
      [workspaceId],
    );

    this.logger.log(
      `Backfilled recordAccessPolicyState in workspace ${workspaceId}: ${activeResult[1] ?? 0} active, ${neverDefinedResult[1] ?? 0} never_defined`,
    );
  }
}
