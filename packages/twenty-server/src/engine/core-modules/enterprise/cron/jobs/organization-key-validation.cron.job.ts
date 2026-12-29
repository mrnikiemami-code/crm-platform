/* @license Enterprise */

import { Injectable } from '@nestjs/common';

import { Process } from 'src/engine/core-modules/message-queue/decorators/process.decorator';
import { Processor } from 'src/engine/core-modules/message-queue/decorators/processor.decorator';
import { MessageQueue } from 'src/engine/core-modules/message-queue/message-queue.constants';

@Injectable()
@Processor(MessageQueue.cronQueue)
export class EnterpriseKeyValidationCronJob {
  // Existing queues may still deliver jobs registered by an older release.
  // Acknowledge them without loading keys, counting users or sending telemetry.
  @Process(EnterpriseKeyValidationCronJob.name)
  async handle(): Promise<void> {
    return;
  }
}
