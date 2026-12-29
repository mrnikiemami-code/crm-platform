import { msg } from '@lingui/core/macro';
import { withSourceMessage } from '@/platform/i18n/with-source-message';

import { BecomePartnerButton } from '@/partner-application';
import { getServerI18n } from '@/platform/i18n/get-server-i18n';
import { Signoff } from '@/ui';

export function PartnerSignoff() {
  const i18n = getServerI18n();

  return (
    <Signoff
      body={i18n._(
        withSourceMessage(msg`Include evidence of a delivered CRM project when submitting your application.`, `Include evidence of a delivered CRM project when submitting your application.`),
      )}
      heading={i18n._(withSourceMessage(msg`Ready to grow *with CRM?*`, `Ready to grow *with CRM?*`))}
      scheme="light"
    >
      <BecomePartnerButton label={msg`Become a partner`} />
    </Signoff>
  );
}
