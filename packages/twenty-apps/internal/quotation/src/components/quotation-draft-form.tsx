import { QuotationDateField } from 'src/components/quotation-date-field';
import {
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  closeSidePanel,
  enqueueSnackbar,
  useFrontComponentExecutionContext,
} from 'twenty-sdk/front-component';

import {
  CatalogItemCombobox,
  type CatalogComboboxSelection,
} from 'src/components/catalog-item-combobox';
import { MoneyAmountInput } from 'src/components/money-amount-input';
import { PersianPlainNumberInput } from 'src/components/persian-plain-number-input';
import {
  CustomerPicker,
  type CustomerSelection,
} from 'src/components/customer-picker';
import {
  ACCOUNTING_CONNECTION_ROUTE,
  QUOTATION_CURRENCIES_ROUTE,
  SEARCH_CUSTOMERS_ROUTE,
  TAX_POLICIES_ROUTE,
  callAppRoute,
  callQuotationIssuerProfileNestAction,
  callQuotationSellerPickerNestAction,
  callRoundingRulesNestAction,
} from 'src/components/quotation-api';
import {
  SearchableCombobox,
  type ComboboxLoader,
} from 'src/components/shared/searchable-combobox';
import { loadNativePriceListOptions, loadNativeTransitionPrices } from 'src/data/native-catalog-picker-api';
import { irrExactToInputText } from 'src/domain/money/input-amount';
import { executeRecordGraphql } from 'src/data/record-api';
import { type CatalogItemKind } from 'src/domain/catalog/catalog-item';
import {
  formatMoneyForDisplay,
  parseMoneyInput,
  type MoneyUnit,
} from 'src/domain/money/currency';
import {
  MULTI_CURRENCY_DOCUMENTS,
  OPERATIONAL_DOCUMENT_CURRENCY_CODE,
  selectInitialDocumentCurrencyCode,
} from 'src/domain/money/document-currency';
import { formatExactDecimalForPeople } from 'src/domain/money/display-format';
import { formatMicrosExact } from 'src/domain/money/micros';
import {
  findRoundingRuleByCode,
  NO_COMMERCIAL_ROUNDING_RULE,
  parseStepRialsText,
  selectDefaultRoundingRule,
  type RoundingRuleCatalogEntry,
} from 'src/domain/money/rounding-rule';
import {
  DEFAULT_TAX_POLICY_ID,
  parseBasisPointsText,
  resolveTaxPolicy,
  selectInitialTaxPolicyCode,
  type TaxPolicyCatalogEntry,
  type TaxPolicyDefinition,
} from 'src/domain/money/tax-policy';
import {
  type DraftDiscountInput,
  type DraftLineInput,
} from 'src/domain/quotation/draft-quotation';
import { buildDraftQuotationPreview } from 'src/domain/quotation/draft-preview';
import { toPersianUiMessage } from 'src/domain/quotation/ui-message';
import {
  type EditableDraft,
  loadDraftForEdit,
} from 'src/services/quotation-draft-edit.service';
import { buildDraftQuotationSaveRequest } from 'src/services/quotation-save.service';

type DiscountKind = 'NONE' | 'RATE' | 'AMOUNT';

type IssuerFields = {
  legalName: string;
  nationalId: string;
  economicCode: string;
  address: string;
  phone: string;
};

const ISSUER_FIELD_LABELS: Array<{ key: keyof IssuerFields; label: string; ltr?: boolean }> = [
  { key: 'legalName', label: 'نام قانونی' },
  { key: 'nationalId', label: 'شناسه ملی', ltr: true },
  { key: 'economicCode', label: 'کد اقتصادی', ltr: true },
  { key: 'phone', label: 'تلفن', ltr: true },
  { key: 'address', label: 'نشانی' },
];

type LineDraft = {
  clientLineId: string;
  catalogItemId: string | null;
  kind: CatalogItemKind;
  name: string;
  sku: string | null;
  description: string | null;
  unit: string;
  unitRecordId: string | null;
  quantityText: string;
  unitPriceText: string;
  discountKind: DiscountKind;
  discountPercentText: string;
  discountAmountText: string;
  // WS3: independent per-line policy; new lines inherit the document default.
  taxPolicyCode: string;
  priceWarning: string | null;
  selectedPriceListId: string | null;
  selectedPriceId: string | null;
  selectedPriceValidFrom: string | null;
  priceSourceKind: 'BASE' | 'LIST' | 'MANUAL' | null;
};

type PriceTransition = {
  targetId: string | null;
  targetName: string | null;
  originalLines: LineDraft[];
  originalListId: string | null;
  unit: MoneyUnit;
  signature: string;
  rows: { lineId: string; next: string | null; priceId: string | null; validFrom: string | null }[];
};

const newLine = (defaultTaxPolicyCode: string): LineDraft => ({
  clientLineId: `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  catalogItemId: null,
  kind: 'PRODUCT',
  name: '',
  sku: null,
  description: null,
  unit: '',
  unitRecordId: null,
  quantityText: '۱',
  unitPriceText: '',
  discountKind: 'NONE',
  discountPercentText: '',
  discountAmountText: '',
  taxPolicyCode: defaultTaxPolicyCode,
  priceWarning: null,
  selectedPriceListId: null,
  selectedPriceId: null,
  selectedPriceValidFrom: null,
  priceSourceKind: 'MANUAL',
});

const PROBLEM_FALLBACK = 'لطفاً ورودی‌ها را بررسی کنید.';

// Draft persist and list refresh both need the host bridge: save-draft runs as
// the signed-in user (session cookie), and the write sits outside Apollo.
type QuotationRouteBridge = (input: {
  action: string;
  payload?: Record<string, unknown>;
}) => Promise<unknown>;

type RefreshRecordDataHostFunction = () => Promise<void>;

const readHostCommunicationApi = (): {
  callQuotationRoute: QuotationRouteBridge | null;
  refreshRecordData: RefreshRecordDataHostFunction | null;
} => {
  const api = (
    globalThis as unknown as {
      frontComponentHostCommunicationApi?: {
        callQuotationRoute?: QuotationRouteBridge;
        refreshRecordData?: RefreshRecordDataHostFunction;
      };
    }
  ).frontComponentHostCommunicationApi;

  return {
    callQuotationRoute:
      typeof api?.callQuotationRoute === 'function'
        ? api.callQuotationRoute
        : null,
    refreshRecordData:
      typeof api?.refreshRecordData === 'function'
        ? api.refreshRecordData
        : null,
  };
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const refreshRecordDataFromHost = async (): Promise<void> => {
  const { refreshRecordData } = readHostCommunicationApi();

  if (refreshRecordData === null) {
    return;
  }

  try {
    await refreshRecordData();
  } catch {
    // The save already succeeded; a stale table row is not worth a second alert.
  }
};

const LEGACY_TAX_LABEL = (() => {
  const policy = resolveTaxPolicy(DEFAULT_TAX_POLICY_ID);

  return policy.ok ? policy.value.label : 'مالیات';
})();

// The workspace catalog, as the settings route describes it. `rateBasisPoints`
// arrives as text because an integer percentage must not go through a float
// scalar; a row whose rate cannot be parsed is skipped rather than guessed.
type DocumentCurrencyOption = {
  code: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
};

const readDocumentCurrencies = (
  data: Record<string, unknown>,
): DocumentCurrencyOption[] => {
  const currencies = Array.isArray(data.currencies) ? data.currencies : [];

  return currencies.flatMap((candidate) => {
    if (candidate === null || typeof candidate !== 'object') {
      return [];
    }

    const row = candidate as Record<string, unknown>;
    const code =
      typeof row.code === 'string' ? row.code.trim().toUpperCase() : '';

    if (code === '') {
      return [];
    }

    return [
      {
        code,
        name:
          typeof row.name === 'string' && row.name.trim() !== ''
            ? row.name.trim()
            : code,
        isDefault: row.isDefault === true,
        isActive: row.isActive !== false,
      },
    ];
  });
};

const readTaxPolicies = (
  data: Record<string, unknown>,
): TaxPolicyCatalogEntry[] => {
  const policies = Array.isArray(data.policies) ? data.policies : [];

  return policies.flatMap((candidate, index) => {
    if (candidate === null || typeof candidate !== 'object') {
      return [];
    }

    const row = candidate as Record<string, unknown>;
    const code = typeof row.code === 'string' ? row.code.trim() : '';
    const rate = parseBasisPointsText(
      typeof row.rateBasisPoints === 'string' ? row.rateBasisPoints : '',
    );
    const dutyRate = parseBasisPointsText(
      typeof row.dutyRateBasisPoints === 'string'
        ? row.dutyRateBasisPoints
        : '0',
    );

    if (code === '' || !rate.ok || !dutyRate.ok) {
      return [];
    }

    return [
      {
        recordId: typeof row.recordId === 'string' ? row.recordId : '',
        id: code,
        label:
          typeof row.name === 'string' && row.name.trim() !== ''
            ? row.name.trim()
            : code,
        rateBasisPoints: rate.value,
        dutyRateBasisPoints: dutyRate.value,
        isActive: row.isActive !== false,
        isDefault: row.isDefault === true,
        isExempt: row.isExempt === true,
        position: index,
      },
    ];
  });
};

// A draft carries the rates it was priced at. Reopening it keeps those rates until the
// operator chooses another policy; a legacy draft with no stored rate stays unpinned and
// is never assigned a guessed one.
const readStoredTaxRate = (
  code: string | null,
  rateBasisPoints: string | null,
  dutyRateBasisPoints: string | null,
): {
  code: string;
  rateBasisPoints: bigint;
  dutyRateBasisPoints: bigint;
} | null => {
  const normalizedCode = (code ?? '').trim();

  if (normalizedCode === '' || rateBasisPoints === null) {
    return null;
  }

  const rate = parseBasisPointsText(rateBasisPoints);
  // Absent duty on a reopened draft means it was priced before duty existed, so it
  // keeps zero duty instead of adopting today's duty rate.
  const dutyRate = parseBasisPointsText(dutyRateBasisPoints ?? '0');

  return rate.ok && dutyRate.ok
    ? {
        code: normalizedCode,
        rateBasisPoints: rate.value,
        dutyRateBasisPoints: dutyRate.value,
      }
    : null;
};

const legacyTaxPolicyEntry = (): TaxPolicyCatalogEntry => {
  const legacy = resolveTaxPolicy(DEFAULT_TAX_POLICY_ID);

  return {
    recordId: '',
    id: DEFAULT_TAX_POLICY_ID,
    label: legacy.ok ? legacy.value.label : LEGACY_TAX_LABEL,
    rateBasisPoints: legacy.ok ? legacy.value.rateBasisPoints : 900n,
    dutyRateBasisPoints: legacy.ok ? legacy.value.dutyRateBasisPoints : 0n,
    isActive: true,
    isDefault: true,
    isExempt: false,
    position: 0,
  };
};

const readRoundingRules = (
  data: Record<string, unknown>,
): RoundingRuleCatalogEntry[] => {
  const rules = Array.isArray(data.rules) ? data.rules : [];

  return rules.flatMap((candidate, index) => {
    if (candidate === null || typeof candidate !== 'object') {
      return [];
    }

    const row = candidate as Record<string, unknown>;
    const code = typeof row.code === 'string' ? row.code.trim() : '';
    const step = parseStepRialsText(
      typeof row.stepRials === 'string' ? row.stepRials : '',
    );

    if (code === '' || !step.ok) {
      return [];
    }

    return [
      {
        recordId: typeof row.recordId === 'string' ? row.recordId : '',
        id: code,
        label:
          typeof row.name === 'string' && row.name.trim() !== ''
            ? row.name.trim()
            : code,
        stepRials: step.value,
        isActive: row.isActive !== false,
        isDefault: row.isDefault === true,
        position: index,
      },
    ];
  });
};

// The host already sends `objectNameSingular`, but the SDK release this app is
// pinned to does not declare it yet; the field is read through a narrow cast so
// the record identity is not lost until the SDK type catches up.
type ExecutionContextWithObjectName = {
  objectNameSingular?: string | null;
};

const selectObjectNameSingular = (
  context: Record<string, unknown> | null | undefined,
): string =>
  (context as ExecutionContextWithObjectName | null | undefined)
    ?.objectNameSingular ?? '';

const selectSelectedRecordIds = (
  context: Record<string, unknown> | null | undefined,
): string[] => {
  const ids = (context as { selectedRecordIds?: string[] | null } | null)
    ?.selectedRecordIds;

  return Array.isArray(ids) ? ids : [];
};

const toDiscountInput = (
  kind: DiscountKind,
  percentText: string,
  amountText: string,
): DraftDiscountInput => {
  if (kind === 'RATE') {
    return percentText.trim() === ''
      ? { kind: 'NONE' }
      : { kind: 'RATE', percentText };
  }

  if (kind === 'AMOUNT') {
    return amountText.trim() === ''
      ? { kind: 'NONE' }
      : { kind: 'AMOUNT', text: amountText };
  }

  return { kind: 'NONE' };
};

const toDraftLineInput = (
  line: LineDraft,
  moneyUnit: MoneyUnit,
  lineTaxPolicyDefinition: TaxPolicyDefinition | null | undefined,
): DraftLineInput => ({
  clientLineId: line.clientLineId,
  catalogItemId: line.catalogItemId,
  kind: line.kind,
  name: line.name,
  description: line.description,
  unit: line.unit,
  unitRecordId: line.unitRecordId ?? null,
  quantityText: line.quantityText,
  unitPriceText: line.unitPriceText,
  moneyUnit,
  discount: toDiscountInput(
    line.discountKind,
    line.discountPercentText,
    line.discountAmountText,
  ),
  taxPolicy: line.taxPolicyCode,
  taxPolicyDefinition: lineTaxPolicyDefinition,
  selectedPriceListId: line.selectedPriceListId,
  selectedPriceId: line.selectedPriceId,
  selectedPriceValidFrom: line.selectedPriceValidFrom,
  priceSourceKind: line.priceSourceKind,
});

const formatPlanAmount = (micros: bigint, unit: MoneyUnit): string => {
  const display = formatMoneyForDisplay({
    irrMicros: micros,
    unit,
    formatExact: formatMicrosExact,
    formatPeople: formatExactDecimalForPeople,
  });

  return display.ok ? display.value : '—';
};

const customerTypeLabel = (type: 'PERSON' | 'COMPANY'): string =>
  type === 'PERSON' ? 'حقیقی' : 'حقوقی';

const RESPONSIVE_FORM_CSS = `
.qd-form {
  box-sizing: border-box;
  container-type: inline-size;
  --qd-control-height: 36px;
  --qd-surface: var(--t-color-gray1, #fff);
  --qd-canvas: var(--t-color-gray2, #f8fafc);
  --qd-border: var(--t-color-gray5, #dfe4ea);
  --qd-text: var(--t-color-gray12, #202832);
  --qd-muted: var(--t-color-gray11, #566273);
  --qd-accent: var(--t-color-blue9, #2563eb);
  --qd-accent-text: var(--t-color-blue11, #1d4ed8);
}
.qd-form *, .qd-form *::before, .qd-form *::after { box-sizing: border-box; }
.qd-form .qd-content { width: 100%; max-width: 1320px; margin-inline: auto; display: flex; flex-direction: column; gap: 12px; }
.qd-form .qd-grid { display: grid; gap: 8px 12px; min-width: 0; align-items: start; grid-template-columns: minmax(0, 1fr); }
.qd-form .qd-grid > *, .qd-form .qd-field { min-width: 0; }
.qd-form .qd-row { display: flex; gap: 8px; min-width: 0; flex-wrap: wrap; }
.qd-form .qd-span-2 { grid-column: auto; }
.qd-form .qd-section { border: 1px solid var(--qd-border); border-radius: 10px; background: var(--qd-surface); padding: 12px; }
.qd-form .qd-section-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 2px; }
.qd-form .qd-section-heading > h3 { margin: 0; }
.qd-form .qd-section-note { color: var(--qd-muted); font-size: 11px; line-height: 1.5; margin: 0; }
.qd-form .qd-customer-trigger:hover:not(:disabled) { border-color: var(--qd-accent) !important; }
.qd-form .qd-line-card [role="combobox"] { min-height: var(--qd-control-height); padding: 6px 9px !important; border-radius: 6px !important; font-size: 13px !important; border-color: var(--qd-border) !important; background: var(--qd-surface) !important; }
.qd-form .qd-line-card [role="combobox"] > span:first-child { color: var(--qd-text) !important; }
.qd-form .qd-line-card [role="combobox"] + div { position: static !important; margin-block-start: 4px; }
.qd-form input:focus, .qd-form textarea:focus, .qd-form select:focus { outline: 2px solid var(--qd-accent); outline-offset: -1px; }
.qd-form button:focus-visible { outline: 2px solid var(--qd-accent); outline-offset: 2px; }
.qd-form .qd-line-totals { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 12px; }
.qd-form .qd-line-totals > div { min-width: 0; overflow-wrap: anywhere; }
.qd-form .qd-line-totals > div:last-child { color: var(--qd-text) !important; }
.qd-form .qd-line-totals > div:last-child strong { font-weight: 750; }
.qd-form .qd-line-actions { display: flex; gap: 8px; align-items: center; justify-content: flex-start; flex-wrap: wrap; }
.qd-form .qd-add-line { width: auto; flex: 0 0 auto; }
.qd-form .qd-add-line:hover:not(:disabled) { background: var(--t-color-blue3, #eff6ff) !important; }
.qd-form .qd-totals-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px 16px; }
.qd-form .qd-footer-content { max-width: 1320px; margin-inline: auto; width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.qd-form .qd-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.qd-form .qd-actions button { min-height: 36px; }
.qd-form .qd-payable { flex: 1 1 220px; min-width: 0; }
.qd-form .qd-payable strong { overflow-wrap: anywhere; font-size: 19px; font-weight: 750; font-variant-numeric: tabular-nums; }
.qd-form .qd-financial-summary strong, .qd-form .qd-line-totals strong { font-variant-numeric: tabular-nums; }
@container (min-width: 440px) {
  .qd-form .qd-grid-2, .qd-form .qd-grid-3, .qd-form .qd-grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .qd-form .qd-span-2 { grid-column: span 2; }
}
@container (min-width: 680px) {
  .qd-form .qd-grid-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .qd-form .qd-line-totals { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .qd-form .qd-totals-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (min-width: 960px) {
  .qd-form .qd-grid-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .qd-form .qd-totals-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@container (max-width: 439px) {
  .qd-form .qd-content { gap: 10px; }
  .qd-form .qd-section { padding: 10px; }
  .qd-form .qd-row { flex-direction: column; }
  .qd-form .qd-field { width: 100%; }
  .qd-form .qd-section-heading { align-items: flex-start; flex-wrap: wrap; }
  .qd-form .qd-content { --qd-control-height: 44px; }
  .qd-form .qd-grid input, .qd-form .qd-grid select, .qd-form .qd-grid textarea,
  .qd-form .qd-line-card [role="combobox"] { min-height: var(--qd-control-height); }
  .qd-form .qd-line-actions button, .qd-form .qd-actions button { min-height: 44px; }
  .qd-form .qd-footer-content { gap: 8px; }
  .qd-form .qd-payable { flex-basis: 100%; }
  .qd-form .qd-actions { width: 100%; }
  .qd-form .qd-actions button { flex: 1; }
}
`;

export const QuotationDraftForm = () => {
  const sourceObject = useFrontComponentExecutionContext(
    selectObjectNameSingular,
  );
  const selectedRecordIds = useFrontComponentExecutionContext(
    selectSelectedRecordIds,
  );
  const sourceRecordId = selectedRecordIds[0] ?? '';
  const isRecordEdit = sourceObject === 'quotation' && sourceRecordId !== '';

  const initialCustomerType =
    sourceObject === 'person'
      ? ('PERSON' as const)
      : sourceObject === 'company'
        ? ('COMPANY' as const)
        : ('COMPANY' as const);

  const [name, setName] = useState('پیش‌فاکتور جدید');
  const [paymentTerms, setPaymentTerms] = useState('۳۰ روز');
  const [expiresAt, setExpiresAt] = useState('');
  const [paymentDueDate, setPaymentDueDate] = useState('');
  const [deliveryTerms, setDeliveryTerms] = useState('');
  const [documentNotes, setDocumentNotes] = useState('');
  const [sellerWorkspaceMemberId, setSellerWorkspaceMemberId] = useState<
    string | null
  >(null);
  const [sellerSelectedLabel, setSellerSelectedLabel] = useState<string | null>(
    null,
  );
  const [legacyVisitorName, setLegacyVisitorName] = useState<string | null>(
    null,
  );
  const [clearLegacySeller, setClearLegacySeller] = useState(false);
  const [workspaceIssuerProfile, setWorkspaceIssuerProfile] = useState({
    legalName: '',
    nationalId: '',
    economicCode: '',
    address: '',
    phone: '',
    loaded: false,
  });
  // null until the editor changes something: the draft then shows the workspace defaults.
  const [issuerDraft, setIssuerDraft] = useState<IssuerFields | null>(null);
  const effectiveIssuer: IssuerFields = useMemo(
    () =>
      issuerDraft ?? {
        legalName: workspaceIssuerProfile.legalName,
        nationalId: workspaceIssuerProfile.nationalId,
        economicCode: workspaceIssuerProfile.economicCode,
        address: workspaceIssuerProfile.address,
        phone: workspaceIssuerProfile.phone,
      },
    [issuerDraft, workspaceIssuerProfile],
  );
  const [salesRepresentativeId, setSalesRepresentativeId] = useState<
    string | null
  >(null);
  const [salesRepresentativeLabel, setSalesRepresentativeLabel] = useState<
    string | null
  >(null);
  const [mappedPriceList, setMappedPriceList] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [customerPriceGroupId, setCustomerPriceGroupId] = useState<string | null>(null);
  const [priceListOptionsError, setPriceListOptionsError] = useState<string | null>(null);
  const [priceListOptionsLoading, setPriceListOptionsLoading] = useState(true);
  const [priceListOptions, setPriceListOptions] = useState<
    Array<{ id: string; name: string; isDefault: boolean }>
  >([]);
  const [selectedPriceListId, setSelectedPriceListId] = useState<string | null>(
    null,
  );
  const [selectedPriceListName, setSelectedPriceListName] = useState<
    string | null
  >(null);
  const [moneyUnit, setMoneyUnit] = useState<MoneyUnit>('TOMAN');
  const [customerType, setCustomerType] = useState<'PERSON' | 'COMPANY'>(
    initialCustomerType,
  );
  const [customerIds, setCustomerIds] = useState<{
    personId: string | null;
    companyId: string | null;
  }>(() =>
    sourceObject === 'person' && sourceRecordId !== ''
      ? { personId: sourceRecordId, companyId: null }
      : sourceObject === 'company' && sourceRecordId !== ''
        ? { personId: null, companyId: sourceRecordId }
        : { personId: null, companyId: null },
  );
  // Labels are never derived from an id: a preselected relation is resolved by
  // reading the record, so the operator sees a name they can trust.
  const [customerLabels, setCustomerLabels] = useState<{
    PERSON: string | null;
    COMPANY: string | null;
  }>({ PERSON: null, COMPANY: null });
  const [editingQuotationId, setEditingQuotationId] = useState<string | null>(
    null,
  );
  const [recordVersion, setRecordVersion] = useState<number | null>(null);
  const [loadingDraft, setLoadingDraft] = useState(isRecordEdit);
  const [draftLocked, setDraftLocked] = useState(false);
  const [documentDiscountKind, setDocumentDiscountKind] =
    useState<DiscountKind>('NONE');
  const [documentDiscountPercentText, setDocumentDiscountPercentText] =
    useState('');
  const [documentDiscountAmountText, setDocumentDiscountAmountText] =
    useState('');
  const [taxPolicies, setTaxPolicies] = useState<TaxPolicyCatalogEntry[]>([]);
  const [taxPolicyCode, setTaxPolicyCode] = useState(DEFAULT_TAX_POLICY_ID);
  const [roundingRules, setRoundingRules] = useState<
    RoundingRuleCatalogEntry[]
  >([]);
  const [roundingRuleCode, setRoundingRuleCode] = useState<string | null>(null);
  const [storedRoundingRule, setStoredRoundingRule] = useState<{
    code: string;
    name: string;
    stepRials: bigint;
    recordId: string | null;
  } | null>(null);
  const roundingRuleChosenByOperator = useRef(false);
  const [documentCurrencies, setDocumentCurrencies] = useState<
    DocumentCurrencyOption[]
  >([]);
  const [documentCurrencyCode, setDocumentCurrencyCode] = useState<string>(
    OPERATIONAL_DOCUMENT_CURRENCY_CODE,
  );
  const documentCurrencyChosenByOperator = useRef(false);
  const [lines, setLines] = useState<LineDraft[]>(() => [
    newLine(DEFAULT_TAX_POLICY_ID),
  ]);
  // The rate a reopened draft was saved with. It wins over the catalog until the
  // operator picks a different policy, so a later settings edit cannot silently
  // reprice a document that already exists.
  const [storedTaxRate, setStoredTaxRate] = useState<{
    code: string;
    rateBasisPoints: bigint;
    dutyRateBasisPoints: bigint;
  } | null>(null);
  const [priceTransition, setPriceTransition] = useState<PriceTransition | null>(null);
  // The remote DOM host applies changed props, rather than restoring a native
  // controlled select after each input event. Track the proposed choice separately
  // from the committed list so cancel/error sends an explicit value change.
  const [pendingPriceListChoice, setPendingPriceListChoice] = useState<string | null>(null);
  const [transitionBusy, setTransitionBusy] = useState(false);
  const transitionPending = useRef(false);
  const transitionContext = useRef({ lines, selectedPriceListId, moneyUnit, loadingDraft, draftLocked });
  transitionContext.current = { lines, selectedPriceListId, moneyUnit, loadingDraft, draftLocked };
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // A NEW draft starts from the workspace default, but an operator's own choice in the
  // select always wins: the catalog can arrive after they already picked a policy.
  const taxPolicyChosenByOperator = useRef(false);

  // The rate is workspace data, so the form reads it instead of embedding one. A
  // failure here leaves the legacy 9% baseline in place; it must not block a save
  // that the settings page may not have been opened for yet.
  useEffect(() => {
    let cancelled = false;

    const loadTaxPolicies = async () => {
      try {
        const response = await callAppRoute(TAX_POLICIES_ROUTE, {
          action: 'list',
        });

        if (cancelled || response.data.success !== true) {
          return;
        }

        const rows = readTaxPolicies(response.data);

        if (rows.length === 0) {
          return;
        }

        setTaxPolicies(rows);

        // An existing draft keeps the policy it was saved with (hydrated below); a new
        // draft must take the flagged default. Matching "the current code still exists"
        // was wrong: the legacy 9% row usually exists, so the default was never applied.
        setTaxPolicyCode((current) => {
          const next = selectInitialTaxPolicyCode({
            entries: rows,
            currentCode: current,
            keepCurrent: isRecordEdit || taxPolicyChosenByOperator.current,
          });

          // New drafts: push the workspace default onto lines that still hold the
          // bootstrap code so the first card matches the document default select.
          if (
            !isRecordEdit &&
            !taxPolicyChosenByOperator.current &&
            next !== current
          ) {
            setLines((existing) =>
              existing.map((line) =>
                line.taxPolicyCode === current
                  ? { ...line, taxPolicyCode: next }
                  : line,
              ),
            );
          }

          return next;
        });
      } catch (loadFailure) {
        // The save route validates the policy on the server; this panel only
        // needs a rate to preview with.
        console.error(
          'quotation-draft-form: tax policy load failed',
          loadFailure,
        );
      }
    };

    const loadRoundingRules = async () => {
      try {
        // Nest boundary — Dev /s GraphQL path is unreliable across worker images.
        const response = await callRoundingRulesNestAction({
          action: 'list',
        });

        if (cancelled || response.data.success !== true) {
          return;
        }

        let rows = readRoundingRules(response.data);

        if (rows.length === 0) {
          const bootstrapped = await callRoundingRulesNestAction({
            action: 'bootstrap',
          });

          if (cancelled || bootstrapped.data.success !== true) {
            return;
          }

          rows = readRoundingRules(bootstrapped.data);
        }

        if (rows.length === 0) {
          return;
        }

        setRoundingRules(rows);

        if (!isRecordEdit && !roundingRuleChosenByOperator.current) {
          const defaultRule = selectDefaultRoundingRule(rows);

          if (defaultRule !== null) {
            setRoundingRuleCode(defaultRule.id);
          }
        }
      } catch (loadFailure) {
        console.error(
          'quotation-draft-form: rounding rule load failed',
          loadFailure,
        );
      }
    };

    void loadTaxPolicies();
    void loadRoundingRules();

    const loadIssuerProfile = async () => {
      try {
        const response = await callQuotationIssuerProfileNestAction({
          action: 'get',
        });

        if (cancelled || !response.ok || response.data.success !== true) {
          return;
        }

        const profile =
          response.data.profile !== null &&
          typeof response.data.profile === 'object' &&
          !Array.isArray(response.data.profile)
            ? (response.data.profile as Record<string, unknown>)
            : {};

        setWorkspaceIssuerProfile({
          legalName:
            typeof profile.legalName === 'string'
              ? profile.legalName.trim()
              : '',
          nationalId:
            typeof profile.nationalId === 'string'
              ? profile.nationalId.trim()
              : '',
          economicCode:
            typeof profile.economicCode === 'string'
              ? profile.economicCode.trim()
              : '',
          address:
            typeof profile.address === 'string' ? profile.address.trim() : '',
          phone: typeof profile.phone === 'string' ? profile.phone.trim() : '',
          loaded: true,
        });
      } catch (loadFailure) {
        console.error(
          'quotation-draft-form: issuer profile load failed',
          loadFailure,
        );
      }
    };

    void loadIssuerProfile();

    return () => {
      cancelled = true;
    };
  }, [isRecordEdit]);

  // WS4: document currency from workspace catalog (phase-1 operational IRR only).
  useEffect(() => {
    let cancelled = false;

    const loadCurrencies = async () => {
      try {
        let response = await callAppRoute(QUOTATION_CURRENCIES_ROUTE, {
          action: 'list',
        });

        if (cancelled) {
          return;
        }

        let rows =
          response.data.success === true
            ? readDocumentCurrencies(response.data)
            : [];

        if (rows.length === 0) {
          response = await callAppRoute(QUOTATION_CURRENCIES_ROUTE, {
            action: 'bootstrap',
          });

          if (cancelled || response.data.success !== true) {
            return;
          }

          rows = readDocumentCurrencies(response.data);
        }

        if (rows.length === 0) {
          return;
        }

        setDocumentCurrencies(rows);
        setDocumentCurrencyCode((current) =>
          selectInitialDocumentCurrencyCode({
            entries: rows,
            currentCode: current,
            keepCurrent:
              isRecordEdit || documentCurrencyChosenByOperator.current,
          }),
        );
      } catch (loadFailure) {
        console.error(
          'quotation-draft-form: currency catalog load failed',
          loadFailure,
        );
      }
    };

    void loadCurrencies();

    return () => {
      cancelled = true;
    };
  }, [isRecordEdit]);

  useEffect(() => {
    let cancelled = false;

    const loadPriceLists = async () => {
      try {
        const rows = await loadNativePriceListOptions();
        if (cancelled) return;
        setPriceListOptions(rows);
        // No implicit default: base pricing is the explicit empty-list state.
      } catch (error) {
        if (!cancelled) {
          setPriceListOptions([]);
          setPriceListOptionsError(error instanceof Error ? error.message : 'دریافت فهرست‌های قیمت انجام نشد.');
        }
      } finally {
        if (!cancelled) setPriceListOptionsLoading(false);
      }
    };

    void loadPriceLists();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isRecordEdit) {
      return;
    }

    let cancelled = false;

    const hydrate = async () => {
      setLoadingDraft(true);
      setError(null);

      try {
        const result = await loadDraftForEdit(sourceRecordId, {
          execute: executeRecordGraphql,
        });

        if (cancelled) {
          return;
        }

        if (!result.ok) {
          setError(
            toPersianUiMessage(
              result.refusal.detail,
              'بارگذاری پیش‌فاکتور ممکن نشد؛ صفحه را دوباره باز کنید.',
            ),
          );
          return;
        }

        const draft: EditableDraft = result.value;

        setEditingQuotationId(draft.quotationId);
        setRecordVersion(draft.version);
        setName(draft.name);
        setPaymentTerms(draft.paymentTerms);
        setExpiresAt(draft.expiresAt ?? '');
        setPaymentDueDate(draft.paymentDueDate ?? '');
        setDeliveryTerms(draft.deliveryTerms ?? '');
        setDocumentNotes(draft.documentNotes ?? '');
        const memberId = (draft.sellerWorkspaceMemberId ?? '').trim() || null;
        const representativeId =
          (draft.salesRepresentativeId ?? '').trim() || null;
        const storedVisitor = (draft.visitorName ?? '').trim() || null;
        setSalesRepresentativeId(representativeId);
        setSalesRepresentativeLabel(
          representativeId !== null ? storedVisitor : null,
        );
        setSellerWorkspaceMemberId(representativeId === null ? memberId : null);
        setSellerSelectedLabel(
          representativeId === null && memberId !== null ? storedVisitor : null,
        );
        setLegacyVisitorName(
          representativeId === null && memberId === null ? storedVisitor : null,
        );
        setClearLegacySeller(false);
        const storedIssuer: IssuerFields = {
          legalName: (draft.issuerLegalName ?? '').trim(),
          nationalId: (draft.issuerNationalId ?? '').trim(),
          economicCode: (draft.issuerEconomicCode ?? '').trim(),
          address: (draft.issuerAddress ?? '').trim(),
          phone: (draft.issuerPhone ?? '').trim(),
        };
        setIssuerDraft(storedIssuer.legalName === '' ? null : storedIssuer);
        if (representativeId === null && memberId !== null && storedVisitor === null) {
          void callQuotationSellerPickerNestAction({
            action: 'page',
            selectedId: memberId,
            limit: 1,
          })
            .then((sellerRes) => {
              if (cancelled || !sellerRes.ok || sellerRes.data.success !== true) {
                return;
              }
              const selected =
                sellerRes.data.selectedOption !== null &&
                typeof sellerRes.data.selectedOption === 'object'
                  ? (sellerRes.data.selectedOption as Record<string, unknown>)
                  : null;
              if (
                typeof selected?.label === 'string' &&
                selected.label.trim() !== ''
              ) {
                setSellerSelectedLabel(selected.label.trim());
              }
            })
            .catch(() => {
              /* non-blocking label hydration */
            });
        }
        setSelectedPriceListId(draft.selectedPriceListId);
        setSelectedPriceListName(draft.selectedPriceListName);
        setMoneyUnit(draft.moneyUnit);
        setDocumentCurrencyCode(
          draft.currencyCode !== null && draft.currencyCode.trim() !== ''
            ? draft.currencyCode.trim().toUpperCase()
            : OPERATIONAL_DOCUMENT_CURRENCY_CODE,
        );
        setCustomerType(draft.customerType);
        setCustomerIds({
          personId: draft.personId,
          companyId: draft.companyId,
        });
        setCustomerLabels({
          PERSON: draft.customerType === 'PERSON' ? draft.customerLabel : null,
          COMPANY:
            draft.customerType === 'COMPANY' ? draft.customerLabel : null,
        });
        setDocumentDiscountKind(draft.documentDiscountKind);
        setDocumentDiscountPercentText(draft.documentDiscountPercentText);
        setDocumentDiscountAmountText(draft.documentDiscountAmountText);
        setTaxPolicyCode(
          draft.taxPolicy !== null && draft.taxPolicy.trim() !== ''
            ? draft.taxPolicy.trim()
            : DEFAULT_TAX_POLICY_ID,
        );
        setStoredTaxRate(
          readStoredTaxRate(
            draft.taxPolicy,
            draft.taxRateBasisPoints,
            draft.dutyRateBasisPoints,
          ),
        );
        const storedStep = parseStepRialsText(draft.roundingStepRials ?? '');
        if (
          draft.roundingRuleCode !== null &&
          draft.roundingRuleCode.trim() !== '' &&
          storedStep.ok
        ) {
          setRoundingRuleCode(draft.roundingRuleCode.trim());
          setStoredRoundingRule({
            code: draft.roundingRuleCode.trim(),
            name:
              draft.roundingRuleName !== null &&
              draft.roundingRuleName.trim() !== ''
                ? draft.roundingRuleName.trim()
                : draft.roundingRuleCode.trim(),
            stepRials: storedStep.value,
            recordId: draft.roundingRuleRecordId,
          });
          roundingRuleChosenByOperator.current = true;
        } else {
          // Legacy drafts without a snapshot keep whole-rial floor until the
          // operator explicitly picks a named rule.
          setRoundingRuleCode('STEP_1');
          setStoredRoundingRule({
            code: 'STEP_1',
            name: 'ریال صحیح',
            stepRials: 1n,
            recordId: null,
          });
        }
        const headerTaxPolicy =
          draft.taxPolicy !== null && draft.taxPolicy.trim() !== ''
            ? draft.taxPolicy.trim()
            : DEFAULT_TAX_POLICY_ID;

        setLines(
          draft.lines.map((line) => ({
            clientLineId: line.clientLineId,
            catalogItemId: line.catalogItemId,
            kind: line.kind,
            name: line.name,
            sku: null,
            description: line.description,
            unit: line.unit,
            unitRecordId: line.unitRecordId ?? null,
            quantityText: line.quantityText,
            unitPriceText: line.unitPriceText,
            discountKind: line.discountKind,
            discountPercentText: line.discountPercentText,
            discountAmountText: line.discountAmountText,
            // Legacy header-only drafts: copy document policy onto each line once.
            taxPolicyCode:
              line.taxPolicy !== null && line.taxPolicy.trim() !== ''
                ? line.taxPolicy.trim()
                : headerTaxPolicy,
            priceWarning: null,
            selectedPriceListId: line.selectedPriceListId,
            selectedPriceId: line.selectedPriceId,
            selectedPriceValidFrom: line.selectedPriceValidFrom,
            priceSourceKind: line.priceSourceKind ?? null,
          })),
        );

        if (!draft.contentEditable) {
          // The real lock lives on the server; this only stops the form from
          // offering a save that would be refused anyway.
          setDraftLocked(true);
        }
      } catch (loadFailure) {
        // A transport or GraphQL failure is not something an operator can act on.
        // The technical detail belongs in the console, the panel gets Persian.
        console.error('quotation-draft-form: draft load failed', loadFailure);

        if (!cancelled) {
          setError('بارگذاری پیش‌فاکتور ممکن نشد؛ صفحه را دوباره باز کنید.');
        }
      } finally {
        if (!cancelled) {
          setLoadingDraft(false);
        }
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [isRecordEdit, sourceRecordId]);

  // A preselected customer (create from a person/company) arrives as an id only.
  // The label is read back from the record so the panel never shows a raw id.
  useEffect(() => {
    if (isRecordEdit) {
      return;
    }

    const pending: { type: 'PERSON' | 'COMPANY'; id: string }[] = [];

    if (customerIds.personId !== null && customerLabels.PERSON === null) {
      pending.push({ type: 'PERSON', id: customerIds.personId });
    }

    if (customerIds.companyId !== null && customerLabels.COMPANY === null) {
      pending.push({ type: 'COMPANY', id: customerIds.companyId });
    }

    if (pending.length === 0) {
      return;
    }

    let cancelled = false;

    const resolveLabels = async () => {
      for (const entry of pending) {
        try {
          const response = await callAppRoute(SEARCH_CUSTOMERS_ROUTE, {
            customerType: entry.type,
            search: '',
            recordId: entry.id,
          });

          if (cancelled) {
            return;
          }

          const rows = Array.isArray(response.data.rows)
            ? response.data.rows
            : [];
          const row = rows.find(
            (candidate) =>
              typeof candidate === 'object' &&
              candidate !== null &&
              (candidate as { id?: unknown }).id === entry.id,
          ) as { label?: unknown } | undefined;

          if (typeof row?.label === 'string' && row.label.trim() !== '') {
            setCustomerLabels((current) => ({
              ...current,
              [entry.type]: row.label as string,
            }));
          }
        } catch {
          // The save validates the id on the server; a missing label is cosmetic.
        }
      }
    };

    void resolveLabels();

    return () => {
      cancelled = true;
    };
  }, [
    isRecordEdit,
    customerIds.personId,
    customerIds.companyId,
    customerLabels.PERSON,
    customerLabels.COMPANY,
  ]);

  const taxPolicyOptions = useMemo(() => {
    const active = taxPolicies.filter((policy) => policy.isActive);
    const selected = taxPolicies.find((policy) => policy.id === taxPolicyCode);

    if (selected !== undefined && !selected.isActive) {
      // Reopening a draft whose policy was later deactivated must still show the
      // rate it was saved with; the save route refuses to re-apply it.
      return [
        selected,
        ...active.filter((policy) => policy.id !== selected.id),
      ];
    }

    return active.length > 0 ? active : [legacyTaxPolicyEntry()];
  }, [taxPolicies, taxPolicyCode]);

  const selectedTaxPolicy = useMemo(() => {
    const fromCatalog =
      taxPolicies.find((policy) => policy.id === taxPolicyCode) ??
      (taxPolicyCode === DEFAULT_TAX_POLICY_ID ? legacyTaxPolicyEntry() : null);

    if (fromCatalog === null) {
      return null;
    }

    // The stored rates belong to the policy they were saved with; adopting a new
    // policy means adopting that policy's rates.
    if (storedTaxRate !== null && storedTaxRate.code === taxPolicyCode) {
      return {
        ...fromCatalog,
        rateBasisPoints: storedTaxRate.rateBasisPoints,
        dutyRateBasisPoints: storedTaxRate.dutyRateBasisPoints,
      };
    }

    return fromCatalog;
  }, [taxPolicies, taxPolicyCode, storedTaxRate]);

  const taxPolicyDefinition = useMemo(
    () =>
      selectedTaxPolicy === null
        ? null
        : {
            id: selectedTaxPolicy.id,
            label: selectedTaxPolicy.label,
            rateBasisPoints: selectedTaxPolicy.rateBasisPoints,
            dutyRateBasisPoints: selectedTaxPolicy.dutyRateBasisPoints,
            isExempt: selectedTaxPolicy.isExempt,
          },
    [selectedTaxPolicy],
  );

  const resolveLineTaxDefinition = (
    lineTaxPolicyCode: string,
  ): TaxPolicyDefinition | null => {
    if (
      taxPolicyDefinition !== null &&
      lineTaxPolicyCode === taxPolicyDefinition.id
    ) {
      return taxPolicyDefinition;
    }

    const fromCatalog = taxPolicies.find(
      (policy) => policy.id === lineTaxPolicyCode,
    );

    if (fromCatalog !== undefined) {
      return {
        id: fromCatalog.id,
        label: fromCatalog.label,
        rateBasisPoints: fromCatalog.rateBasisPoints,
        dutyRateBasisPoints: fromCatalog.dutyRateBasisPoints,
        isExempt: fromCatalog.isExempt,
      };
    }

    if (lineTaxPolicyCode === DEFAULT_TAX_POLICY_ID) {
      const legacy = resolveTaxPolicy(DEFAULT_TAX_POLICY_ID);

      return legacy.ok ? legacy.value : null;
    }

    return null;
  };

  const preview = useMemo(() => {
    const draftLines = lines.map((line) =>
      toDraftLineInput(
        line,
        moneyUnit,
        resolveLineTaxDefinition(line.taxPolicyCode),
      ),
    );

    const selectedRounding =
      findRoundingRuleByCode(
        roundingRules,
        roundingRuleCode ?? NO_COMMERCIAL_ROUNDING_RULE.id,
      ) ??
      (storedRoundingRule !== null &&
      storedRoundingRule.code === roundingRuleCode
        ? {
            recordId: storedRoundingRule.recordId ?? '',
            id: storedRoundingRule.code,
            label: storedRoundingRule.name,
            stepRials: storedRoundingRule.stepRials,
            isActive: true,
            isDefault: false,
            position: 0,
          }
        : null);

    return buildDraftQuotationPreview({
      quotationId: editingQuotationId,
      status: 'DRAFT',
      customerType,
      personId: customerType === 'PERSON' ? customerIds.personId : null,
      companyId: customerType === 'COMPANY' ? customerIds.companyId : null,
      name,
      paymentTerms,
      taxPolicy: taxPolicyCode,
      taxPolicyDefinition,
      currencyCode: documentCurrencyCode,
      documentDiscount: toDiscountInput(
        documentDiscountKind,
        documentDiscountPercentText,
        documentDiscountAmountText,
      ),
      displayMoneyUnit: moneyUnit,
      roundingRuleCode: selectedRounding?.id ?? roundingRuleCode,
      roundingRuleName: selectedRounding?.label ?? null,
      roundingStepRials: selectedRounding?.stepRials ?? 1n,
      roundingRuleRecordId: selectedRounding?.recordId || null,
      expiresAt: expiresAt.trim() || null,
      paymentDueDate: paymentDueDate.trim() || null,
      deliveryTerms: deliveryTerms.trim() || null,
      documentNotes: documentNotes.trim() || null,
      issuerLegalName: effectiveIssuer.legalName || null,
      issuerNationalId: effectiveIssuer.nationalId || null,
      issuerEconomicCode: effectiveIssuer.economicCode || null,
      issuerAddress: effectiveIssuer.address || null,
      issuerPhone: effectiveIssuer.phone || null,
      visitorName: null,
      sellerWorkspaceMemberId:
        salesRepresentativeId === null ? sellerWorkspaceMemberId : null,
      salesRepresentativeId,
      clearLegacySeller,
      selectedPriceListId,
      selectedPriceListName,
      lines: draftLines,
    });
  }, [
    lines,
    moneyUnit,
    customerType,
    customerIds,
    editingQuotationId,
    name,
    paymentTerms,
    taxPolicyCode,
    taxPolicyDefinition,
    taxPolicies,
    documentCurrencyCode,
    documentDiscountKind,
    documentDiscountPercentText,
    documentDiscountAmountText,
    roundingRules,
    roundingRuleCode,
    storedRoundingRule,
    expiresAt,
    paymentDueDate,
    deliveryTerms,
    documentNotes,
    sellerWorkspaceMemberId,
    salesRepresentativeId,
    effectiveIssuer,
    clearLegacySeller,
    selectedPriceListId,
    selectedPriceListName,
  ]);

  const summaryPlan =
    preview.partialPlan && preview.partialPlan.ok
      ? preview.partialPlan.value
      : null;
  const summaryRefusal =
    preview.partialPlan && !preview.partialPlan.ok
      ? preview.partialPlan.refusal.detail
      : null;

  const updateLine = (clientLineId: string, patch: Partial<LineDraft>) => {
    setLines((current) =>
      current.map((line) =>
        line.clientLineId === clientLineId ? { ...line, ...patch } : line,
      ),
    );
  };

  // Only an explicit operator-approved connection/group mapping is recommended.
  // Never silently reprice an existing draft or an already entered line.
  useEffect(() => {
    const customerId =
      customerType === 'PERSON' ? customerIds.personId : customerIds.companyId;
    let cancelled = false;
    setMappedPriceList(null);
    setCustomerPriceGroupId(null);
    if (!customerId) return;
    void callAppRoute(ACCOUNTING_CONNECTION_ROUTE, {
      action: 'customer-price-list',
      partyType: customerType,
      internalPartyId: customerId,
    })
      .then((response) => {
        if (cancelled || !response.ok || response.data.success !== true) return;
        const id =
          typeof response.data.priceListId === 'string'
            ? response.data.priceListId
            : '';
        const name =
          typeof response.data.priceListName === 'string'
            ? response.data.priceListName
            : '';
        if (typeof response.data.groupId === 'string' && response.data.groupId !== '') {
          setCustomerPriceGroupId(response.data.groupId);
        }
        if (id && name) setMappedPriceList({ id, name });
      })
      .catch(() => {
        /* leave explicit selection available */
      });
    return () => {
      cancelled = true;
    };
  }, [customerType, customerIds.personId, customerIds.companyId]);

  const selectedCustomer: CustomerSelection | null =
    customerType === 'PERSON'
      ? customerIds.personId === null
        ? null
        : {
            id: customerIds.personId,
            label: customerLabels.PERSON ?? 'در حال خواندن نام مشتری…',
          }
      : customerIds.companyId === null
        ? null
        : {
            id: customerIds.companyId,
            label: customerLabels.COMPANY ?? 'در حال خواندن نام مشتری…',
          };

  const onCustomerTypeChange = (nextType: 'PERSON' | 'COMPANY') => {
    if (nextType === customerType) {
      return;
    }

    // Drop the previous side so a PERSON id cannot ride along with COMPANY.
    setCustomerType(nextType);
    setCustomerIds({ personId: null, companyId: null });
    setCustomerLabels({ PERSON: null, COMPANY: null });
  };

  // Selecting a record is the only way a customer is set. The other side is
  // cleared so a stale relation can never be sent alongside the new one.
  const onSelectCustomer = (selection: CustomerSelection) => {
    setCustomerIds(
      customerType === 'PERSON'
        ? { personId: selection.id, companyId: null }
        : { personId: null, companyId: selection.id },
    );
    setCustomerLabels((current) => ({
      ...current,
      [customerType]: selection.label,
    }));
  };

  const applyCatalogSelection = (
    clientLineId: string,
    selection: CatalogComboboxSelection,
  ) => {
    updateLine(clientLineId, {
      catalogItemId: selection.catalogItemId,
      kind: selection.kind,
      name: selection.name,
      sku: selection.sku,
      description: selection.description,
      unit: selection.unit,
      unitRecordId: selection.unitRecordId ?? null,
      unitPriceText: selection.unitPriceText,
      priceSourceKind: selectedPriceListId ? 'LIST' : 'BASE',
      selectedPriceListId,
      selectedPriceId: selection.selectedPriceId,
      selectedPriceValidFrom: selection.selectedPriceValidFrom,
      priceWarning: selection.priceAvailable ? null : selection.priceMessage,
    });
  };

  const readPriceTransition = async (targetId: string | null, targetName: string | null): Promise<PriceTransition> => {
    const current = transitionContext.current;
    const ids = [...new Set(current.lines.flatMap(line => line.catalogItemId ? [line.catalogItemId] : []))];
    const quote = ids.length ? await loadNativeTransitionPrices(targetId, ids) : null;
    const prices = new Map(quote?.rows.map(row => [row.id, row]) ?? []);
    const rows = current.lines.filter(line => line.catalogItemId || line.name.trim() || line.unitPriceText.trim()).map(line => {
      if (!line.catalogItemId) return { lineId: line.clientLineId, next: line.unitPriceText, priceId: null, validFrom: null };
      const price = prices.get(line.catalogItemId);
      const converted = price?.unitPriceExact == null ? null : irrExactToInputText(price.unitPriceExact, current.moneyUnit);
      return { lineId: line.clientLineId, next: converted?.ok ? converted.value : null,
        priceId: price?.selectedPriceId ?? null, validFrom: price?.selectedPriceValidFrom ?? null };
    });
    return { targetId, targetName, originalLines: current.lines, originalListId: current.selectedPriceListId,
      unit: current.moneyUnit, signature: JSON.stringify([quote?.pricingDay, rows]), rows };
  };

  const transitionIsCurrent = (candidate: PriceTransition) => {
    const current = transitionContext.current;
    return !current.loadingDraft && !current.draftLocked && current.lines === candidate.originalLines &&
      current.selectedPriceListId === candidate.originalListId && current.moneyUnit === candidate.unit;
  };

  const requestPriceListChange = async (targetId: string | null, targetName: string | null) => {
    if (loadingDraft || draftLocked || saving || transitionPending.current || priceTransition || targetId === selectedPriceListId) return;
    if (targetId !== null && !priceListOptions.some(row => row.id === targetId)) return;
    if (!lines.some(line => line.catalogItemId || line.name.trim() || line.unitPriceText.trim())) {
      setSelectedPriceListId(targetId);
      setSelectedPriceListName(targetName);
      return;
    }
    transitionPending.current = true;
    setPendingPriceListChoice(targetId ?? '');
    setTransitionBusy(true);
    setError(null);
    try {
      const candidate = await readPriceTransition(targetId, targetName);
      if (!transitionIsCurrent(candidate)) throw new Error('ردیف‌ها تغییر کرده‌اند؛ پیش‌نمایش را دوباره دریافت کنید.');
      setPriceTransition(candidate);
    } catch (failure) {
      setPendingPriceListChoice(null);
      setError(failure instanceof Error ? failure.message : 'پیش‌نمایش قیمت دریافت نشد.');
    } finally {
      transitionPending.current = false;
      setTransitionBusy(false);
    }
  };

  const confirmPriceListChange = async () => {
    const candidate = priceTransition;
    if (!candidate || transitionPending.current || saving || !transitionIsCurrent(candidate) ||
        candidate.rows.some(row => row.next === null)) return;
    transitionPending.current = true;
    setTransitionBusy(true);
    try {
      const fresh = await readPriceTransition(candidate.targetId, candidate.targetName);
      if (!transitionIsCurrent(candidate) || fresh.signature !== candidate.signature) {
        setPriceTransition(null);
        setPendingPriceListChoice(null);
        throw new Error('ردیف‌ها یا قیمت‌ها تغییر کرده‌اند؛ پیش‌نمایش جدید دریافت کنید.');
      }
      const byLine = new Map(candidate.rows.map(row => [row.lineId, row]));
      setLines(candidate.originalLines.map(line => {
        const next = byLine.get(line.clientLineId);
        if (!line.catalogItemId || !next || next.next === null) return line;
        return { ...line, unitPriceText: next.next, priceSourceKind: candidate.targetId ? 'LIST' as const : 'BASE' as const, selectedPriceListId: candidate.targetId,
          selectedPriceId: next.priceId, selectedPriceValidFrom: next.validFrom, priceWarning: null };
      }));
      setSelectedPriceListId(candidate.targetId);
      setSelectedPriceListName(candidate.targetName);
      setPriceTransition(null);
      setPendingPriceListChoice(null);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'تأیید تغییر قیمت انجام نشد.');
    } finally {
      transitionPending.current = false;
      setTransitionBusy(false);
    }
  };

  const onSave = async () => {
    if (transitionPending.current || priceTransition) return;
    if (lines.some(line => line.catalogItemId && !line.priceSourceKind)) {
      setError('منشأ قیمت ردیف‌های قدیمی را با انتخاب مجدد کالا یا تأیید مبلغ دستی مشخص کنید.');
      return;
    }
    if (draftLocked || loadingDraft) {
      return;
    }

    if (lines.some((line) => !line.unitRecordId)) {
      setError(
        'واحد اندازه‌گیری همه ردیف‌ها باید در کاتالوگ تعیین و کالا مجدداً انتخاب شود.',
      );
      return;
    }

    if (!preview.canSave || !preview.fullPlan.ok) {
      setError(
        preview.fullPlan.ok
          ? PROBLEM_FALLBACK
          : preview.fullPlan.refusal.detail || PROBLEM_FALLBACK,
      );
      return;
    }

    setError(null);
    setSaving(true);

    try {
      const { callQuotationRoute } = readHostCommunicationApi();

      if (callQuotationRoute === null) {
        setError(
          'پل ارتباطی میزبان در دسترس نیست. صفحه را تازه کنید یا از نسخهٔ به‌روز فرانت استفاده کنید.',
        );
        return;
      }

      // Same session-cookie bridge as lifecycle: Nest needs the actor role for
      // RLS. The application-token logic function cannot supply that roleId.
      const atomicRequest = buildDraftQuotationSaveRequest(
        preview.fullPlan.value,
        recordVersion,
      );
      const response = asRecord(
        await callQuotationRoute({
          action: 'save-draft',
          payload: atomicRequest as unknown as Record<string, unknown>,
        }),
      );

      if (response?.success !== true) {
        setError(
          toPersianUiMessage(
            response?.message,
            PROBLEM_FALLBACK,
          ),
        );
        return;
      }

      const savedVersion =
        typeof response.version === 'number'
          ? response.version
          : recordVersion;

      // The write happens outside Apollo, so the list behind the panel would
      // keep the previous amount (or miss the new quotation) until a reload.
      await refreshRecordDataFromHost();

      if (editingQuotationId === null) {
        enqueueSnackbar({
          message: toPersianUiMessage(
            response.message,
            'پیش‌نویس ذخیره شد',
          ),
          variant: 'success',
        });
        closeSidePanel();
        return;
      }

      setRecordVersion(savedVersion);
      setIssuerDraft(effectiveIssuer);
      if (clearLegacySeller || salesRepresentativeId !== null) {
        setLegacyVisitorName(null);
        setClearLegacySeller(false);
      }
      if (salesRepresentativeId !== null) {
        setSellerWorkspaceMemberId(null);
        setSellerSelectedLabel(null);
      }
      enqueueSnackbar({
        message: 'تغییرات پیش‌نویس ذخیره شد',
        variant: 'success',
      });
    } catch (saveFailure) {
      console.error('quotation-draft-form: save failed', saveFailure);
      setError('ارتباط با سرور برقرار نشد');
    } finally {
      setSaving(false);
    }
  };

  const customerHint =
    selectedCustomer === null
      ? `تا وقتی یک مشتری ${customerTypeLabel(customerType)} واقعی انتخاب نشود، ذخیره ممکن نیست.`
      : editingQuotationId !== null
        ? 'مشتری متصل به این پیش‌فاکتور؛ با «تغییر» می‌توانید آن را عوض کنید.'
        : sourceRecordId === ''
          ? 'مشتری از میان رکوردهای واقعی CRM انتخاب می‌شود.'
          : 'مشتری از رکوردی گرفته شده که فرم از آن باز شده است.';

  const isFormLocked = loadingDraft || draftLocked;
  const canSave = preview.canSave && !saving && !isFormLocked && !transitionBusy && !priceTransition;
  const formSectionStyle: CSSProperties = isFormLocked
    ? { ...styles.section, opacity: 0.6, pointerEvents: 'none' }
    : styles.section;

  const issuerDiffersFromWorkspace =
    workspaceIssuerProfile.loaded &&
    ISSUER_FIELD_LABELS.some(
      ({ key }) => effectiveIssuer[key] !== workspaceIssuerProfile[key],
    );

  const loadSalesRepresentativeOptions: ComboboxLoader = async (
    search,
    offset,
  ) => {
    const response = await callQuotationSellerPickerNestAction({
      action: 'sales-representative-page',
      search,
      offset,
      limit: 50,
    });
    const data = asRecord(response.data);
    if (!response.ok || data?.success !== true || !Array.isArray(data.items)) {
      throw new Error('دریافت فهرست مسئولان فروش انجام نشد.');
    }
    const options = data.items.flatMap((raw) => {
      const row = asRecord(raw);
      const id = typeof row?.id === 'string' ? row.id.trim().toLowerCase() : '';
      const label = typeof row?.label === 'string' ? row.label.trim() : '';
      const code = typeof row?.code === 'string' ? row.code.trim() : '';
      return id && label
        ? [{ id, label, ...(code ? { detail: `کد ${code}` } : {}) }]
        : [];
    });
    return {
      options,
      nextOffset:
        typeof data.nextOffset === 'number' ? data.nextOffset : null,
    };
  };

  // Insert directly after the pressed row: the operator keeps their place, and the
  // new empty line appears where the catalogue selection is about to happen.
  const addLineAfter = (clientLineId: string) =>
    setLines((current) => {
      const index = current.findIndex(
        (entry) => entry.clientLineId === clientLineId,
      );
      const next = [...current];

      next.splice(
        index < 0 ? current.length : index + 1,
        0,
        newLine(taxPolicyCode),
      );

      return next;
    });

  return (
    <div style={styles.root} className="qd-form" dir="rtl">
      <style>{RESPONSIVE_FORM_CSS}</style>
      <div style={styles.scrollBody}>
        <div className="qd-content">
        {isRecordEdit ? (
          <header style={styles.header}>
            <h2 style={styles.title}>
              {editingQuotationId !== null ? 'ویرایش پیش‌نویس' : 'پیش‌فاکتور'}
            </h2>
          </header>
        ) : null}

        {loadingDraft ? (
          <p style={styles.meta}>در حال بارگذاری پیش‌فاکتور…</p>
        ) : null}
        {draftLocked ? (
          <p style={styles.warning}>
            این پیش‌فاکتور دیگر پیش‌نویس نیست و ویرایش مستقیم آن مجاز نیست؛ برای
            تغییر وضعیت از تب «اقدامات» استفاده کنید.
          </p>
        ) : null}

        <section style={formSectionStyle} className="qd-section qd-identity">
          <div className="qd-section-heading">
            <h3 style={styles.sectionTitle}>هویت و مشخصات پیش‌فاکتور</h3>
            <span className="qd-section-note">{customerHint}</span>
          </div>
          <div className="qd-grid qd-grid-3">
            <label style={styles.label}>
              عنوان
              <input
                style={styles.input}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label style={styles.label}>
              نوع مشتری
              <select
                style={styles.input}
                value={customerType}
                onChange={(event) =>
                  onCustomerTypeChange(
                    event.target.value as 'PERSON' | 'COMPANY',
                  )
                }
              >
                <option value="PERSON">حقیقی</option>
                <option value="COMPANY">حقوقی</option>
              </select>
            </label>
            <label style={styles.label}>
              مشتری {customerTypeLabel(customerType)}
              <CustomerPicker
                customerType={customerType}
                selected={selectedCustomer}
                onSelect={onSelectCustomer}
                disabled={isFormLocked}
                fieldLabel={customerTypeLabel(customerType)}
              />
            </label>
          </div>
          <div className="qd-grid qd-grid-2">
            <div style={styles.label} className="qd-field">
              <span>مسئول فروش</span>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <SearchableCombobox
                    label="مسئول فروش"
                    value={salesRepresentativeId ?? ''}
                    selectedLabel={
                      salesRepresentativeLabel ??
                      sellerSelectedLabel ??
                      (clearLegacySeller ? undefined : legacyVisitorName) ??
                      undefined
                    }
                    placeholder="انتخاب مسئول فروش…"
                    disabled={isFormLocked}
                    loadPage={loadSalesRepresentativeOptions}
                    onChange={(option) => {
                      setSalesRepresentativeId(option.id);
                      setSalesRepresentativeLabel(option.label);
                      setClearLegacySeller(false);
                    }}
                  />
                </div>
                {!isFormLocked &&
                (salesRepresentativeId !== null ||
                  sellerWorkspaceMemberId !== null ||
                  (legacyVisitorName !== null && !clearLegacySeller)) ? (
                  <button
                    type="button"
                    aria-label="حذف مسئول فروش"
                    style={{
                      ...styles.input,
                      width: 'auto',
                      cursor: 'pointer',
                      padding: '0 10px',
                      whiteSpace: 'nowrap',
                    }}
                    onClick={() => {
                      setSalesRepresentativeId(null);
                      setSalesRepresentativeLabel(null);
                      setSellerWorkspaceMemberId(null);
                      setSellerSelectedLabel(null);
                      if (legacyVisitorName !== null) {
                        setClearLegacySeller(true);
                      }
                    }}
                  >
                    حذف
                  </button>
                ) : null}
              </div>
            </div>
            <label style={styles.label}>
              یادداشت سند
              <textarea
                style={{ ...styles.input, minHeight: 36, resize: 'vertical' }}
                value={documentNotes}
                onChange={(event) => setDocumentNotes(event.target.value)}
              />
            </label>
          </div>

          <div
            data-testid="draft-issuer-card"
            style={{
              marginTop: 8,
              padding: '10px 12px',
              borderRadius: 8,
              border: '1px solid var(--qd-border)',
              background: 'var(--qd-canvas)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <strong style={{ fontSize: 12 }}>مشخصات صادرکننده</strong>
              {!isFormLocked && issuerDiffersFromWorkspace ? (
                <button
                  type="button"
                  data-testid="restore-issuer-defaults"
                  style={{
                    ...styles.input,
                    width: 'auto',
                    height: 30,
                    padding: '0 10px',
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                  onClick={() => setIssuerDraft(null)}
                >
                  بازگردانی پیش‌فرض فضای کاری
                </button>
              ) : null}
            </div>
            <div className="qd-grid qd-grid-4">
              {ISSUER_FIELD_LABELS.map(({ key, label, ltr }) => (
                <label
                  key={key}
                  style={{
                    ...styles.label,
                    ...(key === 'address' ? { gridColumn: '1 / -1' } : {}),
                  }}
                >
                  {label}
                  <input
                    style={{
                      ...styles.input,
                      ...(ltr ? { direction: 'ltr', textAlign: 'right' } : {}),
                    }}
                    value={effectiveIssuer[key]}
                    disabled={isFormLocked}
                    aria-label={`${label} صادرکننده`}
                    onChange={(event) =>
                      setIssuerDraft({
                        ...effectiveIssuer,
                        [key]: event.target.value,
                      })
                    }
                  />
                </label>
              ))}
            </div>
            {effectiveIssuer.legalName.trim() === '' ? (
              <span style={{ ...styles.meta, color: '#b45309' }}>
                برای صدور پیش‌فاکتور، نام قانونی صادرکننده لازم است.
              </span>
            ) : null}
          </div>
        </section>

        <section style={formSectionStyle} className="qd-section qd-controls">
          <div className="qd-section-heading">
            <h3 style={styles.sectionTitle}>کنترل‌های مالی و تجاری</h3>
          </div>
          <div className="qd-grid qd-grid-3">
            <label style={styles.label}>
              شرایط پرداخت
              <input
                style={styles.input}
                value={paymentTerms}
                disabled={isFormLocked}
                onChange={(event) => setPaymentTerms(event.target.value)}
              />
            </label>
            <label style={styles.label}>
              سررسید پرداخت
              <QuotationDateField
                label="سررسید پرداخت"
                value={paymentDueDate}
                disabled={isFormLocked}
                onValueChange={setPaymentDueDate}
              />
            </label>
            <label style={styles.label}>
              فهرست قیمت
              <select
                style={styles.input}
                value={pendingPriceListChoice ?? selectedPriceListId ?? ''}
                disabled={isFormLocked || saving || transitionBusy || priceTransition !== null || priceListOptionsLoading || priceListOptionsError !== null}
                onChange={(event) => {
                  const nextId = event.target.value.trim();
                  const match = priceListOptions.find(
                    (row) => row.id === nextId,
                  );

                  void requestPriceListChange(nextId === '' ? null : nextId, match?.name ?? null);
                }}
              >
                <option value="">قیمت پایه — بدون فهرست</option>
                {selectedPriceListId && !priceListOptions.some(row => row.id === selectedPriceListId) ? (
                  <option value={selectedPriceListId} disabled>
                    {selectedPriceListName ?? 'فهرست ذخیره‌شده'} — {priceListOptionsLoading ? 'در حال بررسی' : 'در دسترس نیست'}
                  </option>
                ) : null}
                {priceListOptions.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                    {row.isDefault ? ' — پیش‌فرض' : ''}
                    {mappedPriceList?.id === row.id
                      ? ' — گروه قیمتی مشتری'
                      : ''}
                  </option>
                ))}
              </select>
              {priceListOptionsError ? <span role="alert">{priceListOptionsError}</span> : null}
            </label>
          </div>
          {customerPriceGroupId !== null && mappedPriceList ? (
            <p data-testid="customer-price-group-suggestion" style={styles.meta}>
              فهرست پیشنهادی برای این مشتری: {mappedPriceList.name}
            </p>
          ) : null}
          {mappedPriceList && mappedPriceList.id !== selectedPriceListId &&
          priceListOptions.some(row => row.id === mappedPriceList.id) ? (
            <button
              type="button"
              style={styles.secondaryButton}
              disabled={isFormLocked || saving || transitionBusy || priceTransition !== null}
              onClick={() => void requestPriceListChange(mappedPriceList.id, mappedPriceList.name)}
            >
              انتخاب فهرست گروه مشتری: {mappedPriceList.name}
            </button>
          ) : null}
          {transitionBusy ? <p role="status" style={styles.meta}>در حال بررسی قیمت ردیف‌ها…</p> : null}
          {priceTransition ? (
            <section aria-label="پیش‌نمایش تغییر فهرست قیمت" dir="rtl" style={styles.lineCard}>
              <strong>تغییر فهرست به: {priceTransition.targetName ?? 'قیمت پایه'}</strong>
              <p style={styles.meta}>تمام قیمت‌های کاتالوگی، حتی قیمت‌های ویرایش‌شده، فقط با تأیید شما جایگزین می‌شوند. ردیف دستی بدون کالا حفظ می‌شود.</p>
              <div style={{ overflowX: 'auto', maxHeight: 280 }}>
                <table style={{ width: '100%', textAlign: 'start', fontSize: 12 }}>
                  <thead><tr><th>ردیف</th><th>قیمت قبلی ({priceTransition.unit === 'IRR' ? 'ریال' : 'تومان'})</th><th>قیمت جدید</th></tr></thead>
                  <tbody>{priceTransition.rows.map(row => {
                    const line = priceTransition.originalLines.find(entry => entry.clientLineId === row.lineId);
                    return <tr key={row.lineId}><td>{line?.name || 'ردیف دستی'}</td><td>{line?.unitPriceText || '—'}</td>
                      <td>{row.next === null ? 'قیمت معتبر در دسترس نیست' : row.next || '—'}</td></tr>;
                  })}</tbody>
                </table>
              </div>
              {priceTransition.rows.some(row => row.next === null) ? <p role="alert" style={styles.warning}>تا تعیین قیمت معتبر همه کالاها، تغییر فهرست ممکن نیست. هیچ ردیفی حذف نمی‌شود.</p> : null}
              {!transitionIsCurrent(priceTransition) ? <p role="alert" style={styles.warning}>اطلاعات فرم تغییر کرده است؛ لغو و دوباره پیش‌نمایش کنید.</p> : null}
              <div style={styles.row}>
                <button type="button" style={styles.secondaryButton} disabled={transitionBusy} onClick={() => { setPriceTransition(null); setPendingPriceListChoice(null); }}>لغو</button>
                <button type="button" style={styles.primaryButton} disabled={transitionBusy || !transitionIsCurrent(priceTransition) || priceTransition.rows.some(row => row.next === null)} onClick={() => void confirmPriceListChange()}>تأیید تغییر قیمت‌ها</button>
              </div>
            </section>
          ) : null}
          <div className="qd-grid qd-grid-4">
            <label style={styles.label}>
              اعتبار پیش‌فاکتور تا
              <QuotationDateField
                label="اعتبار پیش‌فاکتور تا"
                value={expiresAt}
                disabled={isFormLocked}
                onValueChange={setExpiresAt}
              />
            </label>
            <label style={styles.label}>
              ارز سند
              <select
                style={styles.input}
                value={documentCurrencyCode}
                disabled={isFormLocked}
                onChange={(event) => {
                  documentCurrencyChosenByOperator.current = true;
                  setDocumentCurrencyCode(event.target.value.toUpperCase());
                }}
              >
                {(!MULTI_CURRENCY_DOCUMENTS
                  ? [
                      documentCurrencies.find(
                        (currency) =>
                          currency.code === OPERATIONAL_DOCUMENT_CURRENCY_CODE,
                      ) ?? {
                        code: OPERATIONAL_DOCUMENT_CURRENCY_CODE,
                        name: 'ریال ایران',
                        isDefault: true,
                        isActive: true,
                      },
                    ]
                  : documentCurrencies.length > 0
                    ? documentCurrencies.filter(
                        (currency) =>
                          currency.isActive ||
                          currency.code === documentCurrencyCode,
                      )
                    : [
                        {
                          code: OPERATIONAL_DOCUMENT_CURRENCY_CODE,
                          name: 'ریال ایران',
                          isDefault: true,
                          isActive: true,
                        },
                      ]
                ).map((currency) => (
                  <option key={currency.code} value={currency.code}>
                    {currency.name} ({currency.code})
                    {currency.isDefault ? ' — پیش‌فرض' : ''}
                    {currency.isActive ? '' : ' — غیرفعال'}
                  </option>
                ))}
              </select>
            </label>
            <label style={styles.label}>
              نمایش مبلغ به
              <select
                style={styles.input}
                value={moneyUnit}
                onChange={(event) =>
                  setMoneyUnit(event.target.value as MoneyUnit)
                }
              >
                <option value="TOMAN">تومان</option>
                <option value="IRR">ریال</option>
              </select>
            </label>
            <label style={styles.label}>
              مبنای رُند کردن
              <select
                value={roundingRuleCode ?? NO_COMMERCIAL_ROUNDING_RULE.id}
                onChange={(event) => {
                  roundingRuleChosenByOperator.current = true;
                  setRoundingRuleCode(event.target.value || null);
                }}
                style={styles.input}
                disabled={isFormLocked}
              >
                <option value={NO_COMMERCIAL_ROUNDING_RULE.id}>
                  بدون رند کردن (تا ریال)
                </option>
                {storedRoundingRule !== null &&
                storedRoundingRule.code !== NO_COMMERCIAL_ROUNDING_RULE.id &&
                !roundingRules.some(
                  (rule) => rule.id === storedRoundingRule.code,
                ) ? (
                  <option value={storedRoundingRule.code}>
                    {storedRoundingRule.name} (
                    {formatExactDecimalForPeople(
                      storedRoundingRule.stepRials.toString(),
                    )}{' '}
                    ریال)
                  </option>
                ) : null}
                {roundingRules
                  .filter((rule) => rule.isActive)
                  .map((rule) => (
                    <option key={rule.id} value={rule.id}>
                      {rule.label} (
                      {formatExactDecimalForPeople(
                        rule.stepRials.toString(),
                      )}{' '}
                      ریال)
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <div className="qd-grid qd-grid-3">
            <label style={styles.label}>
              شرایط تحویل
              <input
                style={styles.input}
                value={deliveryTerms}
                onChange={(event) => setDeliveryTerms(event.target.value)}
              />
            </label>
            <label style={styles.label}>
              نوع تخفیف کل
              <select
                style={styles.input}
                value={documentDiscountKind}
                onChange={(event) =>
                  setDocumentDiscountKind(event.target.value as DiscountKind)
                }
              >
                <option value="NONE">بدون تخفیف</option>
                <option value="RATE">درصدی</option>
                <option value="AMOUNT">مبلغی</option>
              </select>
            </label>
            {documentDiscountKind === 'RATE' ? (
              <label style={styles.label} className="qd-field">
                درصد تخفیف کل
                <PersianPlainNumberInput
                  style={styles.input}
                  kind="rate"
                  value={documentDiscountPercentText}
                  onValueChange={setDocumentDiscountPercentText}
                />
              </label>
            ) : null}
            {documentDiscountKind === 'AMOUNT' ? (
              <label style={styles.label} className="qd-field">
                مبلغ تخفیف کل
                <MoneyAmountInput
                  style={styles.input}
                  value={documentDiscountAmountText}
                  onValueChange={setDocumentDiscountAmountText}
                />
              </label>
            ) : null}
          </div>
        </section>

        <section style={formSectionStyle} className="qd-section qd-lines">
          <div className="qd-section-heading">
            <h3 style={styles.sectionTitle}>ردیف‌های کالا و خدمت</h3>
            <span className="qd-section-note">{formatExactDecimalForPeople(String(lines.length))} ردیف</span>
          </div>

          {lines.map((line, index) => {
            const linePreview = preview.linePreviews[index];
            const plannedLine = summaryPlan?.lines.find(
              (entry) => entry.clientLineId === line.clientLineId,
            );

            return (
              <div
                key={line.clientLineId}
                style={styles.lineCard}
                className="qd-line-card"
              >
                <div style={styles.lineHeader}>
                  <strong style={styles.lineTitle}>ردیف {index + 1}</strong>
                  {line.sku ? (
                    <span style={styles.badge} dir="ltr">
                      {line.sku}
                    </span>
                  ) : null}
                </div>

                <label style={styles.fieldLabel}>
                  عنوان کالا / خدمت
                  <CatalogItemCombobox
                    moneyUnit={moneyUnit}
                    priceListId={selectedPriceListId}
                    selectedLabel={line.name}
                    onSelect={(selection) =>
                      applyCatalogSelection(line.clientLineId, selection)
                    }
                  />
                </label>

                {line.catalogItemId ? (
                  <p style={styles.meta}>
                    {line.kind === 'SERVICE' ? 'خدمت' : 'کالا'} ·{' '}
                    {line.unitRecordId ? line.unit : 'واحد نیازمند تعیین مرجع'}
                  </p>
                ) : null}

                {line.catalogItemId ? (
                  <p style={styles.meta}>منشأ قیمت: {line.priceSourceKind === 'BASE' ? 'قیمت پایه' : line.priceSourceKind === 'LIST' ? 'فهرست قیمت' : line.priceSourceKind === 'MANUAL' ? 'دستی' : 'نامشخص (قدیمی)'}</p>
                ) : null}
                {line.catalogItemId && line.priceSourceKind === null ? (
                  <button type="button" style={styles.secondaryButton} disabled={isFormLocked || saving || transitionBusy}
                    onClick={() => updateLine(line.clientLineId, { priceSourceKind: 'MANUAL', selectedPriceListId: null, selectedPriceId: null, selectedPriceValidFrom: null, priceWarning: null })}>
                    تأیید مبلغ فعلی به عنوان قیمت دستی
                  </button>
                ) : null}
                {line.priceWarning ? (
                  <p style={styles.warning}>{line.priceWarning}</p>
                ) : null}

                <div className="qd-grid qd-grid-4">
                  <label style={styles.fieldLabel}>
                    تعداد
                    <PersianPlainNumberInput
                      style={styles.fieldInput}
                      value={line.quantityText}
                      onValueChange={(quantityText) =>
                        updateLine(line.clientLineId, { quantityText })
                      }
                    />
                  </label>
                  <label style={styles.fieldLabel}>
                    قیمت واحد
                    <MoneyAmountInput
                      style={styles.fieldInput}
                      value={line.unitPriceText}
                      onValueChange={(unitPriceText) =>
                        setLines((current) =>
                          current.map((entry) => {
                            if (entry.clientLineId !== line.clientLineId) return entry;
                            const previous = parseMoneyInput(entry.unitPriceText, moneyUnit);
                            const next = parseMoneyInput(unitPriceText, moneyUnit);
                            const sameAmount =
                              previous.ok && next.ok &&
                              previous.value.irrMicros === next.value.irrMicros;
                            return {
                              ...entry,
                              unitPriceText,
                              ...(sameAmount ? {} : {
                                priceSourceKind: 'MANUAL' as const,
                                selectedPriceListId: null,
                                selectedPriceId: null,
                                selectedPriceValidFrom: null,
                                priceWarning: null,
                              }),
                            };
                          }),
                        )
                      }
                    />
                  </label>
                  <label style={styles.fieldLabel}>
                    تخفیف ردیف
                    <select
                      style={styles.fieldInput}
                      value={line.discountKind}
                      onChange={(event) =>
                        updateLine(line.clientLineId, {
                          discountKind: event.target.value as DiscountKind,
                        })
                      }
                    >
                      <option value="NONE">بدون تخفیف</option>
                      <option value="RATE">درصدی</option>
                      <option value="AMOUNT">مبلغی</option>
                    </select>
                  </label>
                  {line.discountKind === 'RATE' ? (
                    <label style={styles.fieldLabel}>
                      درصد تخفیف
                      <PersianPlainNumberInput
                        style={styles.fieldInput}
                        kind="rate"
                        value={line.discountPercentText}
                        onValueChange={(discountPercentText) =>
                          updateLine(line.clientLineId, {
                            discountPercentText,
                          })
                        }
                      />
                    </label>
                  ) : null}
                  {line.discountKind === 'AMOUNT' ? (
                    <label style={styles.fieldLabel}>
                      مبلغ تخفیف
                      <MoneyAmountInput
                        style={styles.fieldInput}
                        value={line.discountAmountText}
                        onValueChange={(discountAmountText) =>
                          updateLine(line.clientLineId, {
                            discountAmountText,
                          })
                        }
                      />
                    </label>
                  ) : null}
                  <label style={styles.fieldLabel}>
                    سیاست مالیات و عوارض
                    <select
                      style={styles.fieldInput}
                      value={line.taxPolicyCode}
                      disabled={isFormLocked}
                      onChange={(event) =>
                        updateLine(line.clientLineId, {
                          taxPolicyCode: event.target.value,
                        })
                      }
                    >
                      {taxPolicyOptions.map((policy) => (
                        <option key={policy.id} value={policy.id}>
                          {policy.label}
                          {policy.isExempt ? ' — معاف' : ''}
                          {policy.isActive ? '' : ' — غیرفعال'}
                        </option>
                      ))}
                      {taxPolicyOptions.every(
                        (policy) => policy.id !== line.taxPolicyCode,
                      ) ? (
                        <option value={line.taxPolicyCode} dir="ltr">
                          {line.taxPolicyCode}
                        </option>
                      ) : null}
                    </select>
                  </label>
                </div>

                {plannedLine ? (
                  <div style={styles.lineTotals} className="qd-line-totals">
                    <div style={styles.lineTotalRow}>
                      <span>خالص مشمول مالیات</span>
                      <strong>
                        {formatPlanAmount(
                          plannedLine.amounts.netMicros,
                          moneyUnit,
                        )}
                      </strong>
                    </div>
                    <div style={styles.lineTotalRow}>
                      <span>مالیات</span>
                      <strong>
                        {formatPlanAmount(
                          plannedLine.amounts.taxOnlyMicros,
                          moneyUnit,
                        )}
                      </strong>
                    </div>
                    <div style={styles.lineTotalRow}>
                      <span>عوارض</span>
                      <strong>
                        {formatPlanAmount(
                          plannedLine.amounts.dutyMicros,
                          moneyUnit,
                        )}
                      </strong>
                    </div>
                    <div style={styles.lineTotalRow}>
                      <span>جمع ردیف</span>
                      <strong>
                        {formatPlanAmount(
                          plannedLine.amounts.totalMicros,
                          moneyUnit,
                        )}
                      </strong>
                    </div>
                  </div>
                ) : null}

                {linePreview && !linePreview.ok ? (
                  <p style={styles.lineError}>{linePreview.detail}</p>
                ) : null}

                <div className="qd-line-actions">
                {lines.length > 1 ? (
                  <button
                    type="button"
                    style={styles.linkButton}
                    onClick={() =>
                      setLines((current) =>
                        current.filter(
                          (entry) => entry.clientLineId !== line.clientLineId,
                        ),
                      )
                    }
                  >
                    حذف ردیف
                  </button>
                ) : null}

                {/* Repeated under every row so adding the next one never needs a scroll up. */}
                <button
                  type="button"
                  className="qd-add-line"
                  style={styles.addLineButton}
                  onClick={() => addLineAfter(line.clientLineId)}
                >
                  + افزودن ردیف
                </button>
                </div>
              </div>
            );
          })}
        </section>

        {error ? <p style={styles.error}>{error}</p> : null}
        <section style={styles.totalsBox} className="qd-section qd-financial-summary">
          <h3 style={styles.sectionTitle}>خلاصه مالی</h3>
          {summaryPlan ? (
            <>
              <div className="qd-totals-grid">
                <div style={styles.statBlock}>
                  <span style={styles.statLabel}>جمع مبلغ ردیف‌ها</span>
                  <strong>{summaryPlan.displayGross}</strong>
                </div>
                <div style={styles.statBlock}>
                  <span style={styles.statLabel}>تخفیف ردیف‌ها</span>
                  <strong>{summaryPlan.displayLineDiscount}</strong>
                </div>
                <div style={styles.statBlock}>
                  <span style={styles.statLabel}>تخفیف کل سند</span>
                  <strong>{summaryPlan.displayDocumentDiscount}</strong>
                </div>
                <div style={styles.statBlock}>
                  <span style={styles.statLabel}>جمع خالص پس از تخفیف‌ها</span>
                  <strong>{summaryPlan.displayNet}</strong>
                </div>
                <div style={styles.statBlock}>
                  <span style={styles.statLabel}>مالیات</span>
                  <strong>{summaryPlan.displayTaxOnly}</strong>
                </div>
                <div style={styles.statBlock}>
                  <span style={styles.statLabel}>عوارض</span>
                  <strong>{summaryPlan.displayDuty}</strong>
                </div>
                <div style={styles.statBlock}>
                  <span style={styles.statLabel}>
                    کسر بابت رُند ({summaryPlan.displayRoundingStepLabel})
                  </span>
                  <strong>{summaryPlan.displayRounding}</strong>
                </div>
              </div>
              {!isFormLocked && summaryPlan.currencyCode === 'IRR' &&
              summaryPlan.totalExact !== summaryPlan.preRoundTotalExact ? (
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <p style={styles.warning}>
                    اختلاف رند در سند ثبت می‌شود؛ انتقال آن به آسان هنوز تأیید نشده است.
                  </p>
                  {summaryPlan.roundingStepRials !== '1' ? (
                    <button
                      type="button"
                      style={styles.secondaryButton}
                      disabled={saving || transitionBusy || priceTransition !== null}
                      onClick={() => {
                        roundingRuleChosenByOperator.current = true;
                        setRoundingRuleCode(NO_COMMERCIAL_ROUNDING_RULE.id);
                      }}
                    >
                      انتخاب بدون رند کردن
                    </button>
                  ) : null}
                </div>
              ) : null}
              {!preview.canSave ? (
                <p style={styles.meta}>
                  جمع بالا مربوط به ردیف‌های معتبر است. تا تکمیل همهٔ ردیف‌ها
                  ذخیره ممکن نیست.
                </p>
              ) : null}
            </>
          ) : (
            <p style={styles.meta}>
              {summaryRefusal ??
                'پس از انتخاب حداقل یک کالای معتبر، خلاصه مالی اینجا نمایش داده می‌شود.'}
            </p>
          )}
        </section>
        </div>
      </div>

      <div style={styles.stickyFooter}>
        <div className="qd-footer-content">
          <div style={styles.payable} className="qd-payable">
            <span>{summaryPlan && !preview.canSave ? 'جمع موقت ردیف‌های معتبر' : 'مبلغ نهایی قابل پرداخت'}</span>
            <strong>{summaryPlan?.displayTotal ?? '—'}</strong>
          </div>
        <div style={styles.actions} className="qd-actions">
          {isRecordEdit ? null : (
            <button
              type="button"
              style={styles.secondaryButton}
              onClick={closeSidePanel}
            >
              بستن
            </button>
          )}
          <button
            type="button"
            style={{
              ...styles.primaryButton,
              opacity: canSave ? 1 : 0.55,
              cursor: canSave ? 'pointer' : 'not-allowed',
            }}
            disabled={!canSave}
            onClick={() => void onSave()}
          >
            {saving
              ? 'در حال ذخیره…'
              : editingQuotationId !== null
                ? 'ذخیره تغییرات'
                : 'ذخیره پیش‌نویس'}
          </button>
        </div>
        </div>
      </div>
    </div>
  );
};

const styles: Record<string, CSSProperties> = {
  root: {
    display: 'flex', flexDirection: 'column', height: '100%',
    minHeight: 0, minWidth: 0, fontFamily: 'inherit',
    background: 'var(--qd-canvas)', color: 'var(--qd-text)',
  },
  scrollBody: {
    flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden',
    padding: 12,
  },
  header: { display: 'flex', flexDirection: 'column', gap: 4 },
  title: { margin: 0, fontSize: 17, fontWeight: 700 },
  section: { display: 'flex', flexDirection: 'column', gap: 9, minWidth: 0 },
  sectionTitle: { margin: 0, fontSize: 14, fontWeight: 700 },
  label: {
    display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12,
    fontWeight: 500, color: 'var(--qd-muted)', flex: 1, minWidth: 0,
  },
  fieldLabel: {
    display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12,
    fontWeight: 600, color: 'var(--qd-text)', flex: 1, minWidth: 0,
  },
  input: {
    width: '100%', minWidth: 0, minHeight: 'var(--qd-control-height)', boxSizing: 'border-box',
    padding: '6px 9px', borderRadius: 6, border: '1px solid var(--qd-border)',
    fontFamily: 'inherit', fontSize: 13, color: 'var(--qd-text)', background: 'var(--qd-surface)',
  },
  fieldInput: {
    width: '100%', minWidth: 0, minHeight: 'var(--qd-control-height)', boxSizing: 'border-box',
    padding: '6px 9px', borderRadius: 6, border: '1px solid var(--qd-border)',
    fontFamily: 'inherit', fontSize: 13, color: 'var(--qd-text)', background: 'var(--qd-surface)',
  },
  row: { display: 'flex', gap: 8, minWidth: 0, flexWrap: 'wrap' },
  meta: { margin: 0, fontSize: 11, color: 'var(--qd-muted)', lineHeight: 1.5 },
  lineCard: {
    border: '1px solid var(--qd-border)', borderRadius: 8, padding: 10,
    display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0,
    background: 'var(--qd-canvas)',
  },
  lineTotals: {
    padding: '8px 10px', borderRadius: 6, background: 'var(--qd-surface)',
    border: '1px solid var(--qd-border)',
  },
  lineTotalRow: { display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12, color: 'var(--qd-muted)' },
  lineHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 13 },
  lineTitle: { fontSize: 13, fontWeight: 700 },
  badge: {
    fontSize: 11, color: 'var(--qd-muted)', background: 'var(--qd-surface)',
    border: '1px solid var(--qd-border)', borderRadius: 4, padding: '2px 6px',
    direction: 'ltr', unicodeBidi: 'isolate', overflowWrap: 'anywhere',
  },
  warning: { margin: 0, color: 'var(--t-color-orange11, #9a6700)', fontSize: 12, lineHeight: 1.5 },
  lineError: { margin: 0, color: 'var(--t-color-red11, #b42318)', fontSize: 12 },
  stickyFooter: {
    flexShrink: 0, borderTop: '1px solid var(--qd-border)', padding: '10px 14px',
    background: 'var(--qd-surface)', boxShadow: '0 -3px 10px rgba(15, 23, 42, 0.05)',
  },
  totalsBox: { display: 'flex', flexDirection: 'column', gap: 10 },
  statBlock: { display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, fontSize: 13, color: 'var(--qd-text)', overflowWrap: 'anywhere' },
  statLabel: { fontSize: 11, color: 'var(--qd-muted)', lineHeight: 1.4 },
  payable: { display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12, fontWeight: 600, color: 'var(--qd-text)' },
  error: { color: 'var(--t-color-red11, #b42318)', margin: 0, fontSize: 13 },
  actions: {},
  primaryButton: {
    background: 'var(--qd-accent)', color: '#fff', border: 0, borderRadius: 6,
    padding: '8px 16px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 600,
  },
  secondaryButton: {
    background: 'var(--qd-surface)', color: 'var(--qd-text)', border: '1px solid var(--qd-border)',
    borderRadius: 6, padding: '7px 12px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13,
    alignSelf: 'flex-start',
  },
  addLineButton: {
    background: 'var(--qd-surface)', color: 'var(--qd-accent-text)',
    border: '1px solid var(--t-color-blue7, #93c5fd)', borderRadius: 6,
    padding: '6px 12px', minHeight: 34, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 600,
  },
  linkButton: {
    background: 'transparent', border: '1px solid var(--qd-border)', borderRadius: 6,
    color: 'var(--t-color-red11, #b42318)', cursor: 'pointer', padding: '6px 12px',
    minHeight: 34, fontFamily: 'inherit', fontSize: 12,
  },
};
