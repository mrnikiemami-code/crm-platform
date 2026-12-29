import { msg } from '@lingui/core/macro';
import { withSourceMessage } from '@/platform/i18n/with-source-message';

import { type FaqQuestion } from './faq.data';

export const BECOME_PARTNER_FAQ_QUESTIONS: readonly FaqQuestion[] = [
  {
    question: msg`How do I apply?`,
    answer: withSourceMessage(
      msg`Click Become a partner and complete the short application: who you are, what you cover, and one delivered CRM project with proof.`,
      `Click Become a partner and complete the short application: who you are, what you cover, and one delivered CRM project with proof.`,
    ),
  },
  {
    question: msg`What are the requirements?`,
    answer: withSourceMessage(
      msg`At least one shipped CRM implementation — customer or internal — with a link that shows the work. Solo freelancers and agencies both qualify.`,
      `At least one shipped CRM implementation — customer or internal — with a link that shows the work. Solo freelancers and agencies both qualify.`,
    ),
  },
  {
    question: msg`What do I get as a partner?`,
    answer: withSourceMessage(
      msg`The application requests information for a directory profile and relevant client briefs.`,
      `The application requests information for a directory profile and relevant client briefs.`,
    ),
  },
  {
    question: msg`How do client briefs reach me?`,
    answer: withSourceMessage(
      msg`Buyers submit a project brief with scope, timeline, and budget. The brief provides information for identifying relevant partners.`,
      `Buyers submit a project brief with scope, timeline, and budget. The brief provides information for identifying relevant partners.`,
    ),
  },
  {
    question: msg`Does it cost anything?`,
    answer: withSourceMessage(
      msg`Confirm the current program terms, including any fees, before applying.`,
      `Confirm the current program terms, including any fees, before applying.`,
    ),
  },
  {
    question: withSourceMessage(msg`What information is reviewed?`, `What information is reviewed?`),
    answer: withSourceMessage(
      msg`The application requests information about past implementations, technical experience and project evidence.`,
      `The application requests information about past implementations, technical experience and project evidence.`,
    ),
  },
];
