import { type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { withSourceMessage } from '@/platform/i18n/with-source-message';

// Which halftone model fills the card's stage when the visual-runtime
// wave lands (target / spaceship / money GLBs).
export type HelpedVisualId = 'target' | 'spaceship' | 'money';

export type HelpedCardRecord = {
  body: MessageDescriptor;
  heading: MessageDescriptor;
  href: string;
  illustration: HelpedVisualId;
  wordmark: string;
};

export const HELPED_CARDS: readonly HelpedCardRecord[] = [
  {
    wordmark: 'W3villa',
    heading: withSourceMessage(msg`Build an application`, `Build an application`),
    body: withSourceMessage(
      msg`W3villa built W3Grads for AI mock interviews at scale, with the upstream CRM as the operational backbone.`,
      `W3villa built W3Grads for AI mock interviews at scale, with the upstream CRM as the operational backbone.`,
    ),
    illustration: 'target',
    href: '/customers/w3villa',
  },
  {
    wordmark: 'AC&T',
    heading: msg`Own your CRM end to end`,
    body: withSourceMessage(
      msg`AC&T replaced a shuttered vendor CRM with a self-hosted upstream CRM, as documented in the original case study.`,
      `AC&T replaced a shuttered vendor CRM with a self-hosted upstream CRM, as documented in the original case study.`,
    ),
    illustration: 'spaceship',
    href: '/customers/act-education',
  },
  {
    wordmark: 'NetZero',
    heading: msg`Grow with a flexible foundation`,
    body: withSourceMessage(
      msg`NetZero runs a modular upstream CRM setup across carbon credits, ag products, and industrial systems.`,
      `NetZero runs a modular upstream CRM setup across carbon credits, ag products, and industrial systems.`,
    ),
    illustration: 'money',
    href: '/customers/netzero',
  },
];
