import { styled } from '@linaria/react';
import { msg } from '@lingui/core/macro';
import { withSourceMessage } from '@/platform/i18n/with-source-message';
import { getServerI18n } from '@/platform/i18n/get-server-i18n';

import { buildSchemeContext } from '@/tokens';
import { NotchedCardShape, SectionShell } from '@/ui';

import { PartnerTestimonialsCarousel } from './PartnerTestimonialsCarousel';
import { PARTNER_TESTIMONIALS } from './partner-testimonials.data';

// A dark notched panel on a light section: the black card fills the section and
// its notch reveals the white surface behind it (seamless with the white
// section above). The carousel sits on the card, so it adopts the dark scheme
// — its text, divider, and nav resolve to light inks while the section stays
// white through the notch.
const DarkPanel = styled.div`
  ${buildSchemeContext('dark')}
`;

export function PartnerTestimonials() {
  const i18n = getServerI18n();
  return (
    <SectionShell
      background={<NotchedCardShape cardScheme="dark" />}
      fullBleedBackground
      rhythm="spacious"
      scheme="light"
    >
      <DarkPanel>
        <p>{i18n._(withSourceMessage(msg`Historical upstream partner testimonials — not endorsements of this CRM.`, `Historical upstream partner testimonials — not endorsements of this CRM.`))}</p>
        <PartnerTestimonialsCarousel testimonials={PARTNER_TESTIMONIALS} />
      </DarkPanel>
    </SectionShell>
  );
}
