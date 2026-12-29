import { type I18n } from '@lingui/core';
import { type MessageDescriptor } from '@lingui/core';

type FaqEntry = { question: MessageDescriptor; answer: MessageDescriptor };

// Use the same reviewed and translated FAQ as the visible page.
export const buildFaqPageJsonLd = (
  i18n: I18n,
  questions: readonly FaqEntry[],
): Record<string, unknown> | null => {
  if (questions.length === 0) return null;

  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: questions.map(({ question, answer }) => ({
      '@type': 'Question',
      name: i18n._(question),
      acceptedAnswer: {
        '@type': 'Answer',
        text: i18n._(answer),
      },
    })),
  };
};
