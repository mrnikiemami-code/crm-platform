import { AddRecordAccessPolicyStateToObjectPermissionFastInstanceCommand } from 'src/database/commands/upgrade-version-command/2-42/2-42-instance-command-fast-1798032600003-add-record-access-policy-state-to-object-permission';
import { FinalizeRecordAccessPolicyStateSlowInstanceCommand } from 'src/database/commands/upgrade-version-command/2-42/2-42-instance-command-slow-1798148364935-finalize-record-access-policy-state';
import { BackfillRecordAccessPolicyStateCommand } from 'src/database/commands/upgrade-version-command/2-42/2-42-workspace-command-1798032600004-backfill-record-access-policy-state.command';
import { INSTANCE_COMMANDS } from 'src/database/commands/upgrade-version-command/instance-commands.constant';
import { UpgradeCommandRegistryService } from 'src/engine/core-modules/upgrade/services/upgrade-command-registry.service';
import { UpgradeSequenceReaderService } from 'src/engine/core-modules/upgrade/services/upgrade-sequence-reader.service';

it('orders the record-access finalizer after the marker column and before workspace backfill', () => {
  expect(INSTANCE_COMMANDS).toContain(
    FinalizeRecordAccessPolicyStateSlowInstanceCommand,
  );
  const commands = [
    new BackfillRecordAccessPolicyStateCommand({} as never),
    new FinalizeRecordAccessPolicyStateSlowInstanceCommand(),
    new AddRecordAccessPolicyStateToObjectPermissionFastInstanceCommand(),
  ];
  const registry = new UpgradeCommandRegistryService({
    getProviders: () =>
      commands.map((instance) => ({
        instance,
        metatype: instance.constructor,
      })),
  } as never);
  registry.onModuleInit();
  const reader = new UpgradeSequenceReaderService(registry);
  const sequence = reader.getUpgradeSequence();

  expect(sequence.map(({ kind }) => kind)).toEqual([
    'fast-instance',
    'slow-instance',
    'workspace',
  ]);
  expect(sequence.map(({ command }) => command)).toEqual(
    [...commands].reverse(),
  );
  expect(reader.getUpgradeStepNames({ 'slow-instance': true })).toEqual([
    sequence[1].name,
  ]);
});
