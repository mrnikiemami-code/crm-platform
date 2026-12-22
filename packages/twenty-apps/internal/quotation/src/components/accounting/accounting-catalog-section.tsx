import { NativeSettingsTable, NativeSettingsHead, NativeSettingsBody, NativeSettingsRow, NativeSettingsHeader, NativeSettingsCell } from 'src/components/shared/native-settings-table';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { enqueueSnackbar } from 'twenty-sdk/front-component';
import { SearchableCombobox, localComboboxLoader } from 'src/components/shared/searchable-combobox';
import { SettingsDialog } from 'src/components/shared/settings-dialog';
import { UnitCombobox, type UnitOption } from 'src/components/shared/unit-combobox';
import { displayAccountingPrice } from 'src/components/accounting/accounting-price-labels';

import {
  ACCOUNTING_IMPORT_ROUTE,
  QUOTATION_UNITS_ROUTE,
  callAppRoute,
} from 'src/components/quotation-api';
import {
  Badge,
  EmptyState,
  InlineAlert,
  Pager,
  PrimaryButton,
  SearchField,
  SecondaryButton,
  StateBlock,
} from 'src/components/accounting/accounting-business-ui';
import {
  ITEM_STATUS_LABELS,
  formatMicrosForDisplay,
  itemStatusTone,
  parseItemMappingPage,
  type ItemMappingPage,
  type ItemMappingRow,
} from 'src/components/accounting/accounting-mapping-types';
import {
  DECISION_LABELS,
  asRecord,
  readString,
  sharedStyles as styles,
} from 'src/components/accounting/accounting-shared';
import { assertCrmUnitCompatibleWithVendorObservation } from 'src/domain/unit/vendor-unit-equivalence';
import { toPersianUiMessage } from 'src/domain/quotation/ui-message';
import { AccountingPriceTierMappingSection } from 'src/components/accounting/accounting-price-tier-mapping-section';
import {
  applyDraftVersionReceipts,
  buildDraftPriceTransferRequest,
  draftDestinationLabel,
  loadDraftPriceTransferContext,
  type DraftPriceTargetSelection,
  type DraftPriceTransferContext,
  type DraftPriceTransferRequest,
} from 'src/components/accounting/accounting-draft-price-transfer';
import { buildPriceTierPreviewSampleFromItemRow } from 'src/domain/catalog/price-tier-mapping-config';
import { type ItemStatusFilter } from 'src/domain/accounting/item-status-filter';

const PAGE_SIZE = 25;
const APPLY_BATCH_SIZE = 25;
const TRANSFER_ALL_PAGE_CAP = 1000;
const BULK_PAGE_SIZE = 100;
// Fixed so the column never resizes when a row's action label changes.
const ITEM_ACTIONS_COLUMN_WIDTH = '112px';
// Text cells stay on one line so every row keeps the native table row height.
const SINGLE_LINE_TEXT_STYLE: CSSProperties = { display: 'block', minWidth: 0, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

type UnitChoice = { unitRecordId: string; kind: 'PRODUCT' | 'SERVICE' | '' };
type BaseExpectation = NonNullable<DraftPriceTransferRequest['baseExpectations']>[number];
type Selection = { baseExpectation?: BaseExpectation; displayName: string; internalItemId: string | null; expectedRemoteVersion: string; unitRecordId?: string; kind?: 'PRODUCT' | 'SERVICE' };

const ROW_FILTERS: { id: ItemStatusFilter; label: string }[] = [
  { id: 'ALL', label: 'همه' },
  { id: 'NEEDS_ACTION', label: 'نیازمند رسیدگی' },
  { id: 'UNLINKED', label: 'بدون ارتباط' },
  { id: 'DUPLICATE', label: 'کد تکراری' },
];

const isSelectableItem = (row: ItemMappingRow): boolean =>
  row.decision === 'CREATE' ||
  row.decision === 'LINK_SUGGESTED' ||
  row.decision === 'REMOTE_CHANGED';

const effectiveUnitId = (row: ItemMappingRow, choice?: UnitChoice): string => row.decision === 'CREATE' ? choice?.unitRecordId ?? '' : row.suggestedUnitRecordId ?? '';

const selectionForRow = (row: ItemMappingRow, choice?: UnitChoice): Selection => ({
  displayName: row.name,
  internalItemId: row.suggestedInternalItemId,
  expectedRemoteVersion: row.remoteVersion ?? '',
  ...(effectiveUnitId(row, choice) ? { unitRecordId: effectiveUnitId(row, choice) } : {}),
  ...(choice?.kind ? { kind: choice.kind } : {}),
});

const vendorUnitObservation = (row: ItemMappingRow) => ({
  vendorUnitId: row.observation?.vendorUnitId ?? null,
  vendorUnitName: row.observation?.vendorUnitName ?? row.vendorUnitName ?? null,
});

const crmUnitCompatible = (
  row: ItemMappingRow,
  units: { id: string; name: string }[],
  choice?: UnitChoice,
): boolean => {
  const id = effectiveUnitId(row, choice);
  if (!id) return false;
  const crmUnit = units.find((unit) => unit.id === id);

  if (!crmUnit) {
    return false;
  }

  return assertCrmUnitCompatibleWithVendorObservation({
    observation: vendorUnitObservation(row),
    crmUnit: { recordId: crmUnit.id, name: crmUnit.name },
  }).ok;
};

const canSelectMappedItem = (
  row: ItemMappingRow,
  units: { id: string; name: string }[],
  choice?: UnitChoice,
) =>
  isSelectableItem(row) &&
  // A CREATE row has no remote counterpart yet, so there is no version to pin;
  // demanding one would leave every new item permanently unselectable.
  (row.decision === 'CREATE' || !!row.remoteVersion) &&
  (row.decision !== 'CREATE' || (!!choice?.unitRecordId && !!choice.kind)) &&
  crmUnitCompatible(row, units, choice);

const formatOutcomeReport = (outcome: Record<string, unknown> | null): string => {
  const createdLinks =
    typeof outcome?.createdLinks === 'number' ? outcome.createdLinks : 0;
  const updatedLinks =
    typeof outcome?.updatedLinks === 'number' ? outcome.updatedLinks : 0;
  const refused = Array.isArray(outcome?.refused) ? outcome.refused.length : 0;
  return `موفق: ${(updatedLinks + createdLinks).toLocaleString('fa-IR')} · ردشده: ${refused.toLocaleString('fa-IR')}`;
};

export const AccountingCatalogSection = ({
  connectionId,
  canManage,
  moneyUnitLabel,
  onPendingCountChange,
  onGoToConnections,
}: {
  connectionId: string | null;
  canManage: boolean;
  moneyUnitLabel: string;
  onPendingCountChange?: (count: number) => void;
  onGoToConnections?: () => void;
}) => {
  const [page, setPage] = useState<ItemMappingPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchDraft, setSearchDraft] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [rowFilter, setRowFilter] = useState<ItemStatusFilter>('ALL');
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([null]);
  const [units, setUnits] = useState<UnitOption[]>([]);
  const [unitsState, setUnitsState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [mappingRow, setMappingRow] = useState<ItemMappingRow | null>(null);
  const [unitChoices, setUnitChoices] = useState<Map<string, UnitChoice>>(new Map());
  const [selected, setSelected] = useState<Map<string, Selection>>(new Map());
  const priceTierPreviewSample = useMemo(() => {
    if (selected.size !== 1 || page === null) {
      return null;
    }

    const externalItemId = [...selected.keys()][0];
    const row = page.rows.find((entry) => entry.externalItemId === externalItemId);

    if (!row) {
      return null;
    }

    return buildPriceTierPreviewSampleFromItemRow({
      vendorPriceUnits: row.vendorPriceUnits,
      observation: row.observation ?? null,
      catalogItemId: row.suggestedInternalItemId,
    });
  }, [page, selected]);
  const [applying, setApplying] = useState(false);
  // One synchronous owner spans collection, confirmation and all write batches.
  // React state is presentation only and must not be used as a re-entrant lock.
  const transferInProgress = useRef(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receivePricingState,setReceivePricingState]=useState<'loading'|'ready'|'error'>('loading');
  const [receiveMode, setReceiveMode] = useState<'info' | 'base' | 'lists'>('info');
  const [receiveEntries, setReceiveEntries] = useState<Map<string, Selection>>(new Map());
  const [receiveBlocked, setReceiveBlocked] = useState(0);
  const [receiveAll, setReceiveAll] = useState(false);
  const [priceTransferOpen, setPriceTransferOpen] = useState(false);
  const [priceTransferContext, setPriceTransferContext] = useState<DraftPriceTransferContext | null>(null);
  const [priceDestinations, setPriceDestinations] = useState<DraftPriceTargetSelection[]>([]);
  const includeBase = receiveMode === 'base';
  const includeLists = receiveMode === 'lists';
  const listsAvailable = receivePricingState==='ready' && !!priceTransferContext?.destinations.some(row=>!row.unavailableReason);
  const baseAvailable = receivePricingState==='ready' && !!priceTransferContext;
  const receiveModeAvailable = receiveMode==='info'||(includeBase?baseAvailable:listsAvailable);
  const [priceTransferBusy, setPriceTransferBusy] = useState(false);
  const [priceReview, setPriceReview] = useState<{
    request: DraftPriceTransferRequest;
    selection: Map<string, Selection>;
    newCount: number;
    existingCount: number;
    missingCount: number;
    changes: {itemId: string; externalItemId: string; versionId: string | null; from: string | null; to: string}[];
  } | null>(null);
  const [reviewPage, setReviewPage] = useState(0);
  const priceTransferSelection = useRef<Map<string, Selection> | null>(null);

  useEffect(()=>{
    if(!receiveOpen||!connectionId)return;
    let cancelled=false;
    setReceivePricingState('loading');
    void loadDraftPriceTransferContext(connectionId).then(context=>{
      if(cancelled)return;
      setPriceTransferContext(context);
      setReceivePricingState('ready');
      setReceiveMode(previous=>previous==='lists'&&!context.destinations.some(row=>!row.unavailableReason)?'info':previous);
    }).catch(()=>{
      if(cancelled)return;
      setPriceTransferContext(null);
      setReceivePricingState('error');
      setReceiveMode('info');
    });
    return()=>{cancelled=true;};
  },[receiveOpen,connectionId]);

  const sizeRef = useRef(PAGE_SIZE);
  const filterRef = useRef<ItemStatusFilter>('ALL');
  const requestId = useRef(0);
  const pageIndex = page?.pageNumber !== undefined ? page.pageNumber - 1 : cursorStack.length - 1;
  const numbered = page?.snapshot.readStrategy === 'REMOTE_UNPAGED' && page.totalKnown !== null && page.snapshot.snapshotId !== '';

  const loadPage = useCallback(
    async ({
      atCursor,
      search,
      refresh = false,
      targetPage,
      snapshotId,
      size = sizeRef.current,
    }: {
      atCursor: string | null;
      search: string;
      refresh?: boolean;
      targetPage?: number;
      snapshotId?: string;
      size?: number;
    }) => {
      if (connectionId === null) {
        return;
      }

      const id = ++requestId.current;
      const statusFilter = filterRef.current;
      setLoading(true);
      setError(null);
      // A list refresh must not clear the preceding transfer refusal. Only an
      // explicit new transfer (beginTransfer) resets that error.

      try {
        const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, {
          action: 'preview-items-page',
          connectionId,
          cursor: atCursor,
          pageSize: size,
          search,
          refresh,
          ...(statusFilter === 'ALL' ? {} : { statusFilter }),
          ...(targetPage === undefined ? {} : { pageNumber: targetPage, snapshotId }),
        });

        if (id !== requestId.current) return;
        if (!response.ok || response.data.success !== true) {
          setError(
            toPersianUiMessage(
              readString(response.data.message),
              'خواندن کالاهای نرم‌افزار حسابداری انجام نشد.',
            ),
          );
          return;
        }

        // A server that ignored the filter would show unfiltered rows under a filter label.
        if ((readString(asRecord(response.data.page)?.statusFilter) || 'ALL') !== statusFilter) {
          setError('فیلتر وضعیت روی کل فهرست اعمال نشد؛ فیلتر «همه» را انتخاب کنید.');
          return;
        }

        const result = parseItemMappingPage(response.data.page);
        sizeRef.current = size;
        setPage(result);
      } catch {
        if (id === requestId.current) setError('ارتباط با سرور برقرار نشد.');
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [connectionId],
  );

  useEffect(() => {
    setCursorStack([null]);
    setPage(null);
    setSubmittedSearch('');
    setSearchDraft('');
    filterRef.current = 'ALL';
    setRowFilter('ALL');
    setSelected(new Map());
    void loadPage({ atCursor: null, search: '' });
    return () => { requestId.current++; };
  }, [connectionId, loadPage, reloadToken]);

  useEffect(() => {
    let cancelled = false;
    setUnitChoices(new Map());
    setUnits([]);
    setUnitsState('loading');
    setMappingRow(null);
    void callAppRoute(QUOTATION_UNITS_ROUTE, { action: 'list' }).then(response => {
      if (cancelled) return;
      if (!response.ok || response.data.success !== true || !Array.isArray(response.data.units)) { setUnitsState('error'); return; }
      const rows = Array.isArray(response.data.units) ? response.data.units : [];
      setUnits(rows.flatMap(raw => {
        const row = asRecord(raw);
        return row?.isActive === true && readString(row.recordId) && readString(row.name)
          ? [{ id: readString(row.recordId), name: readString(row.name), accountingCode: readString(row.accountingCode) }] : [];
      }));
      setUnitsState('ready');
    }).catch(() => { if (!cancelled) setUnitsState('error'); });
    return () => { cancelled = true; };
  }, [connectionId, reloadToken]);

  useEffect(() => {
    setReceiveOpen(false);
    setPriceTransferOpen(false);
    setPriceReview(null);
    setReceiveEntries(new Map());
    priceTransferSelection.current = null;
  }, [connectionId]);

  const changeUnitChoice = (row: ItemMappingRow, patch: Partial<UnitChoice>) => {
    setUnitChoices(current => {
      const next = new Map(current);
      next.set(row.externalItemId, { unitRecordId: '', kind: '', ...current.get(row.externalItemId), ...patch });
      return next;
    });
    setSelected(current => { const next = new Map(current); next.delete(row.externalItemId); return next; });
  };

  useEffect(() => {
    onPendingCountChange?.(page?.summary.unlinked ?? 0);
  }, [onPendingCountChange, page?.summary.unlinked]);

  const goToPage = (targetPage: number, size = sizeRef.current) => {
    if (!numbered || !page || loading || applying) return;
    setCursorStack([null]);
    void loadPage({ atCursor: null, search: submittedSearch, targetPage, snapshotId: page.snapshot.snapshotId, size });
  };

  // A selection made under another search or status would stay applied while invisible.
  const applySearch = (term: string) => {
    setSubmittedSearch(term);
    setSelected(new Map());
    setCursorStack([null]);
    void loadPage({ atCursor: null, search: term });
  };

  const applyStatusFilter = (filter: ItemStatusFilter) => {
    if (filter === filterRef.current) return;
    filterRef.current = filter;
    setRowFilter(filter);
    setSelected(new Map());
    setPage(null);
    setCursorStack([null]);
    void loadPage({ atCursor: null, search: submittedSearch });
  };

  const toggleSelection = (row: ItemMappingRow) => {
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(row.externalItemId)) {
        next.delete(row.externalItemId);
        return next;
      }
      if (!canSelectMappedItem(row, units, unitChoices.get(row.externalItemId))) {
        return current;
      }
      next.set(row.externalItemId, selectionForRow(row, unitChoices.get(row.externalItemId)));
      return next;
    });
  };

  const visibleRows = useMemo(() => page?.rows ?? [], [page]);

  const pageSelectable = useMemo(
    () => visibleRows.filter(row => canSelectMappedItem(row, units, unitChoices.get(row.externalItemId))),
    [visibleRows, unitChoices, units],
  );

  const allPageSelected =
    pageSelectable.length > 0 &&
    pageSelectable.every((row) => selected.has(row.externalItemId));

  const togglePageSelection = () => {
    setSelected((current) => {
      const next = new Map(current);
      if (allPageSelected) {
        for (const row of pageSelectable) {
          next.delete(row.externalItemId);
        }
        return next;
      }
      for (const row of pageSelectable) {
        next.set(row.externalItemId, selectionForRow(row, unitChoices.get(row.externalItemId)));
      }
      return next;
    });
  };

  const applySelections = async (
    entries: Map<string, Selection>,
    options: { applyPrices: boolean; draftPriceTransferRequest?: DraftPriceTransferRequest | null } = { applyPrices: false },
  ) => {
    if (connectionId === null || entries.size === 0 || !canManage || !transferInProgress.current) {
      throw new Error('ACCOUNTING_TRANSFER_PRECONDITION_FAILED');
    }
    let createdLinks = 0;
    let updatedLinks = 0;
    let createdPrices = 0;
    let updatedPrices = 0;
    let updatedBasePrices = 0;
    let refused = 0;
    let committedBatches = 0;
    let draftRequest = options.draftPriceTransferRequest ?? null;

    try {
      const batches: [string, Selection][][] = [];
      const all = [...entries.entries()];
      for (let index = 0; index < all.length; index += APPLY_BATCH_SIZE) {
        batches.push(all.slice(index, index + APPLY_BATCH_SIZE));
      }

      for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
        const batch = batches[batchIndex];
        if (options.applyPrices) {
          if (!draftRequest) {
            setTransferError('محل ثبت قیمت مشخص نیست.');
            return;
          }
        }
        const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, {
          action: 'apply-items',
          connectionId,
          allowRemoteVersionUpdate: true,
          applyPrices: options.applyPrices,
          ...(options.applyPrices && draftRequest
            ? { draftPriceTransferRequest: {...draftRequest, ...((draftRequest.baseMappingId || draftRequest.directBasePrice) ? {baseExpectations:batch.flatMap(([, selection])=>selection.baseExpectation ? [selection.baseExpectation] : [])} : {})} }
            : {}),
          selections: batch.map(([externalItemId, selection]) => ({
            externalItemId,
            expectedRemoteVersion: selection.expectedRemoteVersion,
            ...(selection.unitRecordId ? { unitRecordId: selection.unitRecordId } : {}),
            ...(selection.kind ? { kind: selection.kind } : {}),
            ...(selection.internalItemId === null
              ? {}
              : { internalItemId: selection.internalItemId }),
          })),
        });

        if (!response.ok || response.data.success !== true) {
          const code = readString(response.data.code);
          const reason = code === 'PRICE_BASE_STALE' ? 'قیمت پایه یکی از کالاها دیگر با مبلغ بررسی‌شده یکسان نیست. دوباره پیش‌نمایش را بررسی کنید.'
            : code === 'PRICE_BASE_WRITE_FAILED' ? 'ثبت قیمت پایه انجام نشد. قیمت قبلی تغییر نکرده است؛ خطا را به پشتیبانی گزارش کنید.'
            : code === 'PRICE_BASE_PREVIEW_REQUIRED' ? 'ابتدا تغییرات قیمت پایه را بررسی کنید.'
            : code === 'UNIT_MAPPING_REQUIRED' ? 'واحد معتبر کالا یا تطابق آن با حسابداری را بررسی کنید.'
            : code === 'PRICE_VERSION_TARGET_REQUIRED' ? 'محل ثبت قیمت را در تنظیمات تطبیق قیمت‌ها مشخص کنید.'
            : code === 'PRICE_VERSION_LOCKED' ? 'نسخه انتخاب‌شده قابل‌نوشتن نیست.'
            : code === 'PRICE_VERSION_STALE' || code === 'PRICE_TIER_MAPPING_CHANGED' || code === 'ACCOUNTING_CONNECTION_CHANGED' ? 'تنظیمات اتصال یا قیمت‌ها تغییر کرده است؛ دوباره بررسی کنید.'
            : code === 'PRICE_TIER_AMOUNT_MISSING' ? 'برای یکی از سطوح انتخاب‌شده مبلغ معتبر وجود ندارد؛ صفر صریح با مبلغ ناموجود متفاوت است.'
            : code === 'ACCOUNTING_LINK_CONFLICT' ? 'تعارض اتصال فعال کالا؛ ارتباط کالا با حسابداری را بررسی کنید.'
            : code === 'CATALOG_IDENTITY_CONFLICT' ? 'کالای متناظر حذف شده، غیرفعال یا فاقد واحد معتبر است یا کد آن تغییر کرده است.'
            : toPersianUiMessage(readString(response.data.message), 'انتقال کالاها انجام نشد.');
          const partial = committedBatches > 0
            ? `؛ ${committedBatches.toLocaleString('fa-IR')} دسته قبلاً ثبت شده و بازگردانی نشده است.`
            : '';
          setTransferError(reason + partial);
          await enqueueSnackbar({ message: reason + partial, variant: 'error' });
          setSelected(new Map());
          void loadPage({ atCursor: null, search: submittedSearch, refresh: true });
          return;
        }

        const outcome = asRecord(response.data.outcome);
        if (typeof outcome?.createdLinks !== 'number' || typeof outcome?.updatedLinks !== 'number' || !Array.isArray(outcome?.refused)) {
          setTransferError('نتیجه انتقال قابل تأیید نیست؛ قبل از تکرار، فهرست را بارگذاری مجدد کنید.');
          return;
        }
        if (options.applyPrices && draftRequest) {
          try {
            draftRequest = applyDraftVersionReceipts(draftRequest, outcome.draftVersionReceipts);
          } catch (error) {
            const reason = error instanceof Error ? error.message : 'رسید نسخه پیش‌نویس پس از دسته معتبر نبود.';
            const partial = `؛ ${(committedBatches + 1).toLocaleString('fa-IR')} دسته ثبت شده است و ادامه متوقف شد.`;
            setTransferError(reason + partial);
            await enqueueSnackbar({ message: reason + partial, variant: 'error' });
            setSelected(new Map());
            void loadPage({ atCursor: null, search: submittedSearch, refresh: true });
            return;
          }
        }
        createdLinks += typeof outcome?.createdLinks === 'number' ? outcome.createdLinks : 0;
        updatedLinks += typeof outcome?.updatedLinks === 'number' ? outcome.updatedLinks : 0;
        createdPrices += typeof outcome?.createdPrices === 'number' ? outcome.createdPrices : 0;
        updatedPrices += typeof outcome?.updatedPrices === 'number' ? outcome.updatedPrices : 0;
        updatedBasePrices += typeof outcome?.updatedBasePrices === 'number' ? outcome.updatedBasePrices : 0;
        refused += Array.isArray(outcome?.refused) ? outcome.refused.length : 0;
        committedBatches += 1;
      }

      const report = formatOutcomeReport({
        createdLinks,
        updatedLinks,
        refused: Array.from({ length: refused }),
      }) + (options.applyPrices ? ` · قیمت‌های ثبت یا به‌روز شده: ${(createdPrices+updatedPrices+updatedBasePrices).toLocaleString('fa-IR')}` : '');
      await enqueueSnackbar({
        message: report,
        variant: refused > 0 || createdLinks + updatedLinks === 0 ? 'warning' : 'success',
      });
      setSelected(new Map());
      setCursorStack([null]);
      void loadPage({ atCursor: null, search: submittedSearch, refresh: true });
    } catch {
      setTransferError('پاسخ انتقال دریافت نشد؛ قبل از تکرار، وضعیت ثبت‌شده را بارگذاری مجدد کنید.');
      await enqueueSnackbar({
        message: 'ارتباط با سرور برقرار نشد.',
        variant: 'error',
      });
    }
  };

  const beginTransfer = () => {
    if (transferInProgress.current || !canManage || connectionId === null) return false;
    transferInProgress.current = true;
    setTransferError(null);
    setApplying(true);
    return true;
  };

  const finishTransfer = () => {
    transferInProgress.current = false;
    setApplying(false);
  };

  const receiveSelected = () => {
    if (!canManage || applying || priceTransferBusy || selected.size === 0) return;
    setTransferError(null);
    setReceiveEntries(new Map(selected));
    setReceiveAll(false);
    setReceiveBlocked(0);
    setReceivePricingState('loading');
    setReceiveMode('info');
    setReceiveOpen(true);
  };

  const openPriceTransfer = async (entries: Map<string, Selection>) => {
    if (connectionId === null || entries.size === 0 || !canManage || applying || priceTransferBusy) return;
    if (!beginTransfer()) return;
    setPriceTransferBusy(true);
    setTransferError(null);
    setPriceReview(null);
    setReviewPage(0);
    try {
      const context = priceTransferContext;
      if (!receiveModeAvailable||receiveMode==='info'||!context) {setReceiveOpen(true);return;}
      priceTransferSelection.current = new Map(entries);
      setPriceTransferContext(context);
      setPriceDestinations(context.destinations.filter(row=>!row.unavailableReason).map(row=>({...row})));

      setPriceTransferOpen(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'آماده‌سازی انتقال قیمت ممکن نشد.';
      setTransferError(message);
      setReceiveOpen(true);
      await enqueueSnackbar({ message, variant: 'error' });
    } finally {
      setPriceTransferBusy(false);
      finishTransfer();
    }
  };

  const confirmPriceTransfer = async () => {
    if (!priceTransferContext || !priceTransferSelection.current || connectionId === null) return;
    if (includeLists && priceDestinations.some(row => !row.selectedVersionId)) {
      setTransferError('برای هر فهرست قیمت، نسخه قابل ویرایش را انتخاب کنید.');
      return;
    }
    if (!beginTransfer()) return;
    const reviewedSelection = new Map(priceTransferSelection.current);
    setPriceTransferBusy(true);
    try {
      const draftPriceTransferRequest = buildDraftPriceTransferRequest(priceTransferContext, includeLists ? priceDestinations : [], {includeBase,skipMissing:true});
      const selections = [...reviewedSelection.entries()].map(([externalItemId, selection]) => ({
        externalItemId,
        expectedRemoteVersion: selection.expectedRemoteVersion,
        ...(selection.unitRecordId ? { unitRecordId: selection.unitRecordId } : {}),
        ...(selection.kind ? { kind: selection.kind } : {}),
        ...(selection.internalItemId === null ? {} : { internalItemId: selection.internalItemId }),
      }));
      // Preview uses the same bounded selection contract as apply. Do not
      // advance the reviewed draft revisions during these read-only requests.
      const changes: NonNullable<typeof priceReview>['changes'] = [];
      let missingAmounts = 0;
      let newCount = 0;
      let existingCount = 0;
      for (let offset = 0; offset < selections.length; offset += APPLY_BATCH_SIZE) {
        const batch = selections.slice(offset, offset + APPLY_BATCH_SIZE);
        const previewResponse = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, {
          action: 'preview-price-transfer',
          connectionId,
          allowRemoteVersionUpdate: true,
          draftPriceTransferRequest,
          selections: batch,
        });
        if (!previewResponse.ok || previewResponse.data.success !== true) {
          const message = toPersianUiMessage(
            readString(previewResponse.data.message),
            'پیش‌نمایش انتقال قیمت ممکن نشد.',
          );
          setTransferError(message);
          await enqueueSnackbar({ message, variant: 'error' });
          return;
        }
        const preview = asRecord(previewResponse.data.preview);
        if (!preview || preview.selectedItems !== batch.length ||
          typeof preview.newItems !== 'number' || !Number.isSafeInteger(preview.newItems) || preview.newItems < 0 ||
          typeof preview.existingLinkedItems !== 'number' || !Number.isSafeInteger(preview.existingLinkedItems) || preview.existingLinkedItems < 0 ||
          preview.newItems + preview.existingLinkedItems !== batch.length ||
          !Array.isArray(preview.additions) || !Array.isArray(preview.updates) ||
          !Array.isArray(preview.missingAmounts) || !Array.isArray(preview.refused) ||
          preview.wrotePrices !== false || preview.wroteCatalog !== false) {
          throw new Error('پاسخ پیش‌نمایش انتقال قیمت معتبر نیست؛ هیچ انتقالی شروع نشد.');
        }
        if (preview.refused.length > 0) {
          throw new Error('پیش‌نمایش دارای موارد مردود است؛ ابتدا تعارض‌ها را رفع کنید.');
        }
        const identities = new Map<string,string>();
        if (!Array.isArray(preview.itemIdentities) || preview.itemIdentities.length !== batch.length) {
          throw new Error('شناسه کالاها در پیش‌نمایش ناقص است؛ انتقال شروع نشد.');
        }
        const externalIds = new Set<string>();
        for (const identity of preview.itemIdentities) {
          const row = asRecord(identity);
          const itemId = readString(row?.itemId);
          const externalItemId = readString(row?.externalItemId);
          const expected = reviewedSelection.get(externalItemId);
          if (!itemId || !expected || !batch.some(selection => selection.externalItemId === externalItemId) ||
            (expected.internalItemId && expected.internalItemId !== itemId) || identities.has(itemId) || externalIds.has(externalItemId)) {
            throw new Error('هویت کالاها در پیش‌نمایش معتبر نیست؛ انتقال شروع نشد.');
          }
          identities.set(itemId,externalItemId);
          externalIds.add(externalItemId);
        }
        if (draftPriceTransferRequest.baseMappingId || draftPriceTransferRequest.directBasePrice) {
          if (!Array.isArray(preview.baseExpectations) || !Array.isArray(preview.baseChanges)) throw new Error('پیش‌نمایش قیمت پایه ناقص است.');
          const reviewedIds = new Set<string>();
          for (const value of preview.baseExpectations) {
            const row = asRecord(value);
            const itemId = readString(row?.itemId);
            const externalId = identities.get(itemId);
            const selection = externalId ? reviewedSelection.get(externalId) : undefined;
            if (!row || !externalId || !selection || reviewedIds.has(itemId) ||
              !(row.amount === null || (typeof row.amount==='string' && /^\d+(?:\.\d+)?$/.test(row.amount))) ||
              !(row.currencyCode===null || typeof row.currencyCode==='string')) throw new Error('پیش‌نمایش قیمت پایه معتبر نیست.');
            reviewedIds.add(itemId);
            reviewedSelection.set(externalId,{...selection,baseExpectation:{itemId,amount:row.amount as string|null,currencyCode:row.currencyCode as string|null}});
          }
          for (const value of preview.baseChanges) {
            const row = asRecord(value);
            const itemId = readString(row?.itemId);
            const to = readString(row?.to);
            const from = row?.from === null ? null : readString(row?.from);
            if (!reviewedIds.has(itemId) || !/^\d+(?:\.\d+)?$/.test(to) || (from!==null&&!/^\d+(?:\.\d+)?$/.test(from))) throw new Error('مبلغ قیمت پایه معتبر نیست.');
            changes.push({itemId,externalItemId:identities.get(itemId)!,versionId:null,from,to});
          }
        }
        for (const [rows, isUpdate] of [[preview.additions, false], [preview.updates, true]] as const) {
          for (const value of rows) {
            const row = asRecord(value);
            const itemId = readString(row?.itemId);
            const versionId = readString(row?.versionId);
            const to = readString(isUpdate ? row?.to : row?.unitPriceExact);
            const from = isUpdate ? readString(row?.from) : null;
            if (!identities.has(itemId) || !draftPriceTransferRequest.targets.some(target => target.versionId === versionId) ||
              !/^\d+(?:\.\d+)?$/.test(to) || (isUpdate && (from === null || !/^\d+(?:\.\d+)?$/.test(from)))) {
              throw new Error('جزئیات قیمت دریافتی معتبر نیست؛ انتقال شروع نشد.');
            }
            changes.push({itemId,externalItemId:identities.get(itemId)!,versionId,from,to});
          }
        }
        missingAmounts += preview.missingAmounts.length;
        newCount += preview.newItems;
        existingCount += preview.existingLinkedItems;
      }
      setPriceReview({request:draftPriceTransferRequest,selection:reviewedSelection,newCount,existingCount,changes,missingCount:missingAmounts});
      setReviewPage(0);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'انتقال قیمت انجام نشد.';
      setTransferError(message);
      await enqueueSnackbar({ message, variant: 'error' });
    } finally {
      setPriceTransferBusy(false);
      finishTransfer();
    }
  };

  const executeReviewedPrices = async () => {
    if (!priceReview || !beginTransfer()) return;
    const reviewed = priceReview;
    setPriceTransferOpen(false);
    setPriceReview(null);
    priceTransferSelection.current = null;
    try {
      await applySelections(reviewed.selection,{applyPrices:true,draftPriceTransferRequest:reviewed.request});
    } finally { finishTransfer(); }
  };

  const receiveAllEligible = async () => {
    if (!beginTransfer()) return;
    try {
      // Transfer-all always ignores the active search and walks the full eligible set.
      const collected = new Map<string, Selection>();
      let atCursor: string | null = null;
      let pages = 0;
      let blocked = 0;
      let completed = false;

      while (pages < TRANSFER_ALL_PAGE_CAP) {
        const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, {
          action: 'preview-items-page',
          connectionId,
          cursor: atCursor,
          pageSize: BULK_PAGE_SIZE,
          search: '',
          refresh: pages === 0,
        });

        if (!response.ok || response.data.success !== true) {
          await enqueueSnackbar({
            message: toPersianUiMessage(
              readString(response.data.message),
              'خواندن فهرست کالاها برای انتقال همه انجام نشد.',
            ),
            variant: 'error',
          });
          return;
        }

        const mapped = parseItemMappingPage(response.data.page);
        if (mapped.snapshot.syncStatus !== 'COMPLETE' || mapped.snapshot.degradedReason !== null) {
          await enqueueSnackbar({ message: 'فهرست کامل و تازه نیست؛ انتقال همه متوقف شد.', variant: 'error' }); return;
        }
        for (const row of mapped.rows) {
          if (canSelectMappedItem(row, units, unitChoices.get(row.externalItemId))) {
            collected.set(row.externalItemId, selectionForRow(row, unitChoices.get(row.externalItemId)));
          } else if (
            row.decision === 'DUPLICATE_REMOTE_CODE' ||
            row.decision === 'LINK_AMBIGUOUS' || isSelectableItem(row)
          ) {
            blocked += 1;
          }
        }

        pages += 1;
        if (!mapped.hasNextPage) { completed = true; break; }
        if (mapped.nextCursor === null || mapped.nextCursor === atCursor) break;
        atCursor = mapped.nextCursor;
      }

      if (!completed) { await enqueueSnackbar({ message: 'فهرست کامل خوانده نشد؛ انتقال همه انجام نشد.', variant: 'error' }); return; }
      if (collected.size === 0) {
        await enqueueSnackbar({
          message:
            blocked > 0
              ? 'کالای واجد شرایطی برای انتقال نیست؛ موارد دارای تعارض منتقل نمی‌شوند.'
              : 'کالای واجد شرایطی برای انتقال نیست.',
          variant: 'info',
        });
        return;
      }

      setReceiveEntries(collected);
      setReceiveBlocked(blocked);
      setReceiveAll(true);
      setReceivePricingState('loading');
      setReceiveMode('info');
      setReceiveOpen(true);
    } catch {
      setTransferError('انتقال کامل نشد؛ قبل از تکرار، وضعیت ثبت‌شده را بارگذاری مجدد کنید.');
      await enqueueSnackbar({
        message: 'ارتباط با سرور برقرار نشد.',
        variant: 'error',
      });
    } finally {
      finishTransfer();
    }
  };

  if (connectionId === null) {
    return (
      <EmptyState
        title="اتصال پیش‌فرض معتبر نیست"
        description="برای انتقال کالا، ابتدا یک اتصال پیش‌فرض فعال در بخش اتصال‌ها تنظیم کنید."
        action={
          onGoToConnections === undefined ? undefined : (
            <PrimaryButton label="رفتن به اتصال‌ها" onClick={onGoToConnections} />
          )
        }
      />
    );
  }

  return (
    <div className="acct-list-section" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-3)' }}>
      <AccountingPriceTierMappingSection
        key={connectionId}
        connectionId={connectionId}
        canManage={canManage}
        previewSample={priceTierPreviewSample}
        actions={<PrimaryButton
          label={applying || priceTransferBusy ? 'در حال آماده‌سازی…' : selected.size > 0 ? `دریافت از حسابداری (${selected.size.toLocaleString('fa-IR')})` : 'دریافت همه از حسابداری'}
          disabled={!canManage || applying || loading || unitsState !== 'ready' || units.length === 0 || priceTransferBusy}
          onClick={() => selected.size > 0 ? receiveSelected() : void receiveAllEligible()}
        />}
      />
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 'var(--t-spacing-2)',
          alignItems: 'flex-end',
        }}
      >
        <form
          style={{
            display: 'flex',
            gap: 'var(--t-spacing-2)',
            alignItems: 'flex-end',
            flex: '1 1 240px',
          }}
          onSubmit={(event) => {
            event.preventDefault();
            applySearch(searchDraft.trim());
          }}
        >
          <div style={{ flex: '1 1 180px', minWidth: 0 }}>
            <SearchField
              label="جست‌وجو"
              value={searchDraft}
              placeholder="نام یا کد کالا"
              onChange={setSearchDraft}
            />
          </div>
          <SecondaryButton
            label="جست‌وجو"
            onClick={() => applySearch(searchDraft.trim())}
            disabled={loading || applying}
          />
        </form>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {ROW_FILTERS.map((filter) => (
            <button
              key={filter.id}
              type="button"
              aria-pressed={rowFilter === filter.id ? 'true' : 'false'}
              style={{
                ...styles.button,
                ...(rowFilter === filter.id ? styles.buttonPrimary : {}),
              }}
              disabled={applying}
              onClick={() => applyStatusFilter(filter.id)}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <SecondaryButton
          label={loading ? 'در حال خواندن…' : 'بارگذاری مجدد'}
          onClick={() => setReloadToken((token) => token + 1)}
          disabled={loading || applying}
        />
      </div>
      <span style={styles.meta}>{selected.size > 0 ? selected.size.toLocaleString('fa-IR') + ' کالای انتخاب‌شده' : 'برای دریافت انتخابی، کالاها را علامت بزنید.'}</span>

      {unitsState === 'error' ? <InlineAlert tone="danger" title="خواندن واحدها انجام نشد">بارگذاری مجدد کنید.</InlineAlert> : unitsState === 'ready' && units.length === 0 ? <InlineAlert tone="warning" title="واحد اندازه‌گیری تعریف نشده است">ابتدا در پیش‌نیازهای حسابداری، واحدهای اندازه‌گیری را تعریف کنید.</InlineAlert> : null}

      {transferError !== null ? (
        <InlineAlert tone="danger" title="انتقال انجام نشد">{transferError}</InlineAlert>
      ) : null}

      {error !== null ? (
        <InlineAlert tone="danger" title="خواندن کالاها انجام نشد">
          {error}
        </InlineAlert>
      ) : null}

      {loading && page === null ? (
        <StateBlock state="loading" title="در حال خواندن کالاها…" description="" />
      ) : null}

      {page !== null ? (
        <>
          <div className="acct-table-scroll acct-catalog-grid" key={`${page.snapshot.snapshotId}:${pageIndex}:${sizeRef.current}:${submittedSearch}:${rowFilter}`}>
            <NativeSettingsTable columns={`36px 78px minmax(145px, 1.5fr) minmax(85px, .8fr) minmax(80px,.65fr) minmax(118px,1fr) minmax(125px,1.2fr) minmax(210px,1.1fr) ${ITEM_ACTIONS_COLUMN_WIDTH}`}
              aria-label="کالاهای نرم‌افزار حسابداری"
              style={{ ...styles.table, minWidth: '1117px' }}
            >
              <NativeSettingsHead>
                <NativeSettingsRow>
                  <NativeSettingsHeader style={styles.cell}>
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      disabled={!canManage || pageSelectable.length === 0 || applying}
                      aria-label="انتخاب همه کالاهای مجاز این صفحه"
                      onChange={togglePageSelection}
                    />
                  </NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>کد کالا</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>نام کالا</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>واحد</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>موجودی کل</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>قیمت حسابداری</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>کالای CRM</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>وضعیت</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>عملیات</NativeSettingsHeader>
                </NativeSettingsRow>
              </NativeSettingsHead>
              <NativeSettingsBody>
                {visibleRows.map((row) => {
                  const checked = selected.has(row.externalItemId);
                  const choice = unitChoices.get(row.externalItemId);
                  const selectable = canSelectMappedItem(row, units, choice);
                  const priceLabel =
                    row.priceMicros === null
                      ? 'نامشخص'
                      : `${formatMicrosForDisplay(row.priceMicros)} ${moneyUnitLabel}`;
                  const vendorUnit = vendorUnitObservation(row).vendorUnitName;
                  const crmUnit = units.find(unit => unit.id === effectiveUnitId(row, choice))?.name;
                  const unitLabel = vendorUnit || crmUnit || 'نامشخص';
                  const unitMismatch = !!effectiveUnitId(row, choice) && !crmUnitCompatible(row, units, choice);
                  const stock = row.observation?.totalStock ?? null;

                  return (
                    <NativeSettingsRow key={row.externalItemId}>
                      <NativeSettingsCell style={styles.cell}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!canManage || !selectable || applying || unitsState !== 'ready'}
                          aria-label={`انتخاب ${row.name}`}
                          onChange={() => toggleSelection(row)}
                        />
                      </NativeSettingsCell>
                      <NativeSettingsCell style={{ ...styles.cell, direction: 'ltr', textAlign: 'right' }}>
                        {row.code}
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        <span title={row.name} style={{...SINGLE_LINE_TEXT_STYLE,fontWeight:500}}>{row.name}</span>
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        <span title={unitMismatch ? `${unitLabel} — واحدها متفاوت‌اند` : unitLabel}
                          aria-label={unitMismatch ? `${unitLabel}، واحدها متفاوت‌اند` : undefined}
                          style={{...SINGLE_LINE_TEXT_STYLE,...(unitMismatch ? {color:'var(--t-color-red)'} : {})}}>{unitLabel}</span>
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>{stock===null?'نامشخص':stock.toLocaleString('fa-IR')}</NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>{priceLabel}</NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        {row.suggestedInternalItemName === null
                          ? '—'
                          : <span title={row.suggestedInternalItemName} style={SINGLE_LINE_TEXT_STYLE}>{row.suggestedInternalItemName}</span>}
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        <Badge tone={itemStatusTone(row.decision)}>
                          {ITEM_STATUS_LABELS[row.decision] ??
                            DECISION_LABELS[row.decision] ??
                            'نیازمند بررسی'}
                        </Badge>
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        {row.decision === 'CREATE'
                          ? <SecondaryButton size="compact" label={choice?.unitRecordId ? 'ویرایش واحد' : 'تعیین واحد'} disabled={!canManage || applying || units.length===0} onClick={()=>setMappingRow(row)}/>
                          : '—'}
                      </NativeSettingsCell>
                    </NativeSettingsRow>
                  );
                })}
              </NativeSettingsBody>
            </NativeSettingsTable>
          </div>

          {visibleRows.length === 0 ? (
            <EmptyState
              title={
                rowFilter !== 'ALL'
                  ? `کالایی با وضعیت «${ROW_FILTERS.find((filter) => filter.id === rowFilter)?.label ?? ''}»${submittedSearch === '' ? '' : ` و «${submittedSearch}»`} پیدا نشد`
                  : submittedSearch === ''
                    ? 'کالایی برای نمایش نیست'
                    : `کالایی با «${submittedSearch}» پیدا نشد`
              }
              description=""
            />
          ) : null}

          <Pager
            pageNumber={pageIndex + 1}
            totalKnown={page.totalKnown}
            hasNextPage={page.hasNextPage}
            hasPreviousPage={pageIndex > 0}
            busy={loading || applying}
            rowCount={page.rows.length}
            pageSize={numbered ? sizeRef.current : undefined}
            onPageChange={numbered ? goToPage : undefined}
            onPageSizeChange={numbered ? (size) => goToPage(1, size) : undefined}
            onNext={() => {
              if (numbered) { goToPage(pageIndex + 2); return; }
              if (page.nextCursor === null) {
                return;
              }
              setCursorStack((current) => [...current, page.nextCursor]);
              void loadPage({
                atCursor: page.nextCursor,
                search: submittedSearch,
              });
            }}
            onPrevious={() => {
              if (numbered) { goToPage(pageIndex); return; }
              const nextStack = cursorStack.slice(0, -1);
              const at = nextStack[nextStack.length - 1] ?? null;
              setCursorStack(nextStack);
              void loadPage({ atCursor: at, search: submittedSearch });
            }}
          />
        </>
      ) : null}
      {mappingRow && <SettingsDialog title={mappingRow.name} busy={applying} onClose={() => setMappingRow(null)}
        footer={<><PrimaryButton label="انجام شد" disabled={!canSelectMappedItem(mappingRow, units, unitChoices.get(mappingRow.externalItemId))} onClick={() => setMappingRow(null)} /><SecondaryButton label="بستن" onClick={() => setMappingRow(null)} /></>}>
        {vendorUnitObservation(mappingRow).vendorUnitName && <span>واحد حسابداری: {vendorUnitObservation(mappingRow).vendorUnitName}</span>}
        <UnitCombobox units={units} value={unitChoices.get(mappingRow.externalItemId)?.unitRecordId ?? ''} onChange={id => changeUnitChoice(mappingRow, { unitRecordId: id })} disabled={applying} />
        <div role="group" aria-label="نوع کالا">
          {(['PRODUCT', 'SERVICE'] as const).map(kind => <button type="button" key={kind} aria-pressed={unitChoices.get(mappingRow.externalItemId)?.kind === kind} style={{ ...styles.button, ...(unitChoices.get(mappingRow.externalItemId)?.kind === kind ? styles.buttonPrimary : {}) }} onClick={() => changeUnitChoice(mappingRow, { kind })}>{kind === 'PRODUCT' ? 'کالا' : 'خدمت'}</button>)}
        </div>
        {unitChoices.get(mappingRow.externalItemId)?.unitRecordId && !crmUnitCompatible(mappingRow, units, unitChoices.get(mappingRow.externalItemId)) && <InlineAlert tone="danger" title="واحد ناسازگار">واحد انتخاب‌شده با واحد حسابداری سازگار نیست.</InlineAlert>}
      </SettingsDialog>}
      {receiveOpen && <SettingsDialog title="دریافت کالا از حسابداری" size="lg" onClose={() => setReceiveOpen(false)}
        footer={<><PrimaryButton label={receiveMode === "info" ? "تأیید و دریافت" : "ادامه"} disabled={!canManage || applying || priceTransferBusy || receiveEntries.size === 0 || !receiveModeAvailable} onClick={() => {
          const entries = new Map(receiveEntries);
          setReceiveOpen(false);
          if (receiveMode !== 'info') { void openPriceTransfer(entries); return; }
          void (async () => {
            if (!beginTransfer()) return;
            try { await applySelections(entries, {applyPrices:false}); }
            finally { finishTransfer(); }
          })();
        }} /><SecondaryButton label="انصراف" onClick={() => setReceiveOpen(false)} /></>}>
        <div style={{display:'grid',gap:6}}>
          <strong>{receiveEntries.size.toLocaleString('fa-IR')} کالا برای دریافت</strong>
          {transferError && <div role="alert"><InlineAlert tone="warning">{transferError}</InlineAlert></div>}
          {receiveAll && <span style={styles.meta}>این عملیات شامل همه کالاهای قابل دریافت است، نه فقط نتیجه جست‌وجو.</span>}
          {receiveBlocked > 0 && <InlineAlert tone="warning">{receiveBlocked.toLocaleString('fa-IR')} کالا نیازمند بررسی است و دریافت نمی‌شود.</InlineAlert>}
        </div>
        {receivePricingState==='loading'&&<span role="status" style={styles.meta}>در حال بررسی تنظیمات قیمت…</span>}
        {receivePricingState==='ready'&&!listsAvailable&&<InlineAlert tone="info">فهرست قیمت قابل دریافت تنظیم نشده است. دریافت کالا بدون قیمت یا با قیمت پایه امکان‌پذیر است.</InlineAlert>}
        {receivePricingState==='error'&&<InlineAlert tone="warning">تنظیمات قیمت خوانده نشد. همچنان می‌توانید اطلاعات کالا را دریافت کنید.</InlineAlert>}
        <div role="radiogroup" aria-label="اطلاعات مورد دریافت" style={{display:'grid',gap:10}}>
          {([{value:'info',title:'دریافت کالا بدون قیمت',detail:'فقط اطلاعات کالا؛ قیمت‌های موجود تغییر نمی‌کنند.'},{value:'base',title:'دریافت کالا با قیمت',detail:'فقط قیمت پایه کالا؛ بدون نیاز به فهرست قیمت.'},{value:'lists',title:'دریافت کالا با فهرست قیمت',detail:'قیمت‌ها طبق تطبیق فهرست‌های قیمت دریافت می‌شوند؛ قیمت پایه تغییر نمی‌کند.'}] as const).map(mode => <label key={mode.value} style={{display:'flex',alignItems:'flex-start',gap:8,padding:10,border:'1px solid var(--t-border-color-medium)',borderRadius:6}}>
            <input type="radio" name="receive-kind" checked={receiveMode === mode.value} disabled={mode.value==='base'?!baseAvailable:mode.value==='lists'?!listsAvailable:false} onChange={() => setReceiveMode(mode.value)}/>
            <span style={{display:'grid',gap:4}}><strong>{mode.title}</strong><span style={styles.meta}>{mode.detail}</span>{mode.value==='lists'&&receivePricingState==='ready'&&!listsAvailable&&<span style={styles.meta}>فهرست قیمت فعال با نسخه قابل ویرایش وجود ندارد.</span>}</span>
          </label>)}
        </div>
        <p style={{...styles.meta,margin:0}}>نام، کد و واحد کالاهای موجود تغییر نمی‌کنند.</p>
      </SettingsDialog>}
      {priceTransferOpen && priceTransferContext ? (
        <SettingsDialog
          title={priceReview ? "بررسی تغییرات قیمت" : "دریافت اطلاعات و قیمت کالاها"}
          size="xl"
          busy={priceTransferBusy || applying}
          onClose={() => {
            if (priceTransferBusy || applying) return;
            setPriceTransferOpen(false);
            priceTransferSelection.current = null;
            setPriceReview(null);
          }}
          footer={(
            <>
              <PrimaryButton
                label={priceReview ? "تأیید و دریافت" : "پیش‌نمایش انتقال"}
                disabled={priceTransferBusy || applying || (!includeBase && !includeLists) || (includeLists && (priceDestinations.length===0||priceDestinations.some(row=>!row.selectedVersionId)))}
                onClick={() => void (priceReview ? executeReviewedPrices() : confirmPriceTransfer())}
              />
              <SecondaryButton label="بازگشت" disabled={priceTransferBusy || applying} onClick={() => {setTransferError(null);if(priceReview){setPriceReview(null);}else{setPriceTransferOpen(false);priceTransferSelection.current=null;setReceiveOpen(true);}}} />
              <SecondaryButton
                label="انصراف"
                disabled={priceTransferBusy || applying}
                onClick={() => {
                  setPriceTransferOpen(false);
                  priceTransferSelection.current = null;
                  setPriceReview(null);
                }}
              />
            </>
          )}
        >
          <p style={styles.meta}>
            {`تعداد انتخاب‌شده: ${(priceTransferSelection.current?.size ?? 0).toLocaleString('fa-IR')} · ارز: ${priceTransferContext.commercialCurrencyCode === 'IRR' ? 'ریال' : priceTransferContext.commercialCurrencyCode} · انتشار خودکار انجام نمی‌شود.`}
          </p>
          {transferError && <div role="alert"><InlineAlert tone="danger">{transferError}</InlineAlert></div>}
          {priceReview ? <>
            <div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:8}}>
              <div><span style={styles.meta}>کالاهای جدید</span><strong style={{display:'block'}}>{priceReview.newCount.toLocaleString('fa-IR')}</strong></div>
              <div><span style={styles.meta}>کالاهای موجود</span><strong style={{display:'block'}}>{priceReview.existingCount.toLocaleString('fa-IR')}</strong></div>
              <div><span style={styles.meta}>تغییرات قیمت</span><strong style={{display:'block'}}>{priceReview.changes.length.toLocaleString('fa-IR')}</strong></div>
            </div>
            {priceReview.missingCount>0 && <InlineAlert tone="warning">{priceReview.missingCount.toLocaleString('fa-IR')} قیمت در حسابداری موجود نیست؛ این قیمت‌ها تغییر نمی‌کنند.</InlineAlert>}
            <p style={{...styles.meta,margin:0}}>قیمت پایه مستقیماً ثبت می‌شود؛ تغییرات فهرست قیمت تا انتشار، وارد فروش نمی‌شوند.</p>
            {priceReview.changes.length === 0 ? <InlineAlert tone="info">قیمت جدیدی برای ثبت وجود ندارد. اطلاعات و ارتباط کالاها طبق بررسی ثبت می‌شوند.</InlineAlert> :
              <div style={{overflowX:'auto'}}>
                <table aria-label="تغییرات قیمت" style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
                  <thead><tr>{['کالا','قیمت در CRM','قیمت فعلی','قیمت جدید'].map(label=><th key={label} style={{...styles.cell,textAlign:'start'}}>{label}</th>)}</tr></thead>
                  <tbody>{priceReview.changes.slice(reviewPage*10,reviewPage*10+10).map((change,index) => {
                    const selectedRow = priceReview.selection.get(change.externalItemId);
                    const destination = priceDestinations.find(row=>row.selectedVersionId===change.versionId);
                    return <tr key={change.itemId+':'+change.versionId+':'+index}>
                      <td style={styles.cell}>{selectedRow?.displayName ?? change.externalItemId}</td>
                      <td style={styles.cell}>{change.versionId===null?'قیمت پایه کالا':destination?.priceListName ?? 'فهرست انتخاب‌شده'}</td>
                      <td style={styles.cell}>{change.from === null ? 'ثبت نشده' : displayAccountingPrice(change.from)}</td>
                      <td style={styles.cell}>{displayAccountingPrice(change.to)}</td>
                    </tr>;
                  })}</tbody>
                </table>
                {priceReview.changes.length>10 && <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginTop:8}}>
                  <SecondaryButton label="صفحه قبل" disabled={reviewPage===0} onClick={()=>setReviewPage(page=>page-1)}/>
                  <span style={styles.meta}>{(reviewPage+1).toLocaleString('fa-IR')} از {Math.ceil(priceReview.changes.length/10).toLocaleString('fa-IR')}</span>
                  <SecondaryButton label="صفحه بعد" disabled={(reviewPage+1)*10>=priceReview.changes.length} onClick={()=>setReviewPage(page=>page+1)}/>
                </div>}
              </div>}
          </> : <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {includeBase && <div style={{display:'grid',gap:4}}><strong>قیمت پایه کالا</strong><span style={styles.meta}>{priceTransferContext.baseMapping?'قیمت پایه طبق تنظیمات تطبیق دریافت می‌شود.':'قیمت فروش اصلی حسابداری به عنوان قیمت پایه کالا دریافت می‌شود.'} هیچ فهرست قیمتی تغییر نمی‌کند.</span></div>}
            {includeLists && <strong>فهرست‌های قیمت قابل دریافت</strong>}
            {includeLists && (priceTransferContext.excludedListCount ?? 0)>0 && <InlineAlert tone="warning">{priceTransferContext.excludedListCount!.toLocaleString('fa-IR')} فهرست قیمت دیگر فعال یا معتبر نیست و در این دریافت استفاده نمی‌شود.</InlineAlert>}
            {includeLists && priceTransferContext.destinations.some(row=>row.unavailableReason) && <InlineAlert tone="warning">فهرست‌های بدون نسخه قابل ویرایش در این دریافت استفاده نمی‌شوند. برای دریافت آن قیمت‌ها، ابتدا نسخه قابل ویرایش ایجاد کنید.</InlineAlert>}
            {includeLists && priceDestinations.length===0 && <InlineAlert tone="warning">قیمت قابل دریافت تعریف نشده است. تنظیمات تطبیق قیمت‌ها را بررسی کنید یا فقط اطلاعات کالا را دریافت کنید.</InlineAlert>}
            {includeLists && priceDestinations.map((destination) => (
              <div key={destination.mappingId} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <strong>{draftDestinationLabel(destination)}</strong>
                {destination.unavailableReason ? (
                  <InlineAlert tone="warning" title="فهرست قابل ثبت نیست">{destination.unavailableReason}</InlineAlert>
                ) : (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span>نسخه قابل ویرایش</span>
                    <SearchableCombobox label={`نسخه قابل ویرایش ${destination.priceListName}`} value={destination.selectedVersionId??''}
                      selectedLabel={destination.versions.find(version=>version.id===destination.selectedVersionId)?.name}
                      disabled={priceTransferBusy||applying}
                      loadPage={localComboboxLoader(destination.versions.filter(version=>version.state==='DRAFT').map(version=>({id:version.id,label:version.name,detail:new Date(version.updatedAt).toLocaleString('fa-IR')})))}
                      onChange={option=>setPriceDestinations(current=>current.map(row=>row.priceListId===destination.priceListId?{...row,selectedVersionId:option.id}:row))}/>

                  </label>
                )}
              </div>
            ))}
          </div>}
        </SettingsDialog>
      ) : null}
    </div>
  );
};
