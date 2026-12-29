import { type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { withSourceMessage } from '@/platform/i18n/with-source-message';

export type StepperStep = {
  body: MessageDescriptor;
  heading: MessageDescriptor;
};

export const STEPPER_STEPS: readonly StepperStep[] = [
  {
    heading: msg`Begin with production-grade *building blocks*`,
    body: msg`Compose your CRM and internal apps with a single extensibility toolkit. Data model, layout, and automation.`,
  },
  {
    heading: msg`Continue iteration *without friction*`,
    body: msg`Enjoy unlimited customization using the AI coding tools you already love. Adapt your CRM to fit the way your business grows and wins.`,
  },
  {
    heading: msg`Stay in control with our *open-source software*`,
    body: withSourceMessage(
      msg`Develop CRM extensions with local setup, real data and live testing.`,
      `Develop CRM extensions with local setup, real data and live testing.`,
    ),
  },
];
