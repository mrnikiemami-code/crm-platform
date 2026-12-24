import { type DataSource, type QueryRunner } from 'typeorm';

import { ADD_RECORD_ACCESS_POLICY_STATE_TO_OBJECT_PERMISSION_UPGRADE_COMMAND_NAME } from 'src/database/commands/upgrade-version-command/2-42/add-record-access-policy-state-to-object-permission-upgrade-command-name.constant';
import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { type SlowInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/slow-instance-command.interface';

const WORKSPACE_BACKFILL_NAME =
  '2.42.0_BackfillRecordAccessPolicyStateCommand_1798032600004';

@RegisteredInstanceCommand('2.42.0', 1798148364935, { type: 'slow' })
export class FinalizeRecordAccessPolicyStateSlowInstanceCommand implements SlowInstanceCommand {
  async runDataMigration(dataSource: DataSource): Promise<void> {
    await dataSource.transaction(async (manager) => {
      // Only pre-column rows in workspaces with a real introduction receipt
      // and no backfill attempt can be classified as legacy native access.
      const [{ count }]: [{ count: string }] = await manager.query(
        `SELECT count(*) AS count
         FROM core."objectPermission" permission
         WHERE permission."recordAccessPolicyState" IS NULL
           AND permission."recordAccessPolicy" IS NULL
           AND (
             NOT EXISTS (
               SELECT 1 FROM core."upgradeMigration" receipt
               WHERE receipt."workspaceId" = permission."workspaceId"
                 AND receipt.name = $1
                 AND receipt.status = 'completed'
                 AND NOT receipt."isInitial"
                 AND permission."createdAt" <= receipt."createdAt"
             ) OR EXISTS (
               SELECT 1 FROM core."upgradeMigration" receipt
               WHERE receipt."workspaceId" = permission."workspaceId"
                 AND receipt.name = $2
             )
           )`,
        [
          ADD_RECORD_ACCESS_POLICY_STATE_TO_OBJECT_PERMISSION_UPGRADE_COMMAND_NAME,
          WORKSPACE_BACKFILL_NAME,
        ],
      );

      if (count !== '0') {
        throw new Error(
          `Cannot finalize record access policy state: ${count} ambiguous SQL-null policy row(s)`,
        );
      }

      await manager.query(
        `UPDATE core."objectPermission"
         SET "recordAccessPolicyState" = CASE
           WHEN "recordAccessPolicy" IS NULL THEN 'never_defined'
           ELSE 'active'
         END
         WHERE "recordAccessPolicyState" IS NULL`,
      );
    });
  }

  async up(queryRunner: QueryRunner): Promise<void> {
    const [{ count }]: [{ count: string }] = await queryRunner.query(
      `SELECT count(*) AS count FROM core."objectPermission"
       WHERE "recordAccessPolicyState" IS NULL`,
    );

    if (count !== '0') {
      throw new Error(
        `Cannot enforce record access policy state: ${count} unclassified row(s)`,
      );
    }

    await queryRunner.query(
      `ALTER TABLE core."objectPermission"
       ALTER COLUMN "recordAccessPolicyState" SET DEFAULT 'never_defined',
       ALTER COLUMN "recordAccessPolicyState" SET NOT NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE core."objectPermission"
       ALTER COLUMN "recordAccessPolicyState" DROP DEFAULT,
       ALTER COLUMN "recordAccessPolicyState" DROP NOT NULL`,
    );
  }
}
