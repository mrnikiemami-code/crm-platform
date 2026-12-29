import { msg } from '@lingui/core/macro';

import { getServerI18n } from '@/platform/i18n/get-server-i18n';
import { getWebsiteShellConfig } from '@/platform/website-shell-config';
import { Button, Signoff } from '@/ui';

export function WhyTwentySignoff() {
  const i18n = getServerI18n();
  const { appWelcome } = getWebsiteShellConfig();

  return (
    <Signoff
      body={i18n._(msg`Open-source, AI-ready, and yours to shape.`)}
      crosshairSide="left"
      heading={i18n._(msg`Build a CRM your competitors *can't buy.*`)}
      scheme="dark"
    >
      {appWelcome !== undefined && (
        <Button
          href={appWelcome}
          label={i18n._(msg`Get started`)}
        />
      )}
    </Signoff>
  );
}
