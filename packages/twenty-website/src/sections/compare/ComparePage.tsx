import { msg } from '@lingui/core/macro';
import { withSourceMessage } from '@/platform/i18n/with-source-message';
import { styled } from '@linaria/react';

import { getServerI18n } from '@/platform/i18n/get-server-i18n';
import { getWebsiteShellConfig } from '@/platform/website-shell-config';
import { GRADIENT, mediaUp, spacing } from '@/tokens';
import {
  Body,
  Button,
  EngagementBand,
  Eyebrow,
  Heading,
  HeadingPair,
  SectionShell,
} from '@/ui';

import { CompareCostTable } from './CompareCostTable';
import { CompareReceipt } from './CompareReceipt';
import { type CompetitorComparison } from './compare-data';

const GradientBackdrop = styled.div`
  background: ${GRADIENT.heroGlow};
  inset: 0 -20%;
  position: absolute;
`;

const HeroStack = styled.div`
  align-items: center;
  display: flex;
  flex-direction: column;
  margin-inline: auto;
  text-align: center;
  width: 100%;
`;

const HeadingMeasure = styled.div`
  white-space: pre-line;

  ${mediaUp('md')} {
    max-width: 720px;
  }
`;

const IntroMeasure = styled.div`
  white-space: pre-line;

  ${mediaUp('md')} {
    max-width: 560px;
  }
`;

const CtaRow = styled.div`
  display: flex;
  gap: ${spacing(3)};
  justify-content: center;
  margin-top: ${spacing(8)};
`;

const SectionHeading = styled.div`
  margin-bottom: ${spacing(8)};
  text-align: center;
`;

export function ComparePage({
  comparison,
}: {
  comparison: CompetitorComparison;
}) {
  const i18n = getServerI18n();
  const { appWelcome } = getWebsiteShellConfig();

  return (
    <>
      <SectionShell
        background={<GradientBackdrop />}
        rhythm="hero"
        scheme="muted"
      >
        <HeroStack>
          <HeadingPair>
            <Eyebrow>{i18n._(comparison.eyebrow)}</Eyebrow>
            <HeadingMeasure>
              <Heading as="h1" size="lg" weight="light">
                {i18n._(comparison.heading)}
              </Heading>
            </HeadingMeasure>
            <IntroMeasure>
              <Body muted size="sm">
                {i18n._(comparison.intro)}
                {' '}
                {i18n._(withSourceMessage(msg`Historical reference figures only, not current CRM or competitor offers. Confirm current prices and features independently.`, `Historical reference figures only, not current CRM or competitor offers. Confirm current prices and features independently.`))}
              </Body>
            </IntroMeasure>
          </HeadingPair>
          <CtaRow>
            {appWelcome !== undefined && (
              <Button
                href={appWelcome}
                label={i18n._(msg`Get started`)}
                variant="filled"
              />
            )}
            <Button
              href="/pricing"
              label={i18n._(withSourceMessage(msg`Explore plan options`, `Explore plan options`))}
              variant="outlined"
            />
          </CtaRow>
        </HeroStack>
      </SectionShell>

      <SectionShell rhythm="section" scheme="dark">
        <SectionHeading>
          <Heading as="h2" size="sm" weight="light">
            {i18n._(comparison.tableTitle)}
          </Heading>
        </SectionHeading>
        <CompareCostTable comparison={comparison} />
      </SectionShell>

      <SectionShell rhythm="section" scheme="muted">
        <SectionHeading>
          <Heading as="h2" size="sm" weight="light">
            {i18n._(msg`The bill, side by side`)}
          </Heading>
        </SectionHeading>
        <CompareReceipt comparison={comparison} />
      </SectionShell>

      <EngagementBand
        actions={
          appWelcome !== undefined ? (
            <Button
              href={appWelcome}
              label={i18n._(msg`Get started`)}
              variant="filled"
            />
          ) : undefined
        }
        body={i18n._(comparison.migrationLine)}
        heading={i18n._(msg`Run the comparison on your own data`)}
      />
    </>
  );
}
