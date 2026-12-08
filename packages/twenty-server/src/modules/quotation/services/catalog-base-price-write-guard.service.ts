import { Injectable } from '@nestjs/common';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import {
  QuotationQueryValidationException,
  QuotationQueryValidationExceptionCode,
} from 'src/modules/quotation/exceptions/quotation-query-validation.exception';

type Patch = Record<string, unknown>;
type BasePriceRow = { id: string; basePriceExact: string | null; basePriceCurrencyCode: string | null };
const AMOUNT = 'basePriceExact';
const CURRENCY = 'basePriceCurrencyCode';
const owns = (patch: Patch, key: string) => Object.prototype.hasOwnProperty.call(patch, key) && patch[key] !== undefined;

const refuse = (code: string, message: string): never => {
  throw new QuotationQueryValidationException(code, QuotationQueryValidationExceptionCode.FORBIDDEN, {
    userFriendlyMessage: { id: message, message },
  });
};

// Canonicalize text only; no rounding, floating-point conversion or new money engine.
export const canonicalBasePrice = (value: unknown): string | null => {
  if (value === null || (typeof value === 'string' && value.trim() === '')) return null;
  if (typeof value !== 'string' || value.length > 128) return refuse('BASE_PRICE_INVALID', 'قیمت پایه معتبر نیست.');
  const text = value.trim().replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/٫/g, '.').replace(/٬/g, ',');
  if (text.startsWith('-')) return refuse('BASE_PRICE_NEGATIVE', 'قیمت پایه نمی‌تواند منفی باشد.');
  const match = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,6}))?$/.exec(text);
  if (!match) return refuse('BASE_PRICE_INVALID', 'قیمت پایه باید عدد معتبر با حداکثر شش رقم اعشار باشد.');
  const whole = match[1].replace(/,/g, '').replace(/^0+(?=\d)/, '');
  if (whole.length > 20) return refuse('BASE_PRICE_INVALID', 'قیمت پایه بیش از حد بزرگ است.');
  return whole + '.' + (match[2] ?? '').padEnd(6, '0');
};

const canonicalCurrency = (value: unknown): string => {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(code)) return refuse('BASE_PRICE_CURRENCY_INVALID', 'کد ارز قیمت پایه معتبر نیست.');
  return code;
};

@Injectable()
export class CatalogBasePriceWriteGuardService {
  assertScope(auth: WorkspaceAuthContext, scope?: WorkspaceTransactionScope): WorkspaceTransactionScope {
    if (!scope || scope.workspaceId !== auth.workspace.id) {
      return refuse('PRICE_TRANSACTION_REQUIRED', 'تغییر کاتالوگ خارج از تراکنش مجاز نیست.');
    }
    return scope;
  }

  touchesPrice(patch: Patch): boolean {
    return owns(patch, AMOUNT) || owns(patch, CURRENCY);
  }

  refuseBulk(patch: Patch): void {
    if (this.touchesPrice(patch)) refuse('BASE_PRICE_BULK_FORBIDDEN', 'قیمت پایه و ارز را در فرم همان کالا یا خدمت تغییر دهید.');
  }

  async normalize(auth: WorkspaceAuthContext, patch: Patch, recordId?: string, scope?: WorkspaceTransactionScope): Promise<void> {
    const transaction = this.assertScope(auth, scope);
    if (!this.touchesPrice(patch)) return;
    const amountProvided = owns(patch, AMOUNT);
    const currencyProvided = owns(patch, CURRENCY);
    const amount = amountProvided ? canonicalBasePrice(patch[AMOUNT]) : undefined;
    const explicitCurrency = currencyProvided ? canonicalCurrency(patch[CURRENCY]) : undefined;
    // The legacy application-token route must not act as a privileged price writer.
    // A default IRR/empty price on unrelated new catalog imports remains harmless.
    if (auth.type === 'application' && (recordId !== undefined || amount != null || (explicitCurrency !== undefined && explicitCurrency !== 'IRR'))) {
      refuse('BASE_PRICE_ACTOR_REQUIRED', 'ثبت یا تغییر قیمت پایه نیازمند دسترسی کاربر مجاز است.');
    }

    // Native core runner remains responsible for actor permissions and RLS.
    // Internal read is only a workspace-scoped invariant check, never a write
    // or data returned to the caller.
    const current = recordId
      ? await transaction.getRepository<BasePriceRow>('catalogItem', { shouldBypassPermissionChecks: true })
          .findOne({ where: { id: recordId }, select: { id: true, basePriceExact: true, basePriceCurrencyCode: true } })
      : null;
    const oldCurrency = canonicalCurrency(current?.basePriceCurrencyCode ?? 'IRR');
    const currency = explicitCurrency ?? oldCurrency;
    if (current?.basePriceExact != null && explicitCurrency !== undefined &&
        explicitCurrency !== oldCurrency && !amountProvided) {
      refuse('BASE_PRICE_CURRENCY_REQUIRES_AMOUNT', 'برای تغییر ارز قیمت پایه، مبلغ جدید را هم تعیین کنید یا ابتدا قیمت قبلی را خالی کنید.');
    }
    const nextAmount = amountProvided ? amount : current?.basePriceExact ?? null;
    if (nextAmount !== null || (currencyProvided && currency !== 'IRR')) {
      const rows = await transaction.getRepository<{ id: string; code: string; isActive: boolean }>(
        'quotationCurrency', { shouldBypassPermissionChecks: true },
      ).find({ where: { code: currency, isActive: true }, select: { id: true } });
      if (rows.length !== 1) refuse('BASE_PRICE_CURRENCY_INVALID', 'ارز قیمت پایه باید در فهرست ارزهای فعال فضای کاری تعریف شده باشد.');
    }
    if (amountProvided) patch[AMOUNT] = amount;
    if (currencyProvided) patch[CURRENCY] = currency;
  }

  async refusePricedMerge(auth: WorkspaceAuthContext, ids: string[], scope?: WorkspaceTransactionScope): Promise<void> {
    const transaction = this.assertScope(auth, scope);
    if (!ids.length) return;
    const repository = transaction.getRepository<BasePriceRow>('catalogItem', { shouldBypassPermissionChecks: true });
    for (const id of ids) {
      const row = await repository.findOne({ where: { id }, select: { id: true, basePriceExact: true } });
      if (row?.basePriceExact != null) refuse('BASE_PRICE_MERGE_FORBIDDEN', 'ادغام کالای دارای قیمت پایه نیازمند تعیین تکلیف قیمت است.');
    }
  }
}
