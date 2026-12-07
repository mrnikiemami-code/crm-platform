import { defineLogicFunction, type RoutePayload } from 'twenty-sdk/define';

import { SAVE_CATALOG_ITEM_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER } from 'src/constants/universal-identifiers';
import { executeCallerRecordGraphql } from 'src/data/record-api';
import { type CatalogItemKind } from 'src/domain/catalog/catalog-item';
import { type MoneyUnit } from 'src/domain/money/currency';
import { persistCatalogItem } from 'src/services/quotation-persist.service';
import {
  buildCatalogItemWritePayload,
  validateCatalogItemUpsert,
} from 'src/services/quotation-save.service';

const readString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const handler = async (event: RoutePayload<unknown>) => {
  const body = asRecord(event.body);
  if (body.defaultUnitPriceText != null && typeof body.defaultUnitPriceText !== 'string') {
    return { success: false, code: 'UNIT_PRICE_INVALID', message: 'قیمت پایه معتبر نیست' };
  }
  if (body.moneyUnit != null && body.moneyUnit !== 'IRR' && body.moneyUnit !== 'TOMAN') {
    return { success: false, code: 'CURRENCY_CODE_INVALID', message: 'واحد پول معتبر نیست' };
  }
  const input = {
    id: readString(body.id) || null,
    kind: (readString(body.kind) === 'SERVICE' ? 'SERVICE' : 'PRODUCT') as CatalogItemKind,
    name: readString(body.name),
    sku: readString(body.sku) || null,
    unit: readString(body.unit),
    unitRecordId: readString(body.unitRecordId) || null,
    secondaryName: readString(body.secondaryName) || null,
    description: readString(body.description) || null,
    isActive: body.isActive !== false,
    defaultUnitPriceText: Object.prototype.hasOwnProperty.call(body, 'defaultUnitPriceText')
      ? readString(body.defaultUnitPriceText) || null : undefined,
    moneyUnit: (readString(body.moneyUnit) === 'IRR' ? 'IRR' : 'TOMAN') as MoneyUnit,
  };

  if (!process.env.TWENTY_API_URL || !process.env.TWENTY_APP_ACCESS_TOKEN) {
    const outcome = validateCatalogItemUpsert(input);

    if (outcome.kind === 'REJECTED') {
      return {
        success: false,
        code: outcome.code,
        message: outcome.message,
      };
    }

    const payload = buildCatalogItemWritePayload(outcome.plan);

    return {
      success: true,
      persisted: false,
      reason: 'APP_NOT_INSTALLED',
      message:
        'کالا/خدمت معتبر است؛ برای نوشتن در پایگاه، اپ باید روی فضای کاری نصب شود.',
      writePayload: payload.ok ? payload.value : null,
    };
  }

  const saved = await persistCatalogItem(input, {
    execute: executeCallerRecordGraphql,
  });

  if (saved.kind === 'REJECTED') {
    return {
      success: false,
      code: saved.code,
      message: saved.message,
    };
  }

  if (saved.kind !== 'SAVED') {
    return {
      success: false,
      code: 'PERSISTENCE_FAILED',
      message: 'ذخیره کالا/خدمت انجام نشد',
    };
  }

  return {
    success: true,
    persisted: true,
    itemId: saved.itemId,
    message: 'کالا/خدمت ذخیره شد',
  };
};

export default defineLogicFunction({
  universalIdentifier: SAVE_CATALOG_ITEM_LOGIC_FUNCTION_UNIVERSAL_IDENTIFIER,
  name: 'save-catalog-item',
  description: 'اعتبارسنجی و ذخیره کالا یا خدمت',
  timeoutSeconds: 30,
  handler,
  httpRouteTriggerSettings: {
    path: '/quotation/save-catalog-item',
    httpMethod: 'POST',
    isAuthRequired: true,
  },
});
