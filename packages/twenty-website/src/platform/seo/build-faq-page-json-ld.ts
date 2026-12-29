import { type I18n } from '@lingui/core';
import { type MessageDescriptor } from '@lingui/core';

type FaqEntry = { question: MessageDescriptor; answer: MessageDescriptor };

// FAQ marketing claims and certification copy still need owner review.
// Do not publish legacy claims as machine-readable assertions in the meantime.
export const buildFaqPageJsonLd = (
  _i18n: I18n,
  _questions: readonly FaqEntry[],
): Record<string, unknown> | null => null;
