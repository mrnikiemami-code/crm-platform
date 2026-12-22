import { SettingsDialog } from 'src/components/shared/settings-dialog';
import { NativeSettingsRow, NativeSettingsCell } from 'src/components/shared/native-settings-table';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CustomerOutboundGrid, CustomerTransferTable, CustomerTransferToolbar } from 'src/components/accounting/accounting-customer-outbound-grid';
import { enqueueSnackbar } from 'twenty-sdk/front-component';
import { confirmAccountingAction } from 'src/components/accounting/confirm-accounting-action';

import {
  ACCOUNTING_IMPORT_ROUTE,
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
  SubViewBar,
} from 'src/components/accounting/accounting-business-ui';
import {
  PARTY_STATUS_LABELS,
  parsePartyCandidatePage,
  parsePartyMappingPage,
  partyStatusTone,
  type PartyMappingPage,
  type PartyMappingRow,
} from 'src/components/accounting/accounting-mapping-types';
import {
  DECISION_LABELS,
  asRecord,
  readString,
  sharedStyles as styles,
} from 'src/components/accounting/accounting-shared';
import { type PartyStatusFilter } from 'src/domain/accounting/party-status-filter';
import { CustomerFinanceReport, loadLinkedFinanceCustomers, parseFinanceOption, type FinanceCustomerSelection } from 'src/components/accounting/customer-finance-report';
import { SearchableCombobox, localComboboxLoader, type ComboboxLoader, type ComboboxOption } from 'src/components/shared/searchable-combobox';
import {
  EMPTY_PARTY_APPLY_COUNTS,
  PARTY_TYPE_LABELS,
  PartyApplyResultPanel,
  PartyProfileReview,
  addPartyApplyCounts,
  formatPartyApplyCounts,
  linkPartyToAccounting,
  partyReasonMessage,
  readPartyApplyOutcome,
  type PartyApplyCounts,
  type PartyApplyRowResult,
} from 'src/components/accounting/accounting-party-ui';
import { toPersianAccountingMessage } from 'src/domain/accounting/errors';
import { toPersianUiMessage } from 'src/domain/quotation/ui-message';

const PAGE_SIZE = 25;
const APPLY_BATCH_SIZE = 25;
const TRANSFER_ALL_PAGE_CAP = 1000;
const BULK_PAGE_SIZE = 25;
const SINGLE_LINE_TEXT_STYLE: CSSProperties = { display: 'block', minWidth: 0, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

type PartySelection = {
  internalPartyId?: string;
  partyType?: 'PERSON' | 'COMPANY';
  label: string;
  createNew?: boolean;
};

const PARTY_FILTERS: { id: PartyStatusFilter; label: string }[] = [
  { id: 'ALL', label: 'همه' },
  { id: 'PERSON', label: 'اشخاص' },
  { id: 'COMPANY', label: 'شرکت‌ها' },
  { id: 'NEEDS_PICK', label: 'نیازمند انتخاب' },
  { id: 'CONFLICT', label: 'دارای تعارض' },
  { id: 'DUPLICATE', label: 'شناسهٔ تکراری' },
  { id: 'LINKED', label: 'وصل‌شده' },
];

// All valid, unambiguous identities are resolved again on the server. The UI
// sends intent, not a claimed identity match or a request to blindly create.
const isAutoTransferable = (row: PartyMappingRow): boolean =>
  ['LINK_SUGGESTED', 'NEEDS_CRM_RECORD', 'REMOTE_CHANGED'].includes(row.decision) &&
  row.autoEligible === true;

const selectionFromSuggested = (row: PartyMappingRow): PartySelection | null =>
  isAutoTransferable(row) ? { label: row.fullName, createNew: true } : null;

export const AccountingCustomerSection = ({
  connectionId,
  canManage,
  onPendingCountChange,
  onGoToConnections,
  onSubViewChange,
}: {
  connectionId: string | null;
  canManage: boolean;
  onPendingCountChange?: (count: number) => void;
  onGoToConnections?: () => void;
  onSubViewChange?: (label: string | null) => void;
}) => {
  const [page, setPage] = useState<PartyMappingPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchDraft, setSearchDraft] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [filter, setFilter] = useState<PartyStatusFilter>('ALL');
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([null]);
  const [selected, setSelected] = useState<Map<string, PartySelection>>(new Map());
  const [applying, setApplying] = useState(false);
  // One synchronous owner spans collection, confirmation and all write batches.
  // React state is presentation only and must not be used as a re-entrant lock.
  const transferInProgress = useRef(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [outboundOpen, setOutboundOpen] = useState(false);
  const [financeOpen, setFinanceOpen] = useState(false);
  const [pickerFor, setPickerFor] = useState<PartyMappingRow | null>(null);
  const [manualMatches, setManualMatches] = useState<Map<string, PartySelection>>(new Map());
  const [reviewFor, setReviewFor] = useState<PartyMappingRow | null>(null);
  const [reviewMessage, setReviewMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [lastResult, setLastResult] = useState<{ counts: PartyApplyCounts; results: PartyApplyRowResult[]; names: Map<string, string> } | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const sizeRef = useRef(PAGE_SIZE);
  const filterRef = useRef<PartyStatusFilter>('ALL');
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

      try {
        const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, {
          action: 'preview-parties-page',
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
              'خواندن مشتریان نرم‌افزار حسابداری انجام نشد.',
            ),
          );
          return;
        }

        // A server that ignored the filter would show unfiltered rows under a filter label.
        if ((readString(asRecord(response.data.page)?.statusFilter) || 'ALL') !== statusFilter) {
          setError('فیلتر وضعیت روی کل فهرست اعمال نشد؛ فیلتر «همه» را انتخاب کنید.');
          return;
        }

        const result = parsePartyMappingPage(response.data.page);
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
    setFilter('ALL');
    setSelected(new Map());
    setManualMatches(new Map());
    setPickerFor(null);
    void loadPage({ atCursor: null, search: '' });
    return () => { requestId.current++; };
  }, [connectionId, loadPage, reloadToken]);

  useEffect(() => {
    onPendingCountChange?.(page?.summary.NEEDS_CRM_RECORD ?? 0);
  }, [onPendingCountChange, page?.summary.NEEDS_CRM_RECORD]);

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

  const applyStatusFilter = (next: PartyStatusFilter) => {
    if (next === filterRef.current) return;
    filterRef.current = next;
    setFilter(next);
    setSelected(new Map());
    setPage(null);
    setCursorStack([null]);
    void loadPage({ atCursor: null, search: submittedSearch });
  };

  const visibleRows = page === null ? [] : page.rows;

  const pageSelectable = useMemo(
    () =>
      visibleRows.filter(
        (row) =>
          !row.warnings.includes('CRM_CUSTOMER_DELETED') && (selected.has(row.externalPartyId) ||
          manualMatches.has(row.externalPartyId) || isAutoTransferable(row)),
      ),
    [visibleRows, selected, manualMatches],
  );

  const allPageSelected = pageSelectable.length > 0 && pageSelectable.every((row) => selected.has(row.externalPartyId));
  const togglePage = () => {
    setSelected((current) => {
      const next = new Map(current);
      for (const row of pageSelectable) {
        if (allPageSelected) next.delete(row.externalPartyId);
        else if (!next.has(row.externalPartyId)) {
          const choice = manualMatches.get(row.externalPartyId) ?? selectionFromSuggested(row);
          if (choice !== null) next.set(row.externalPartyId, choice);
        }
      }
      return next;
    });
  };

  const toggleRow = (row: PartyMappingRow) => {
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(row.externalPartyId)) {
        next.delete(row.externalPartyId);
        return next;
      }
      const suggested = manualMatches.get(row.externalPartyId) ?? selectionFromSuggested(row);
      if (suggested !== null) {
        next.set(row.externalPartyId, suggested);
        return next;
      }
      // Ambiguous / needs record require an explicit CRM pick first.
      return current;
    });
  };

  const applySelections = async (entries: Map<string, PartySelection>) => {
    if (connectionId === null || entries.size === 0 || !canManage || !transferInProgress.current) {
      throw new Error('ACCOUNTING_TRANSFER_PRECONDITION_FAILED');
    }
    let counts = EMPTY_PARTY_APPLY_COUNTS;
    const results: PartyApplyRowResult[] = [];
    const names = new Map([...entries.entries()].map(([externalPartyId, selection]) => [externalPartyId, selection.label]));
    const all = [...entries.entries()];
    let processed = 0;
    // A batch that fails after earlier batches committed still reports what was written,
    // and the rest as not processed, so the user never re-sends blindly.
    const report = () => setLastResult({ counts: { ...counts, notProcessed: counts.notProcessed + (all.length - processed) }, results: [...results], names });

    try {
      for (let index = 0; index < all.length; index += APPLY_BATCH_SIZE) {
        const batch = all.slice(index, index + APPLY_BATCH_SIZE);
        const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, {
          action: 'apply-parties',
          connectionId,
          allowRemoteVersionUpdate: true,
          selections: batch.map(([externalPartyId, selection]) => ({
            externalPartyId,
            ...(selection.createNew === true
              ? { createNew: true }
              : {
                  internalPartyId: selection.internalPartyId,
                  partyType: selection.partyType,
                }),
          })),
        });

        if (!response.ok || response.data.success !== true) {
          const message = toPersianAccountingMessage(response.data.code, toPersianUiMessage(readString(response.data.message), 'انتقال مشتریان انجام نشد.'));
          setTransferError(message);
          report();
          await enqueueSnackbar({ message, variant: 'error' });
          return;
        }

        const outcome = readPartyApplyOutcome(response.data.outcome);
        if (outcome === null) {
          setTransferError('نتیجه انتقال قابل تأیید نیست؛ قبل از تکرار، فهرست را بارگزاری مجدد کنید.');
          report();
          return;
        }
        counts = addPartyApplyCounts(counts, outcome.counts);
        results.push(...outcome.results);
        processed += batch.length;
      }

      report();
      const written = counts.createdCustomers + counts.createdLinks + counts.updatedLinks + counts.profileUpdates;
      await enqueueSnackbar({
        message: formatPartyApplyCounts(counts),
        variant: counts.refused > 0 || written === 0 ? 'warning' : 'success',
      });
      setSelected(new Map());
      setManualMatches(new Map());
      setPickerFor(null);
      setCursorStack([null]);
      void loadPage({ atCursor: null, search: submittedSearch, refresh: true });
    } catch {
      report();
      setTransferError('پاسخ انتقال دریافت نشد؛ قبل از تکرار، وضعیت ثبت‌شده را بارگزاری مجدد کنید.');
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
    setLastResult(null);
    setApplying(true);
    return true;
  };

  const finishTransfer = () => {
    transferInProgress.current = false;
    setApplying(false);
  };

  const transferSelected = async () => {
    if (selected.size === 0 || !beginTransfer()) return;
    const confirmedSelection = new Map(selected);
    try {
      if (!await confirmAccountingAction(
        `دریافت ${confirmedSelection.size.toLocaleString('fa-IR')} مشتری انتخاب‌شده از حسابداری در CRM انجام شود؟`,
      )) return;
      await applySelections(confirmedSelection);
    } catch {
      setTransferError('انتقال انجام نشد؛ وضعیت اتصال و اطلاعات را بررسی کنید.');
    } finally {
      finishTransfer();
    }
  };

  const receiveOne = async (row: PartyMappingRow) => {
    const choice = selected.get(row.externalPartyId) ?? manualMatches.get(row.externalPartyId) ?? selectionFromSuggested(row);
    if (!choice || !beginTransfer()) return;
    try {
      if (!await confirmAccountingAction('دریافت مشتری «' + row.fullName + '» از حسابداری در CRM انجام شود؟')) return;
      await applySelections(new Map([[row.externalPartyId, choice]]));
    } finally { finishTransfer(); }
  };

  const transferAllEligible = async () => {
    if (!beginTransfer()) return;
    try {
      const collected = new Map<string, PartySelection>();
      let atCursor: string | null = null;
      let pages = 0;
      let skipped = 0;
      let completed = false;

      while (pages < TRANSFER_ALL_PAGE_CAP) {
        const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, {
          action: 'preview-parties-page',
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
              'خواندن فهرست مشتریان برای انتقال همه انجام نشد.',
            ),
            variant: 'error',
          });
          return;
        }

        const mapped = parsePartyMappingPage(response.data.page);
        if (mapped.snapshot.syncStatus !== 'COMPLETE' || mapped.snapshot.degradedReason !== null) {
          await enqueueSnackbar({ message: 'فهرست کامل و تازه نیست؛ انتقال همه متوقف شد.', variant: 'error' }); return;
        }
        for (const row of mapped.rows) {
          const suggested = selectionFromSuggested(row);
          if (suggested !== null) {
            collected.set(row.externalPartyId, suggested);
          } else if (
            row.decision === 'NEEDS_CRM_RECORD' ||
            row.decision === 'AMBIGUOUS_CRM_MATCH' ||
            row.decision === 'DUPLICATE_REMOTE_CODE'
          ) {
            skipped += 1;
          }
        }

        pages += 1;
        if (!mapped.hasNextPage) {
          completed = true;
          break;
        }
        if (mapped.nextCursor === null || mapped.nextCursor === atCursor) break;
        atCursor = mapped.nextCursor;
      }

      if (!completed) {
        await enqueueSnackbar({ message: 'فهرست کامل خوانده نشد؛ انتقال همه انجام نشد.', variant: 'error' });
        return;
      }
      if (collected.size === 0) {
        await enqueueSnackbar({
          message:
            skipped > 0
              ? 'موارد باقی‌مانده نیازمند بررسی هویت هستند.'
              : 'مشتری واجد شرایطی برای انتقال نیست.',
          variant: 'info',
        });
        return;
      }

      if (
        !await confirmAccountingAction(
          `دریافت از حسابداری در CRM: ${collected.size.toLocaleString('fa-IR')} مشتری آماده دریافت هستند. ${skipped.toLocaleString('fa-IR')} مورد نیازمند بررسی دریافت نمی‌شوند. ادامه؟`,
        )
      ) {
        return;
      }

      await applySelections(collected);
    } catch {
      setTransferError('انتقال کامل نشد؛ قبل از تکرار، وضعیت ثبت‌شده را بارگزاری مجدد کنید.');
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
        description="برای انتقال مشتری، ابتدا یک اتصال پیش‌فرض فعال در بخش اتصال‌ها تنظیم کنید."
        action={
          onGoToConnections === undefined ? undefined : (
            <PrimaryButton label="رفتن به اتصال‌ها" onClick={onGoToConnections} />
          )
        }
      />
    );
  }

  if (financeOpen) {
    return <CustomerFinancePanel key={connectionId} connectionId={connectionId} canManage={canManage}
      onBack={() => { setFinanceOpen(false); onSubViewChange?.(null); }} />;
  }

  if (outboundOpen) {
    return <CustomerOutboundGrid key={connectionId} connectionId={connectionId} canManage={canManage}
      onBack={() => { setOutboundOpen(false); onSubViewChange?.(null); setReloadToken(token => token + 1); }}
      onFinance={() => { setFinanceOpen(true); onSubViewChange?.('گزارش مالی مشتری'); }} />;
  }

  const openPicker = (row: PartyMappingRow) => setPickerFor(row);
  const closePicker = () => setPickerFor(null);

  const closeReview = () => {
    setReviewFor(null);
    setReviewMessage(null);
    onSubViewChange?.(null);
  };

  const applyReview = async (row: PartyMappingRow, fields: string[]) => {
    if (row.suggestedInternalPartyId === null || row.suggestedInternalPartyType === null || !beginTransfer()) return;
    try {
      if (!await confirmAccountingAction(`${fields.length.toLocaleString('fa-IR')} فیلد از اطلاعات حسابداری در مشتری CRM «${row.fullName}» جایگزین شود؟`)) return;
      const result = await linkPartyToAccounting({
        connectionId, externalPartyId: row.externalPartyId, internalPartyId: row.suggestedInternalPartyId, partyType: row.suggestedInternalPartyType,
        updateProfile: { fields, reviewedRemoteVersion: row.remoteVersion, expectedCustomerUpdatedAt: row.crmUpdatedAt },
      });
      if (!result.ok) { setReviewMessage({ tone: 'danger', text: result.message }); return; }
      setReviewMessage({ tone: 'success', text: formatPartyApplyCounts(result.counts) });
      setReviewFor(null);
      onSubViewChange?.(null);
      setLastResult({ counts: result.counts, results: result.results, names: new Map([[row.externalPartyId, row.fullName]]) });
      void loadPage({ atCursor: null, search: submittedSearch, refresh: true });
    } finally {
      finishTransfer();
    }
  };

  if (reviewFor !== null) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-3)' }}>
        <SubViewBar label="بررسی تغییرات" backLabel="بازگشت به فهرست مشتریان" onBack={closeReview} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <strong>{reviewFor.fullName}</strong>
          <Badge tone="info">{PARTY_TYPE_LABELS[reviewFor.suggestedInternalPartyType ?? reviewFor.partyType]}</Badge>
          <span style={styles.meta}>کد حسابداری: {reviewFor.code || reviewFor.externalPartyId}</span>
        </div>
        <span style={styles.meta}>اتصال یا تأیید نسخه هیچ فیلدی از CRM را تغییر نمی‌دهد؛ فقط فیلدهایی که انتخاب کنید جایگزین می‌شوند.</span>
        <PartyProfileReview changes={reviewFor.profileChanges} canManage={canManage} busy={applying}
          onApply={(fields) => void applyReview(reviewFor, fields)} />
        {reviewMessage !== null ? <InlineAlert tone={reviewMessage.tone} title="به‌روزرسانی اطلاعات">{reviewMessage.text}</InlineAlert> : null}
      </div>
    );
  }

  return (
    <div className="acct-list-section" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-3)' }}>
      <CustomerTransferToolbar direction="INCOMING" tabsDisabled={!canManage || applying}
        onDirectionChange={() => { setOutboundOpen(true); onSubViewChange?.(null); }}
        selectedCount={selected.size}
        primaryLabel={applying ? 'در حال دریافت…' : selected.size ? `دریافت انتخاب‌شده‌ها (${selected.size.toLocaleString('fa-IR')})` : 'دریافت همه از حسابداری'}
        primaryDisabled={!canManage || applying || loading || page === null}
        onPrimary={() => selected.size ? void transferSelected() : void transferAllEligible()}
        onClearSelection={() => setSelected(new Map())} clearDisabled={applying}
        onFinance={() => { setFinanceOpen(true); onSubViewChange?.('گزارش مالی مشتری'); }}
        financeDisabled={!canManage || applying || loading} />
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
              placeholder="نام، کد ملی یا شناسه"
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
          {PARTY_FILTERS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              aria-pressed={filter === entry.id ? 'true' : 'false'}
              style={{
                ...styles.button,
                ...(filter === entry.id ? styles.buttonPrimary : {}),
              }}
              disabled={applying}
              onClick={() => applyStatusFilter(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>

        <SecondaryButton
          label={loading ? 'در حال خواندن…' : 'بارگزاری مجدد'}
          onClick={() => setReloadToken((token) => token + 1)}
          disabled={loading || applying}
        />
      </div>
      <span style={styles.meta}>مشتریان حسابداری را برای ایجاد یا اتصال به مشتری CRM انتخاب کنید.</span>
      {transferError !== null ? (
        <InlineAlert tone="danger" title="انتقال انجام نشد">{transferError}</InlineAlert>
      ) : null}

      {lastResult !== null ? (
        <PartyApplyResultPanel counts={lastResult.counts} results={lastResult.results} names={lastResult.names} />
      ) : null}

      {error !== null ? (
        <InlineAlert tone="danger" title="خواندن مشتریان انجام نشد">
          {error}
        </InlineAlert>
      ) : null}

      {loading && page === null ? (
        <StateBlock state="loading" title="در حال خواندن مشتریان…" description="" />
      ) : null}

      {page !== null ? (
        <>
          <div className="acct-table-scroll acct-catalog-grid" key={`${page.snapshot.snapshotId}:${pageIndex}:${sizeRef.current}:${submittedSearch}:${filter}`}>
            <CustomerTransferTable label="مشتریان نرم‌افزار حسابداری" checked={allPageSelected} disabled={!canManage || applying || pageSelectable.length === 0} onSelectPage={togglePage}>
                {visibleRows.map((row) => {
                  const selection = selected.get(row.externalPartyId);
                  const matched = manualMatches.get(row.externalPartyId);
                  const linked =
                    row.decision === 'IN_SYNC' || row.decision === 'REMOTE_CHANGED';
                  const deletedCustomer = row.warnings.includes('CRM_CUSTOMER_DELETED');
                  const canCheck = !deletedCustomer && (isAutoTransferable(row) || matched !== undefined || selection !== undefined);
                  const hasStagedMatch = matched !== undefined && !deletedCustomer && !linked;

                  return (
                    <NativeSettingsRow key={row.externalPartyId}>
                      <NativeSettingsCell style={styles.cell}>
                        <input
                          type="checkbox"
                          checked={selection !== undefined}
                          disabled={!canManage || applying || !canCheck}
                          aria-label={`انتخاب ${row.fullName}`}
                          onChange={() => toggleRow(row)}
                        />
                      </NativeSettingsCell>
                      <NativeSettingsCell style={{ ...styles.cell, direction: 'ltr', textAlign: 'right' }}>
                        <span title={row.code || row.externalPartyId} style={SINGLE_LINE_TEXT_STYLE}>{row.code || row.externalPartyId}</span>
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}><span title={row.fullName} style={SINGLE_LINE_TEXT_STYLE}>{row.fullName}</span></NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>{PARTY_TYPE_LABELS[row.partyType]}</NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        {row.nationalCode === null ? '—' : row.nationalCode}
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        {hasStagedMatch ? (
                          <button type="button" disabled={!canManage || applying}
                            aria-label={'تغییر مشتری متناظر برای ' + row.fullName} title={'تغییر مشتری متناظر: ' + matched.label}
                            style={{ ...styles.button, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4, width: '100%', minWidth: 0, height: 24, padding: '0 6px', color: 'var(--t-color-blue)' }}
                            onClick={() => openPicker(row)}>
                            <span style={SINGLE_LINE_TEXT_STYLE}>{matched.label}</span><span aria-hidden="true" style={{ flexShrink: 0 }}>⌄</span>
                          </button>
                        ) : <span style={SINGLE_LINE_TEXT_STYLE}>{linked ? 'وصل‌شده' : '—'}</span>}
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        <div style={{ ...SINGLE_LINE_TEXT_STYLE, width: '100%' }} title={row.conflictCode ? partyReasonMessage(row.conflictCode) : PARTY_STATUS_LABELS[row.decision] ?? DECISION_LABELS[row.decision] ?? row.decision}>
                          <Badge tone={deletedCustomer ? 'warning' : hasStagedMatch ? 'info' : partyStatusTone(row.decision)}>
                            {deletedCustomer ? 'مشتری حذف‌شده؛ بررسی در CRM' : hasStagedMatch ? 'مشتری انتخاب شد' : (PARTY_STATUS_LABELS[row.decision] ??
                              DECISION_LABELS[row.decision] ??
                              row.decision)}
                          </Badge>
                          {!hasStagedMatch && row.conflictCode !== null && row.conflictCode !== 'CRM_CUSTOMER_DELETED' ? (
                            <span style={styles.meta}>{partyReasonMessage(row.conflictCode)}</span>
                          ) : null}
                        </div>
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        {row.profileChanges.length > 0 && row.suggestedInternalPartyId !== null ? (
                          <SecondaryButton size="compact" label="بررسی تغییرات" disabled={!canManage || applying}
                            onClick={() => { setReviewFor(row); setReviewMessage(null); onSubViewChange?.('بررسی تغییرات'); }} />
                        ) : !deletedCustomer && !linked && canCheck ? (
                          <SecondaryButton size="compact" label="دریافت" disabled={!canManage || applying} onClick={() => void receiveOne(row)} />
                        ) : deletedCustomer || linked ? (
                          '—'
                        ) : row.decision === 'DUPLICATE_REMOTE_CODE' ? (
                          '—'
                        ) : (
                          <SecondaryButton size="compact" label="تطبیق مشتری"
                            disabled={!canManage || applying}
                            onClick={() => openPicker(row)}
                          />
                        )}
                      </NativeSettingsCell>
                    </NativeSettingsRow>
                  );
                })}
              </CustomerTransferTable>
          </div>

          {visibleRows.length === 0 ? (
            <EmptyState
              title={
                filter !== 'ALL'
                  ? `مشتری‌ای با وضعیت «${PARTY_FILTERS.find((entry) => entry.id === filter)?.label ?? ''}»${submittedSearch === '' ? '' : ` و «${submittedSearch}»`} پیدا نشد`
                  : submittedSearch === ''
                    ? 'مشتری‌ای برای نمایش نیست'
                    : `مشتری‌ای با «${submittedSearch}» پیدا نشد`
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
      {pickerFor !== null ? (
        <CustomerMatchDialog key={pickerFor.externalPartyId} connectionId={connectionId} row={pickerFor} current={manualMatches.get(pickerFor.externalPartyId)}
          onClose={closePicker} onPick={(choice) => {
            const externalPartyId = pickerFor.externalPartyId;
            setManualMatches(current => new Map(current).set(externalPartyId, choice));
            setSelected(current => new Map(current).set(externalPartyId, choice));
            closePicker();
          }} />
      ) : null}
    </div>
  );
};

// Use the existing searchable CRM customer picker inside the standard settings
// dialog, rather than opening a page with an unlabelled list of unrelated records.
const CustomerMatchDialog = ({ connectionId, row, current, onClose, onPick }: {
  connectionId: string;
  row: PartyMappingRow;
  current?: PartySelection;
  onClose: () => void;
  onPick: (choice: PartySelection) => void;
}) => {
  const [partyType, setPartyType] = useState<'PERSON' | 'COMPANY'>(
    current?.partyType ?? (row.partyType === 'UNKNOWN' ? row.suggestedInternalPartyType ?? 'PERSON' : row.partyType),
  );
  const [choice, setChoice] = useState<ComboboxOption | null>(
    current?.internalPartyId ? { id: current.internalPartyId, label: current.label } : null,
  );
  // Keep the accounting-specific authorization and connection scope; only the
  // presentation is shared with the other searchable CRM selectors.
  const [scope, setScope] = useState<'MATCHED' | 'SEARCH'>('MATCHED');
  const suggestions = (row.matchCandidates ?? []).filter(candidate => candidate.partyType === partyType);
  const matchedOptions = suggestions.map(candidate => ({
    id: candidate.id,
    label: candidate.label,
    detail: candidate.matchedBy.map(reason => ({
      NATIONAL_ID: 'شناسه ملی یکسان',
      ECONOMIC_CODE: 'کد اقتصادی یکسان',
      MOBILE: 'شماره همراه یکسان',
      NAME: 'نام یکسان',
    })[reason]).join('، '),
  }));
  const cursors = useRef(new Map<string, string>());
  const loadCandidates: ComboboxLoader = async (search, offset) => {
    if (scope === 'MATCHED') return localComboboxLoader(matchedOptions)(search, offset);
    // Broad search is explicitly requested and never runs without a query.
    if (search.trim().length < 2) return { options: [], nextOffset: null };
    const key = (at: number) => JSON.stringify([partyType, search, at]);
    const cursor = offset === 0 ? null : cursors.current.get(key(offset));
    if (offset > 0 && !cursor) return { options: [], nextOffset: null };
    const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, {
      action: 'search-party-candidates', connectionId, partyType, search,
      cursor: cursor ?? null, pageSize: 25,
    });
    if (!response.ok || response.data.success !== true) {
      throw new Error(toPersianUiMessage(
        readString(response.data.message), 'جست‌وجوی مشتریان CRM انجام نشد.',
      ));
    }
    const page = parsePartyCandidatePage(response.data.candidates);
    const options = page.rows.map(candidate => ({
      id: candidate.id, label: candidate.label, ...(candidate.detail ? { detail: candidate.detail } : {}),
    }));
    const nextOffset = page.hasNextPage && page.endCursor && page.endCursor !== cursor && options.length > 0
      ? offset + options.length : null;
    if (nextOffset !== null && page.endCursor) cursors.current.set(key(nextOffset), page.endCursor);
    return { options, nextOffset };
  };

  return (
    <SettingsDialog title="تطبیق مشتری حسابداری با CRM" size="lg" onClose={onClose}
      footer={<><PrimaryButton label="تأیید مشتری متناظر" disabled={choice === null} onClick={() => {
        if (choice) onPick({ internalPartyId: choice.id, partyType, label: choice.label });
      }} /><SecondaryButton label="انصراف" onClick={onClose} /></>}>
      <div style={styles.section}>
        <span style={styles.meta}>مشتری در حسابداری</span>
        <strong style={{ overflowWrap: 'anywhere' }}>{row.fullName}</strong>
        <div style={styles.row}>
          <Badge tone="neutral">{PARTY_TYPE_LABELS[row.partyType]}</Badge>
          <span style={styles.meta}>کد حسابداری: {row.code || row.externalPartyId}</span>
        </div>
        {row.conflictCode !== null ? <span style={styles.warning}>{partyReasonMessage(row.conflictCode)}</span> : null}
      </div>
      <span style={styles.meta}>مشتری موجود در CRM را که به همین مشتری حسابداری تعلق دارد انتخاب کنید. اتصال فقط پس از زدن «دریافت» و بررسی سرور ثبت می‌شود؛ مشتری تکراری ایجاد نمی‌شود.</span>
      <div style={styles.row} role="group" aria-label="نوع مشتری در CRM">
        {(['PERSON', 'COMPANY'] as const).map(type => (
          <label key={type} style={{ ...styles.label, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="radio" checked={partyType === type} onChange={() => { setPartyType(type); setChoice(null); }} />
            {PARTY_TYPE_LABELS[type]}{scope === 'MATCHED' ? ' (' + (row.matchCandidates ?? []).filter(candidate => candidate.partyType === type).length.toLocaleString('fa-IR') + ')' : ''}
          </label>
        ))}
      </div>
      <div style={styles.row} role="group" aria-label="فیلتر مشتریان">
        <button type="button" aria-pressed={scope === 'MATCHED'} style={{ ...styles.button, ...(scope === 'MATCHED' ? styles.buttonPrimary : {}) }} onClick={() => setScope('MATCHED')}>مشتریان متناظر</button>
        <button type="button" aria-pressed={scope === 'SEARCH'} style={{ ...styles.button, ...(scope === 'SEARCH' ? styles.buttonPrimary : {}) }} onClick={() => setScope('SEARCH')}>جست‌وجوی سایر مشتریان</button>
      </div>
      {scope === 'MATCHED' && suggestions.length === 0 ? (
        <span style={styles.meta}>مشتری متناظر احتمالی در این نوع پیدا نشد. برای انتخاب مشتری دیگر، جست‌وجوی سایر مشتریان را بزنید.</span>
      ) : scope === 'SEARCH' ? (
        <span style={styles.meta}>حداقل دو حرف از نام مشتری را جست‌وجو کنید.</span>
      ) : row.matchCandidatesTruncated ? (
        <span style={styles.meta}>تا ۵۰ مشتری متناظر در هر نوع نمایش داده می‌شوند؛ برای موارد دیگر جست‌وجو کنید.</span>
      ) : null}
      <SearchableCombobox
        key={partyType + ':' + scope}
        label="مشتری متناظر در CRM"
        value={choice?.id ?? ''}
        selectedLabel={choice?.label}
        placeholder={scope === 'MATCHED' ? 'انتخاب از مشتریان متناظر…' : 'جست‌وجوی مشتری در CRM…'}
        loadPage={loadCandidates}
        onChange={setChoice}
      />
    </SettingsDialog>
  );
};

const CustomerFinancePanel = ({ connectionId, canManage, onBack }: {
  connectionId: string; canManage: boolean; onBack: () => void;
}) => {
  const [selection, setSelection] = useState<FinanceCustomerSelection | null>(null);
  return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-3)' }}>
    <SubViewBar label="گزارش مالی مشتری" backLabel="بازگشت به فهرست مشتریان" onBack={onBack} />
    {!canManage ? <InlineAlert tone="danger" title="دسترسی محدود">مجوز تنظیمات حسابداری لازم است.</InlineAlert> : <>
      <div style={{ ...styles.label, maxWidth: 420 }}>
        <span>مشتری متصل به حسابداری</span>
        <SearchableCombobox label="مشتری متصل به حسابداری" value={selection ? selection.type + ':' + selection.id : ''}
          selectedLabel={selection?.label} placeholder="جست‌وجوی نام یا کد حسابداری…"
          loadPage={loadLinkedFinanceCustomers(connectionId)}
          onChange={option => { const next = parseFinanceOption(option); if (next) setSelection(next); }} />
      </div>
      {selection
        ? <CustomerFinanceReport key={selection.type + ':' + selection.id} connectionId={connectionId} selection={selection} canManage={canManage} />
        : <span style={styles.meta}>فقط مشتریانی که به این اتصال حسابداری متصل‌اند در فهرست نمایش داده می‌شوند.</span>}
    </>}
  </div>;
};
