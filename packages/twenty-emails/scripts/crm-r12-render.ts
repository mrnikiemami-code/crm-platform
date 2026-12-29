import assert from 'node:assert/strict';
import { createElement } from 'react';
import { toPlainText } from 'react-email';

import { PasswordResetLinkEmail } from '../src/emails/password-reset-link.email';
import { PasswordUpdateNotifyEmail } from '../src/emails/password-update-notify.email';
import { SendEmailVerificationLinkEmail } from '../src/emails/send-email-verification-link.email';
import { SendInviteLinkEmail } from '../src/emails/send-invite-link.email';
import { SendApprovedAccessDomainValidation } from '../src/emails/validate-approved-access-domain.email';
import { renderEmail } from '../src/utils/render-email';

const origin = 'https://crm.example.invalid';
const link = origin + '/verify/synthetic-token';
const workspace = { name: 'R12 Workspace', logo: undefined };
const sender = { email: 'sender@example.invalid', firstName: 'Sam', lastName: 'Test' };

async function main() {
  for (const locale of ['en', 'fa-IR'] as const) {
    const shared = { link, locale, serverUrl: origin };
    const cases = [
      { name: 'invitation', element: createElement(SendInviteLinkEmail, { ...shared, workspace, sender }), fa: 'به تیم خود' },
      { name: 'verification', element: createElement(SendEmailVerificationLinkEmail, shared), fa: 'از ثبت‌نام شما' },
      { name: 'email update', element: createElement(SendEmailVerificationLinkEmail, { ...shared, isEmailUpdate: true }), fa: 'درخواستی برای تغییر' },
      { name: 'password reset', element: createElement(PasswordResetLinkEmail, { ...shared, duration: '24 hours', hasPassword: true }), fa: 'رمز عبور' },
      { name: 'password update', element: createElement(PasswordUpdateNotifyEmail, { ...shared, userName: 'Sam Test', email: 'sam@example.invalid' }), fa: 'رمز عبور' },
      { name: 'domain validation', element: createElement(SendApprovedAccessDomainValidation, { ...shared, domain: 'example.invalid', workspace, sender }), fa: 'تأیید دامنه' },
    ];
    for (const item of cases) {
      const html = await renderEmail(item.element);
      const plain = toPlainText(html);
      assert.ok(html.includes(link), item.name + ': token URL missing');
      assert.ok(html.includes('lang="' + locale + '"'), item.name + ': locale missing');
      assert.ok(html.includes('dir="' + (locale === 'fa-IR' ? 'rtl' : 'ltr') + '"'), item.name + ': direction missing');
      assert.ok(plain.trim().length > 80, item.name + ': empty plain text');
      assert.doesNotMatch(plain, /\bTwenty\b|twenty\.com|twentyhq/i, item.name + ': legacy copy');
      assert.doesNotMatch(html, /https?:\/\/(?:[a-z0-9-]+\.)*twenty\.(?:com|crm|dev)\b/i, item.name + ': legacy destination');
      if (locale === 'fa-IR') {
        assert.ok(plain.includes(item.fa), item.name + ': Persian translation missing');
      }
      console.log('PASS email HTML/plain: ' + locale + ' ' + item.name);
    }
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
