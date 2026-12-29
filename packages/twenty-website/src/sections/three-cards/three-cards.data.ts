import { type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { withSourceMessage } from '@/platform/i18n/with-source-message';

// Identifies which halftone model fills the card's stage.
export type IllustrationId =
  | 'diamond'
  | 'eye'
  | 'flash'
  | 'lock'
  | 'singleScreen'
  | 'speed';

// Attribution and its case-study link only render when present — the
// product cards carry neither.
export type IllustrationCardRecord = {
  attribution?: { role: MessageDescriptor; company: MessageDescriptor };
  body: MessageDescriptor;
  caseStudySlug?: string;
  heading: MessageDescriptor;
  illustration: IllustrationId;
};

export const ILLUSTRATION_CARDS: readonly IllustrationCardRecord[] = [
  {
    heading: msg`Production grade quality`,
    body: withSourceMessage(
      msg`In an upstream reference project, W3villa used a CRM framework for the data model, permissions, authentication, and workflow engine they would otherwise have rebuilt themselves.`,
      `In an upstream reference project, W3villa used a CRM framework for the data model, permissions, authentication, and workflow engine they would otherwise have rebuilt themselves.`,
    ),
    attribution: {
      role: msg`VP of Engineering`,
      company: msg`W3villa Technologies`,
    },
    illustration: 'diamond',
    caseStudySlug: 'w3villa',
  },
  {
    heading: msg`AI for rapid iterations`,
    body: withSourceMessage(
      msg`In an upstream reference project, Alternative Partners used agentic AI to compress what would typically be weeks of Salesforce migration work into something a single person could oversee.`,
      `In an upstream reference project, Alternative Partners used agentic AI to compress what would typically be weeks of Salesforce migration work into something a single person could oversee.`,
    ),
    attribution: {
      role: msg`Principal and Founder`,
      company: msg`Alternative Partners`,
    },
    illustration: 'flash',
    caseStudySlug: 'alternative-partners',
  },
  {
    heading: msg`Control without drag`,
    body: withSourceMessage(
      msg`An upstream reference project describes AC&T moving to a self-hosted CRM instance.`,
      `An upstream reference project describes AC&T moving to a self-hosted CRM instance.`,
    ),
    attribution: {
      role: msg`CRM Engineer`,
      company: msg`AC&T Education Migration`,
    },
    illustration: 'lock',
    caseStudySlug: 'act-education',
  },
];
