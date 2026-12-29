import { setupI18n } from '@lingui/core';

import { buildFaqPageJsonLd } from './build-faq-page-json-ld';

describe('buildFaqPageJsonLd', () => {
  const question = { id: 'question', message: 'Can I self-host?' };
  const answer = { id: 'answer', message: 'Yes, when configured.' };
  const i18n = setupI18n({
    locale: 'en',
    messages: { en: { question: 'Can I self-host?', answer: 'Yes, when configured.' } },
  });

  it('publishes the same resolved messages as the visible FAQ', () => {
    expect(buildFaqPageJsonLd(i18n, [{ question, answer }])).toEqual({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: i18n._(question),
          acceptedAnswer: { '@type': 'Answer', text: i18n._(answer) },
        },
      ],
    });
  });

  it('omits an empty FAQ', () => {
    expect(buildFaqPageJsonLd(i18n, [])).toBeNull();
  });
});
