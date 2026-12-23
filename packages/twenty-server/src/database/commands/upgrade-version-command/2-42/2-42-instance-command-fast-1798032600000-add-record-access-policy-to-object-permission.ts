import { type QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { type FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.42.0', 1798032600000)
export class AddRecordAccessPolicyToObjectPermissionFastInstanceCommand implements FastInstanceCommand {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "core"."objectPermission" ADD COLUMN IF NOT EXISTS "recordAccessPolicy" jsonb',
    );
    await queryRunner.query(
      'ALTER TABLE "core"."objectPermission" ADD COLUMN IF NOT EXISTS "inheritsObjectPermissionsFrom" uuid array',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "core"."objectPermission" DROP COLUMN IF EXISTS "inheritsObjectPermissionsFrom"',
    );
    await queryRunner.query(
      'ALTER TABLE "core"."objectPermission" DROP COLUMN IF EXISTS "recordAccessPolicy"',
    );
  }
}
