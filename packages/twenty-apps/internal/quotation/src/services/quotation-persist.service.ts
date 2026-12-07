import {
  buildCatalogItemByIdQuery,
  buildCreateCatalogItemMutation,
  buildUpdateCatalogItemMutation,
} from 'src/data/quotation-queries';
import { type GraphqlValue } from 'src/data/graphql-literal';
import { RecordApiError } from 'src/data/record-api';
import {
  buildCatalogItemWritePayload,
  buildDraftQuotationSaveRequest,
  type SaveCatalogOutcome,
  type SaveDraftOutcome,
  validateCatalogItemUpsert,
  validateDraftQuotation,
} from 'src/services/quotation-save.service';
import { type CatalogItemUpsertInput } from 'src/domain/catalog/catalog-upsert';
import { type DraftQuotationInput } from 'src/domain/quotation/draft-quotation';
import {
  saveDraftAtomically,
  type AtomicSaveOutcome,
  type AtomicSaveRequest,
} from 'src/data/atomic-draft-save-api';
import { verifyCustomerRecord } from 'src/services/customer-picker.service';

export type PersistDependencies = {
  execute: (query: string) => Promise<Record<string, unknown>>;
};

export type DraftPersistDependencies = PersistDependencies & {
  saveDraftAtomically?: (
    request: AtomicSaveRequest,
  ) => Promise<AtomicSaveOutcome>;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readCreatedId = (
  data: Record<string, unknown>,
  fieldName: string,
): string | null => {
  const node = asRecord(data[fieldName]);

  return typeof node?.id === 'string' ? node.id : null;
};

const omitNullish = (
  data: Record<string, unknown>,
): Record<string, GraphqlValue> => {
  const next: Record<string, GraphqlValue> = {};

  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) {
      continue;
    }

    next[key] = value as GraphqlValue;
  }

  return next;
};

export const persistCatalogItem = async (
  input: CatalogItemUpsertInput,
  dependencies: PersistDependencies,
): Promise<SaveCatalogOutcome> => {
  const outcome = validateCatalogItemUpsert(input);

  if (outcome.kind === 'REJECTED') {
    return outcome;
  }

  const payload = buildCatalogItemWritePayload(outcome.plan);

  if (!payload.ok) {
    return {
      kind: 'REJECTED',
      code: payload.refusal.code,
      message: payload.refusal.detail,
    };
  }

  const itemData = omitNullish(payload.value.item);
  // Legacy route accepts an explicit blank to clear the independent base price.
  // An omitted price on edit preserves the existing amount and currency.
  if (input.defaultUnitPriceText !== undefined) {
    itemData.basePriceExact = payload.value.defaultUnitPriceExact;
    if (payload.value.defaultUnitPriceExact === null && input.id !== null) {
      delete itemData.basePriceCurrencyCode;
    }
  } else {
    delete itemData.basePriceCurrencyCode;
  }

  try {
    let itemId: string | null = null;

    if (typeof input.id === 'string' && input.id.trim() !== '') {
      const existing = await dependencies.execute(
        buildCatalogItemByIdQuery(input.id),
      );
      const node = asRecord(existing.catalogItem);

      if (node === null) {
        return {
          kind: 'REJECTED',
          code: 'CATALOG_ITEM_NOT_FOUND',
          message: 'کالا یا خدمت برای ویرایش پیدا نشد',
        };
      }

      await dependencies.execute(
        buildUpdateCatalogItemMutation(input.id, itemData),
      );
      itemId = input.id;
    } else {
      const created = await dependencies.execute(
        buildCreateCatalogItemMutation(itemData),
      );
      itemId = readCreatedId(created, 'createCatalogItem');
    }

    if (!itemId) {
      return {
        kind: 'REJECTED',
        code: 'PERSISTENCE_FAILED',
        message: 'ذخیره کالا/خدمت انجام نشد',
      };
    }

    return { kind: 'SAVED', itemId, plan: outcome.plan };
  } catch (error) {
    if (error instanceof RecordApiError && error.code === 'FORBIDDEN') {
      return {
        kind: 'REJECTED',
        code: 'PERMISSION_DENIED',
        message: 'دسترسی لازم برای ذخیره کالا/خدمت وجود ندارد',
      };
    }

    return {
      kind: 'REJECTED',
      code: 'PERSISTENCE_FAILED',
      message: 'ذخیره کالا/خدمت انجام نشد',
    };
  }
};

export const persistDraftQuotation = async (
  input: DraftQuotationInput,
  dependencies: DraftPersistDependencies,
): Promise<SaveDraftOutcome> => {
  const outcome = validateDraftQuotation(input);

  if (outcome.kind === 'REJECTED') {
    return outcome;
  }

  const plan = outcome.plan;

  // Readable customer check before the transaction, so an unresolvable id returns
  // its specific refusal instead of a generic failure. The backend repeats the same
  // check inside the transaction; this is the message, not the guarantee.
  const customerCheck = await verifyCustomerRecord(
    {
      customerType: plan.customerType,
      recordId:
        (plan.customerType === 'PERSON' ? plan.personId : plan.companyId) ?? '',
    },
    dependencies,
  );

  if (!customerCheck.ok) {
    return {
      kind: 'REJECTED',
      code: customerCheck.refusal.code,
      message: customerCheck.refusal.detail,
    };
  }

  // One request, one transaction. Header, lines and totals are handed to the backend
  // together, so there is no partial-write window to recover from on this side.
  const saveDraft = dependencies.saveDraftAtomically ?? saveDraftAtomically;

  let saved: AtomicSaveOutcome;

  try {
    saved = await saveDraft(
      buildDraftQuotationSaveRequest(
        plan,
        typeof input.expectedVersion === 'number'
          ? input.expectedVersion
          : null,
      ),
    );
  } catch {
    return {
      kind: 'REJECTED',
      code: 'PERSISTENCE_FAILED',
      message: 'ذخیره پیش‌فاکتور انجام نشد',
    };
  }

  if (saved.kind === 'REJECTED') {
    return saved;
  }

  return {
    kind: 'SAVED',
    quotationId: saved.quotationId,
    version: saved.version,
    plan,
  };
};
