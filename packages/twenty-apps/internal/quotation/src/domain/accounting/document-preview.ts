import {
  type ConnectionSettings,
} from 'src/domain/accounting/adapter-contract';
import {
  type AdapterCapabilities,
  currencyModeNeedsRate,
  taxModeNeedsVendorCode,
} from 'src/domain/accounting/capabilities';
import { taxPolicyProfileFromSnapshot } from 'src/domain/accounting/tax-code-contract';
import {
  checkFinancialRequirements,
  CURRENCY_CODE_PATTERN,
  financialSettingsFromRecord,
  isConversionRateUsable,
} from 'src/domain/accounting/financial-contract';
import {
  type AsanFactorViewModel,
  mapRevisionToAsanFactor,
  scaledQuantityToAsanCount,
  validateAsanDocumentPayable,
} from 'src/domain/accounting/adapters/asan/asan-factor';
import { ASAN_SPECIAL_ITEM_CODES } from 'src/domain/accounting/adapters/asan/asan-capabilities';
import { crmMicrosToAsanUnits } from 'src/domain/accounting/adapters/asan/asan-money-unit';
import { QUOTATION_EXPORTABLE_STATUSES } from 'src/domain/accounting/outbound-plan';
import { formatMicrosExact } from 'src/domain/money/micros';
import { decodeRevisionLine, parseRevisionMicros, type QuotationRevisionSnapshot } from 'src/domain/quotation/revision';
import { accepted, refused, type Result } from 'src/domain/shared/result';

// Everything a person needs to judge "would this document travel, and what would the
// destination receive" BEFORE anything is written. It is built from the sealed revision and
// the same mapper the real dispatch uses, so the preview cannot describe a document the
// dispatch would not build. Nothing here calls a vendor.
export type DocumentPreviewLine = {
  lineId: string;
  name: string;
  description: string;
  externalItemId: string | null;
  quantity: number | null;
  totalMicros: string | null;
  taxMicros: string | null;
  discountMicros?: string | null;
  netMicros?: string | null;
  // A stable code, not a sentence: the sentence belongs to the screen that shows it.
  problem: string | null;
};

export type QuotationDocumentPreview = {
  checks: { code: string; ok: boolean }[];
  // Things a person should know before sending that do not, on their own, block a document.
  // Kept apart from `checks` so a warning never reads as a missing requirement.
  warnings: { code: string; detail: string }[];
  document: AsanFactorViewModel | null;
  documentError: { code: string; detail: string } | null;
  moneyUnit: string;
  customerExternalId: string | null;
  lines: DocumentPreviewLine[];
  // Sealed totals in the exact display contract; the vendor payload is reconciled against them.
  totals: { total: string | null; tax: string | null; discount: string | null; rounding?: string | null; beforeRounding?: string | null };
  outboundEnabled: boolean;
  documentExportEnabled: boolean;
};

export type DocumentPreviewInput = {
  revision: QuotationRevisionSnapshot | null;
  quotationStatus: string;
  quotationName: string;
  descriptionOverride?: string;
  asanWire?: boolean;
  settings: ConnectionSettings;
  capabilities: AdapterCapabilities;
  flags: { outboundEnabled: boolean; documentExportEnabled: boolean };
  customerExternalId: string | null;
  lineLinks: { lineId: string; externalItemId: string | null }[];
  sellerMapping?: {
    required: boolean;
    ok: boolean;
    visitorId: number | null;
    errorCode?: string;
    errorDetail?: string;
  };
};

const toVendorId = (value: string | null): number | null => {
  const text = (value ?? '').trim();

  if (!/^\d+$/.test(text)) {
    return null;
  }

  const parsed = Number(text);

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

// Preserve the existing preview/UI decimal-IRR presentation contract, not the raw seal encoding.
const displayRevisionAmount = (text: string): string | null => {
  const parsed = parseRevisionMicros(text);
  return parsed.ok ? formatMicrosExact(parsed.value) : null;
};

// Destination-neutral payable check. Duty may travel inside the tax row off the Asan
// wire, so only product rows and the grand total are compared, never the split.
const reconcileDocumentPayable = ({ factor, revision, moneyUnit, discountCode }: {
  factor: AsanFactorViewModel;
  revision: QuotationRevisionSnapshot;
  moneyUnit: ConnectionSettings['moneyUnit'];
  discountCode: string;
}): Result<true> => {
  const ordinary = factor.FactorDetails.filter((row) => row.Count !== 0);
  if (ordinary.length !== revision.lines.length) {
    return refused('ASAN_DOCUMENT_TOTAL_MISMATCH', 'product row count differs from seal');
  }
  let payable = 0n;
  for (const [index, line] of revision.lines.entries()) {
    const decoded = decodeRevisionLine(line);
    if (!decoded.ok) return decoded;
    const gross = crmMicrosToAsanUnits(decoded.value.gross, moneyUnit);
    if (!gross.ok || ordinary[index].Price !== gross.value) {
      return refused('ASAN_DOCUMENT_TOTAL_MISMATCH', 'product row differs from sealed gross');
    }
  }
  for (const row of factor.FactorDetails) {
    if (!Number.isSafeInteger(row.Price) || row.Price < 0) {
      return refused('ASAN_DOCUMENT_ROW_INVALID', 'invalid row amount');
    }
    const isDiscount = row.Count === 0 && String(row.ProductID) === discountCode;
    payable += BigInt(row.Price) * (isDiscount ? -1n : 1n);
  }
  const total = parseRevisionMicros(revision.totals.totalMicros);
  if (!total.ok) return total;
  const expected = crmMicrosToAsanUnits(total.value, moneyUnit);
  if (!expected.ok) return expected;
  if (payable === BigInt(expected.value)) return accepted(true);
  const rounding = parseRevisionMicros(revision.totals.roundingMicros ?? '0');
  const adjustment = rounding.ok ? crmMicrosToAsanUnits(rounding.value, moneyUnit) : rounding;
  if (adjustment.ok && adjustment.value !== 0 && payable + BigInt(adjustment.value) === BigInt(expected.value)) {
    return refused('DOCUMENT_ROUNDING_NOT_TRANSFERABLE', 'sealed rounding adjustment cannot be represented by this payload');
  }
  return refused('ASAN_DOCUMENT_TOTAL_MISMATCH', 'document payable differs from sealed CRM total');
};

const amountIsPositive = (text: string | undefined): boolean => {
  const parsed = parseRevisionMicros(text ?? '');

  return parsed.ok && parsed.value > 0n;
};

export const buildQuotationDocumentPreview = (
  input: DocumentPreviewInput,
): QuotationDocumentPreview => {
  const { revision, settings, capabilities, flags } = input;
  const linkByLineId = new Map(
    input.lineLinks.map((link) => [link.lineId, link.externalItemId]),
  );
  const snapshotLines = revision?.lines ?? [];

  const lineRows: DocumentPreviewLine[] = snapshotLines.map((line) => {
    const externalItemId = linkByLineId.get(line.lineId) ?? null;
    const scaled = parseRevisionMicros(line.quantityScaled);
    const quantity = scaled.ok ? scaledQuantityToAsanCount(scaled.value) : scaled;
    const linkIsUsable = toVendorId(externalItemId) !== null;
    const decodedAmounts = decodeRevisionLine(line);

    return {
      lineId: line.lineId,
      name: line.name ?? '',
      description: line.description,
      externalItemId,
      quantity: quantity.ok ? quantity.value : null,
      totalMicros: displayRevisionAmount(line.totalMicros),
      taxMicros: displayRevisionAmount(line.taxMicros),
      discountMicros: decodedAmounts.ok ? formatMicrosExact(decodedAmounts.value.lineDiscount + decodedAmounts.value.documentDiscount) : null,
      netMicros: decodedAmounts.ok ? formatMicrosExact(decodedAmounts.value.net) : null,
      problem: linkIsUsable ? null : 'LINE_HAS_NO_PRODUCT_LINK',
    };
  });

  const customerCode = toVendorId(input.customerExternalId);
  const userId = toVendorId(settings.remoteUserId);
  const storageId =
    settings.defaultStorageId.trim() === ''
      ? null
      : /^(0|[1-9]\d*)$/.test(settings.defaultStorageId.trim()) && Number(settings.defaultStorageId) <= 2147483647
        ? Number(settings.defaultStorageId) : null;
  const taxTotal = revision?.totals.taxMicros ?? '0';
  const dutyTotal = revision?.totals.dutyMicros ?? '0';
  const discountTotal = revision?.totals.discountMicros ?? '0';
  const hasTax = amountIsPositive(taxTotal);
  // `taxMicros` already includes duty, so a duty-only policy still has tax to carry; the
  // duty flag exists to judge the DUTY contract, not to imply tax is absent.
  const hasDuty = amountIsPositive(dutyTotal);
  const hasDiscount = amountIsPositive(discountTotal);
  const taxPolicyCode = (revision?.taxPolicy ?? '').trim();
  const taxVendorCode = settings.taxPolicyMappings[taxPolicyCode] ?? '';
  const financial = financialSettingsFromRecord(settings.financial);
  const documentCurrencyCode = (revision?.currencyCode ?? '').trim();
  const distinctLineTaxPolicies = new Set(
    (revision?.lines ?? [])
      .map((line) => {
        const linePolicy =
          typeof line.taxPolicy === 'string' ? line.taxPolicy.trim() : '';

        return linePolicy !== '' ? linePolicy : taxPolicyCode;
      })
      .filter((code) => code !== ''),
  );
  const multiTaxReady = distinctLineTaxPolicies.size <= 1;

  // What the destination declared decides what has to be true. A rate/amount destination
  // needs no fiscal code, and a single-currency destination needs no currency code, so the
  // preview must not mark either of those as missing.
  const currencyVendorValue = (
    financial.currencyMappings[documentCurrencyCode] ?? ''
  ).trim();
  const currencyReady =
    capabilities.currencyHandling === 'SINGLE_CURRENCY'
      ? CURRENCY_CODE_PATTERN.test(financial.baseCurrency)
      : capabilities.currencyHandling === 'UNSUPPORTED'
        ? false
        : currencyVendorValue !== '' &&
          (!currencyModeNeedsRate(capabilities.currencyHandling) ||
            documentCurrencyCode === financial.baseCurrency ||
            isConversionRateUsable(financial.conversionRate));

  const taxReady =
    !hasTax ||
    (capabilities.taxHandling !== 'UNSUPPORTED' &&
      (!taxModeNeedsVendorCode(capabilities.taxHandling) ||
        (taxPolicyCode !== '' && taxVendorCode.trim() !== '')));

  const dutyReady =
    !hasDuty || capabilities.dutyHandling !== 'UNSUPPORTED';

  // A code the destination publishes a rate for is compared with the policy actually
  // sealed in the revision, and the FINANCIAL GATE below refuses a disagreement. This
  // preview calls that same gate, so what it shows cannot differ from what dispatch does.
  // An unpublished catalog leaves the code unverifiable: that is not a match, and the
  // preview says so as a warning instead of letting the mapping read as confirmed.
  const financialGate = checkFinancialRequirements({
    capabilities,
    financial,
    taxPolicyMappings: settings.taxPolicyMappings,
    document: {
      taxPolicyCode,
      hasTax,
      hasDuty,
      currencyCode: documentCurrencyCode,
      taxPolicyRates: taxPolicyProfileFromSnapshot({
        taxRateBasisPoints: revision?.taxRateBasisPoints ?? null,
        dutyRateBasisPoints: revision?.dutyRateBasisPoints ?? null,
      }),
    },
  });
  const taxCodeMatch = financialGate.ok ? financialGate.value.taxCodeMatch : null;
  const warnings: { code: string; detail: string }[] = [];

  if (taxCodeMatch?.kind === 'UNVERIFIABLE') {
    warnings.push({ code: 'TAX_CODE_UNVERIFIED', detail: taxCodeMatch.reason });
  }

  const checks = [
    { code: 'OUTBOUND_ENABLED', ok: flags.outboundEnabled },
    { code: 'DOCUMENT_EXPORT_ENABLED', ok: flags.documentExportEnabled },
    { code: 'TRANSPORT_APPROVED', ok: settings.transportApproved },
    {
      code: 'QUOTATION_STATUS_EXPORTABLE',
      ok: QUOTATION_EXPORTABLE_STATUSES.has(input.quotationStatus),
    },
    { code: 'REVISION_PRESENT', ok: revision !== null },
    { code: 'CURRENCY_IRR', ok: revision?.currencyCode === 'IRR' },
    { code: 'MONEY_UNIT_CONFIRMED', ok: settings.moneyUnit !== 'UNCONFIRMED' },
    { code: 'MULTI_TAX_SUPPORTED', ok: multiTaxReady },
    { code: 'VENDOR_USER_ID', ok: userId !== null },
    {
      code: 'STORAGE_ID',
      ok: settings.defaultStorageId.trim() === '' || storageId !== null,
    },
    { code: 'CUSTOMER_LINKED', ok: customerCode !== null },
    {
      code: 'PROFORMA_CAPABILITY',
      ok: capabilities.documents.createProforma,
    },
    { code: 'DISCOUNT_CODE_PRESENT', ok: !hasDiscount || settings.specialCodes.discount },
    {
      code: 'TAX_CODE_PRESENT',
      ok:
        !hasTax ||
        !capabilities.requiresSpecialItemCodes ||
        settings.specialCodes.tax,
    },
    {
      code: 'DUTY_CODE_PRESENT',
      ok:
        !hasDuty ||
        !capabilities.requiresSpecialItemCodes ||
        settings.specialCodes.duty,
    },
    { code: 'TAX_POLICY_MAPPED', ok: taxReady },
    // Shown only when a destination code is actually in use: a rate/amount destination has
    // nothing to compare, and a row claiming "verified" there would be a claim no data backs.
    ...(taxCodeMatch === null
      ? []
      : [{ code: 'TAX_CODE_VERIFIED', ok: taxCodeMatch.kind === 'MATCH' }]),
    { code: 'DUTY_POLICY_SUPPORTED', ok: dutyReady },
    { code: 'CURRENCY_MAPPING', ok: currencyReady },
    ...(input.sellerMapping?.required
      ? [{ code: 'SELLER_VISITOR_MAPPED', ok: input.sellerMapping.ok }]
      : []),
    {
      code: 'ALL_LINES_LINKED',
      ok:
        snapshotLines.length > 0 &&
        snapshotLines.every((line) => toVendorId(linkByLineId.get(line.lineId) ?? null) !== null),
    },
  ];

  const base = {
    checks,
    warnings,
    moneyUnit: settings.moneyUnit,
    customerExternalId: input.customerExternalId,
    lines: lineRows,
    totals: {
      total: revision === null ? null : displayRevisionAmount(revision.totals.totalMicros),
      tax: revision === null ? null : displayRevisionAmount(taxTotal),
      discount: revision === null ? null : displayRevisionAmount(discountTotal),
      rounding: revision === null ? null : displayRevisionAmount(revision.totals.roundingMicros ?? '0'),
      beforeRounding: revision === null ? null : (() => {
        const net = parseRevisionMicros(revision.totals.netMicros);
        const tax = parseRevisionMicros(revision.totals.taxMicros);
        return net.ok && tax.ok ? formatMicrosExact(net.value + tax.value) : null;
      })(),
    },
    outboundEnabled: flags.outboundEnabled,
    documentExportEnabled: flags.documentExportEnabled,
  };

  if (revision === null) {
    return {
      ...base,
      document: null,
      documentError: { code: 'REVISION_NOT_FOUND', detail: '' },
    };
  }

  if (!multiTaxReady) {
    return { ...base, document: null, documentError: { code: 'MULTI_TAX_UNSUPPORTED', detail: '' } };
  }

  if (customerCode === null) {
    return {
      ...base,
      document: null,
      documentError: { code: 'CUSTOMER_NOT_LINKED', detail: '' },
    };
  }

  if (userId === null) {
    return {
      ...base,
      document: null,
      documentError: { code: 'ADAPTER_NOT_CONFIGURED', detail: '' },
    };
  }

  if (settings.defaultStorageId.trim() !== '' && storageId === null) {
    return {
      ...base,
      document: null,
      documentError: { code: 'ADAPTER_NOT_CONFIGURED', detail: '' },
    };
  }

  if (settings.moneyUnit === 'UNCONFIRMED') {
    return {
      ...base,
      document: null,
      documentError: { code: 'MONEY_UNIT_UNCONFIRMED', detail: '' },
    };
  }

  // The gate itself ran before the checks, so a refusal and the "not verified" warning come
  // from one comparison rather than two that could drift apart.
  if (!financialGate.ok) {
    return {
      ...base,
      document: null,
      documentError: {
        code: financialGate.refusal.code,
        detail: financialGate.refusal.detail,
      },
    };
  }

  if (input.sellerMapping?.required && !input.sellerMapping.ok) {
    return {
      ...base,
      document: null,
      documentError: {
        code: input.sellerMapping.errorCode ?? 'SELLER_MAPPING_REQUIRED',
        detail: input.sellerMapping.errorDetail ?? '',
      },
    };
  }

  const productCodeByLineId: Record<string, number> = {};
  let linkMissing = false;

  for (const line of revision.lines) {
    const productCode = toVendorId(linkByLineId.get(line.lineId) ?? null);

    if (productCode === null) {
      linkMissing = true;
      break;
    }

    productCodeByLineId[line.lineId] = productCode;
  }

  if (linkMissing) {
    return {
      ...base,
      document: null,
      documentError: { code: 'LINE_HAS_NO_PRODUCT_LINK', detail: '' },
    };
  }

  const factor = mapRevisionToAsanFactor({
    revision,
    customerCode,
    userId,
    productCodeByLineId,
    specialCodesInUse: settings.specialCodes,
    ...(settings.specialItemCodes === undefined
      ? {}
      : { specialItemCodes: settings.specialItemCodes }),
    dutyHandling: capabilities.dutyHandling,
    ...(input.asanWire || taxVendorCode.trim() === '' ? {} : { taxVendorCode }),
    description: input.descriptionOverride ?? (input.quotationName === '' ? revision.quotationNumber : input.quotationName),
    ...(storageId === null ? {} : { storageId }),
    ...(input.sellerMapping?.ok && input.sellerMapping.visitorId !== null
      ? { visitorId: input.sellerMapping.visitorId }
      : {}),
    moneyUnit: settings.moneyUnit,
  });

  if (factor.ok) {
    const integrity = input.asanWire
      ? validateAsanDocumentPayable({ factor: factor.value, revision,
          moneyUnit: settings.moneyUnit, productCodeByLineId,
          ...(settings.specialItemCodes === undefined ? {} : { specialItemCodes: settings.specialItemCodes }) })
      : reconcileDocumentPayable({ factor: factor.value, revision, moneyUnit: settings.moneyUnit,
          discountCode: (settings.specialItemCodes?.discount ?? '').trim() || ASAN_SPECIAL_ITEM_CODES.discount });
    if (!integrity.ok) {
      return { ...base, checks: [...checks, { code: 'AMOUNT_RECONCILED', ok: false }], document: null, documentError: integrity.refusal };
    }
  }
  return factor.ok
    ? { ...base, checks: [...checks, { code: 'AMOUNT_RECONCILED', ok: true }], document: factor.value, documentError: null }
    : {
        ...base,
        document: null,
        documentError: {
          code: factor.refusal.code,
          detail: factor.refusal.detail,
        },
      };
};
