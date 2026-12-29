/* @license Enterprise */

import { Command, CommandRunner } from 'nest-commander';

// Keep the existing deployment command callable without scheduling a job.
@Command({
  name: 'cron:enterprise-key-validation',
  description: 'Remote Enterprise checks are disabled in this distribution',
})
export class EnterpriseKeyValidationCronCommand extends CommandRunner {
  async run(): Promise<void> {
    return;
  }
}
