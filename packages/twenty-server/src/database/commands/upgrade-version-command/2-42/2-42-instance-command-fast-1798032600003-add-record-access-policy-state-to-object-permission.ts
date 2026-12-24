import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { type FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

// nullable on purpose: rows created before the backfill stay NULL and are
// distinguishable from a state this version has already decided
@RegisteredInstanceCommand('2.42.0', 1798032600003)
export class AddRecordAccessPolicyStateToObjectPermissionFastInstanceCommand implements FastInstanceCommand {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "core"."objectPermission" ADD COLUMN IF NOT EXISTS "recordAccessPolicyState" varchar(32)',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "core"."objectPermission" DROP COLUMN IF EXISTS "recordAccessPolicyState"',
    );
  }
}
