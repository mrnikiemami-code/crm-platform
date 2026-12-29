import { type JSX } from 'react';
import { I18nProvider } from '@lingui/react';
import { Container, Html } from 'react-email';

import { BaseHead } from 'src/components/BaseHead';
import { Footer } from 'src/components/Footer';
import { Logo } from 'src/components/Logo';
import { createI18nInstance } from 'src/utils/i18n.utils';
import { getLocaleTextDirection, type APP_LOCALES } from 'twenty-shared/translations';

type BaseEmailProps = {
  children: JSX.Element | JSX.Element[] | string;
  width?: number;
  locale: keyof typeof APP_LOCALES;
  /** Published installation origin used to build absolute Help footer links. */
  serverUrl?: string;
};

export const BaseEmail = ({
  children,
  width,
  locale,
  serverUrl,
}: BaseEmailProps) => {
  const i18nInstance = createI18nInstance(locale);

  return (
    <I18nProvider i18n={i18nInstance}>
      <Html lang={locale} dir={getLocaleTextDirection(locale)}>
        <BaseHead />
        <Container width={width || 290}>
          <Logo />
          {children}
          <Footer i18n={i18nInstance} serverUrl={serverUrl} />
        </Container>
      </Html>
    </I18nProvider>
  );
};
