import { isNonEmptyString } from '@sniptt/guards';
import { Command, Option } from 'nest-commander';

import {
  ProvisionedWorkspaceCommandRunner,
  type ProvisionedWorkspaceCommandOptions,
} from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import {
  buildDependentOwnershipTransferSql,
  DEPENDENT_OWNERSHIP_TRIGGER_DEFINITIONS,
} from 'src/database/commands/upgrade-version-command/2-42/utils/build-dependent-ownership-transfer-sql.util';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';

type OwnershipTransferOptions = ProvisionedWorkspaceCommandOptions & {
  revert?: boolean;
};

@RegisteredWorkspaceCommand('2.42.0', 1798426485618)
@Command({
  name: 'upgrade:2-42:allow-explicit-record-ownership-transfer',
  description:
    'Allow validated ownership-only updates without changing customer links or reconciling existing records',
})
export class AllowExplicitRecordOwnershipTransferCommand extends ProvisionedWorkspaceCommandRunner<OwnershipTransferOptions> {
  constructor(
    protected readonly workspaceIteratorService: WorkspaceIteratorService,
  ) {
    super(workspaceIteratorService);
  }

  @Option({
    flags: '--revert',
    description: 'Restore strict legacy trigger functions without rewriting rows',
    required: false,
  })
  parseRevert(): boolean {
    return true;
  }

  override async runOnWorkspace({
    workspaceId,
    dataSource,
    options,
  }: RunOnWorkspaceArgs<OwnershipTransferOptions>): Promise<void> {
    if (!dataSource) {
      return;
    }

    const [workspace]: Array<{ databaseSchema: string | null }> =
      await dataSource.query(
        'SELECT "databaseSchema" FROM core."workspace" WHERE id = $1',
        [workspaceId],
      );

    if (!isNonEmptyString(workspace?.databaseSchema)) {
      return;
    }

    const schemaName = workspace.databaseSchema;
    const expected = DEPENDENT_OWNERSHIP_TRIGGER_DEFINITIONS;
    const triggers: Array<{
      table_name: string;
      trigger_name: string;
      enabled: boolean;
    }> =
      await dataSource.query(
        `SELECT c.relname AS table_name, t.tgname AS trigger_name,
                t.tgenabled IN ('O', 'A') AS enabled
           FROM pg_trigger t
           JOIN pg_class c ON c.oid = t.tgrelid
           JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = $1 AND NOT t.tgisinternal
            AND t.tgname = ANY($2::text[])`,
        [schemaName, expected.map(({ trigger }) => trigger)],
      );

    if (triggers.length === 0) {
      this.logger.log(
        `No legacy customer-owner triggers in ${schemaName}; skipping`,
      );

      return;
    }

    if (
      triggers.length !== expected.length ||
      !expected.every(({ table, trigger }) =>
        triggers.some(
          (row) =>
            row.table_name === table &&
            row.trigger_name === trigger &&
            row.enabled,
        ),
      )
    ) {
      throw new Error(`Incomplete legacy customer-owner triggers in ${schemaName}`);
    }

    if (options.dryRun) {
      this.logger.log(
        `[dry-run] would replace four customer-owner trigger functions in ${schemaName}`,
      );

      return;
    }

    await dataSource.transaction(async (manager) => {
      await manager.query(
        buildDependentOwnershipTransferSql(schemaName, options.revert),
      );
    });

    this.logger.log(
      `Updated four customer-owner trigger functions in ${schemaName}; no rows reconciled`,
    );
  }
}
