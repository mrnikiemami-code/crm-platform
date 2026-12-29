'use client';

import { msg } from '@lingui/core/macro';
import { withSourceMessage } from '@/platform/i18n/with-source-message';
import { useLingui } from '@lingui/react';
import { type ReactNode } from 'react';

import { EngagementBand } from '@/ui';

export function MarketplaceBriefPrompt({ cta }: { cta: ReactNode }) {
  const { i18n } = useLingui();

  return (
    <EngagementBand
      rhythm="section"
      heading={i18n._(msg`Didn't find the *right partner*?`)}
      body={i18n._(
        withSourceMessage(msg`Tell us what you need to request an implementation partner.`, `Tell us what you need to request an implementation partner.`),
      )}
      actions={cta}
    />
  );
}
