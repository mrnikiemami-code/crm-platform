import { msg } from '@lingui/core/macro';
import { withSourceMessage } from '@/platform/i18n/with-source-message';

import { type FaqQuestion } from './faq.data';

export const PARTNER_FAQ_QUESTIONS: readonly FaqQuestion[] = [
  {
    question: msg`How does matching work?`,
    answer: withSourceMessage(
      msg`Share a short brief on your project, timeline, and budget. The brief helps identify relevant implementation services.`,
      `Share a short brief on your project, timeline, and budget. The brief helps identify relevant implementation services.`,
    ),
  },
  {
    question: msg`What do partners charge?`,
    answer: msg`Rates vary by partner and scope. Each partner profile lists their published rates, and you can compare before booking a call.`,
  },
  {
    question: msg`How are partners vetted?`,
    answer: withSourceMessage(
      msg`Review each partner’s published experience, portfolio and references. Confirm qualifications directly before engaging.`,
      `Review each partner’s published experience, portfolio and references. Confirm qualifications directly before engaging.`,
    ),
  },
  {
    question: msg`Can a partner run my migration?`,
    answer: withSourceMessage(
      msg`Discuss source systems, data mapping and cutover responsibilities with your chosen partner.`,
      `Discuss source systems, data mapping and cutover responsibilities with your chosen partner.`,
    ),
  },
  {
    question: msg`Do partners support self-hosting?`,
    answer: withSourceMessage(
      msg`Yes. Some partners specialise in deploying, upgrading, and operating self-hosted CRM instances on your own infrastructure.`,
      `Yes. Some partners specialise in deploying, upgrading, and operating self-hosted CRM instances on your own infrastructure.`,
    ),
  },
  {
    question: msg`How do I become a partner?`,
    answer: withSourceMessage(
      msg`Agencies and freelancers apply through the CRM partner application page, which lists the requirements and carries the application form.`,
      `Agencies and freelancers apply through the CRM partner application page, which lists the requirements and carries the application form.`,
    ),
  },
];
