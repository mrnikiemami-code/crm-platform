import { msg } from '@lingui/core/macro';

import { withSourceMessage } from '@/platform/i18n/with-source-message';

import { TalkToUsButton } from '@/contact-cal';
import { getServerI18n } from '@/platform/i18n/get-server-i18n';
import { getWebsiteShellConfig } from '@/platform/website-shell-config';
import { Button, Signoff } from '@/ui';

export function CustomersCaseStudySignoff() {
  const i18n = getServerI18n();
  const { appWelcome } = getWebsiteShellConfig();

  return (
    <Signoff
      body={i18n._(
        withSourceMessage(msg`Start building a CRM that fits your team.`, "Start building a CRM that fits your team."),
      )}
      heading={i18n._(withSourceMessage(msg`Ready to grow *with your CRM?*`, "Ready to grow *with your CRM?*"))}
      scheme="muted"
    >
      {appWelcome !== undefined && (
        <Button
          href={appWelcome}
          label={i18n._(msg`Get started`)}
        />
      )}
      <TalkToUsButton label={msg`Talk to us`} variant="outlined" />
    </Signoff>
  );
}
