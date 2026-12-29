import assert from 'node:assert/strict';
import { setupI18n } from '@lingui/core';
import { I18nProvider, Trans } from '@lingui/react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { generateMessageId } from 'twenty-shared/i18n';
import { getLocaleTextDirection } from 'twenty-shared/translations';

import { messages as frontEn } from '../packages/twenty-front/src/locales/generated/en';
import { messages as frontFa } from '../packages/twenty-front/src/locales/generated/fa-IR';
import { createI18nInstance } from '../packages/twenty-website/src/platform/i18n/create-i18n-instance';
import { WEBSITE_LOCALE_LIST } from '../packages/twenty-website/src/platform/i18n/website-locale-list';

const source = 'The PDF contains the provider signature specified in the agreement and is executed with your legal entity and authorized signatory.';
const id = generateMessageId(source);
const front = setupI18n();
front.load('en', frontEn);
front.load('fa-IR', frontFa);
for (const locale of ['en', 'fa-IR', 'en'] as const) {
  front.activate(locale);
  const html = renderToStaticMarkup(createElement(I18nProvider, { i18n: front },
    createElement('div', { dir: getLocaleTextDirection(locale) }, createElement(Trans, { id }))));
  if (locale === 'fa-IR') {
    assert.ok(html.includes('امضای ارائه‌دهنده'));
    assert.ok(html.includes('dir="rtl"'));
  } else {
    assert.ok(html.includes(source));
    assert.ok(html.includes('dir="ltr"'));
  }
  console.log('PASS front Lingui render and locale activation: ' + locale);
}
const nav = generateMessageId('Social media');
for (const locale of WEBSITE_LOCALE_LIST) {
  const i18n = createI18nInstance(locale);
  const value = i18n._(nav);
  assert.equal(i18n.locale, locale);
  assert.ok(value && value !== nav, 'missing website message: ' + locale);
  if (locale === 'fr') assert.equal(value, 'Réseaux sociaux');
  if (locale === 'en') assert.equal(value, 'Social media');
}
assert.equal(createI18nInstance('en')._(nav), 'Social media');
assert.equal(createI18nInstance('fr')._(nav), 'Réseaux sociaux');
assert.equal(createI18nInstance('en')._(nav), 'Social media');
console.log('PASS website locale factory: ' + WEBSITE_LOCALE_LIST.length + ' locales and EN/FR/EN switch');
