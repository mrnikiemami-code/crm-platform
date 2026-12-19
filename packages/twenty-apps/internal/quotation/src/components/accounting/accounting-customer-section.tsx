import { NativeSettingsTable, NativeSettingsHead, NativeSettingsBody, NativeSettingsRow, NativeSettingsHeader, NativeSettingsCell } from 'src/components/shared/native-settings-table';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CustomerOutboundGrid } from 'src/components/accounting/accounting-customer-outbound-grid';
import { enqueueSnackbar } from 'twenty-sdk/front-component';
import { confirmAccountingAction } from 'src/components/accounting/confirm-accounting-action';

import {
  ACCOUNTING_CONNECTION_ROUTE,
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
  type PartyCandidatePage,
  type PartyCandidateRow,
  type PartyMappingPage,
  type PartyMappingRow,
} from 'src/components/accounting/accounting-mapping-types';
import {
  DECISION_LABELS,
  readString,
  sharedStyles as styles,
} from 'src/components/accounting/accounting-shared';
import { CustomerFinanceReport } from 'src/components/accounting/customer-finance-report';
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
import { loadIrrPriceListOptions } from 'src/services/quotation-price-list-picker.service';
import { toPersianUiMessage } from 'src/domain/quotation/ui-message';

const PAGE_SIZE = 25;
const CANDIDATE_PAGE_SIZE = 10;
const APPLY_BATCH_SIZE = 25;
const TRANSFER_ALL_PAGE_CAP = 1000;
const BULK_PAGE_SIZE = 25;
const PARTY_ACTIONS_COLUMN_WIDTH = '112px';
const SINGLE_LINE_TEXT_STYLE: CSSProperties = { display: 'block', minWidth: 0, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

type PartySelection = {
  internalPartyId?: string;
  partyType?: 'PERSON' | 'COMPANY';
  label: string;
  createNew?: boolean;
};

type PartyFilter = 'ALL' | 'PERSON' | 'COMPANY' | 'NEEDS_PICK' | 'CONFLICT' | 'DUPLICATE' | 'LINKED';

const PARTY_FILTERS: { id: PartyFilter; label: string }[] = [
  { id: 'ALL', label: 'همه' },
  { id: 'PERSON', label: 'اشخاص' },
  { id: 'COMPANY', label: 'شرکت‌ها' },
  { id: 'NEEDS_PICK', label: 'نیازمند انتخاب' },
  { id: 'CONFLICT', label: 'دارای تعارض' },
  { id: 'DUPLICATE', label: 'شناسهٔ تکراری' },
  { id: 'LINKED', label: 'وصل‌شده' },
];

const matchesPartyFilter = (row: PartyMappingRow, filter: PartyFilter): boolean => {
  if (filter === 'ALL') {
    return true;
  }
  if (filter === 'PERSON' || filter === 'COMPANY') {
    return row.partyType === filter;
  }
  if (filter === 'CONFLICT') {
    return row.conflictCode !== null;
  }
  if (filter === 'DUPLICATE') {
    return row.decision === 'DUPLICATE_REMOTE_CODE';
  }
  if (filter === 'LINKED') {
    return row.decision === 'IN_SYNC' || row.decision === 'REMOTE_CHANGED';
  }
  return (
    row.decision === 'NEEDS_CRM_RECORD' ||
    row.decision === 'AMBIGUOUS_CRM_MATCH' ||
    row.decision === 'LINK_SUGGESTED'
  );
};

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
  const [filter, setFilter] = useState<PartyFilter>('ALL');
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([null]);
  const [selected, setSelected] = useState<Map<string, PartySelection>>(new Map());
  const [applying, setApplying] = useState(false);
  // One synchronous owner spans collection, confirmation and all write batches.
  // React state is presentation only and must not be used as a re-entrant lock.
  const transferInProgress = useRef(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [outboundOpen, setOutboundOpen] = useState(false);
  const [financeOpen, setFinanceOpen] = useState(false);
  const [commercialOpen, setCommercialOpen] = useState(false);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [reviewFor, setReviewFor] = useState<PartyMappingRow | null>(null);
  const [reviewMessage, setReviewMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [lastResult, setLastResult] = useState<{ counts: PartyApplyCounts; results: PartyApplyRowResult[]; names: Map<string, string> } | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const sizeRef = useRef(PAGE_SIZE);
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
    setFilter('ALL');
    setSelected(new Map());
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

  const applySearch = (term: string) => {
    setSubmittedSearch(term);
    setFilter('ALL');
    setCursorStack([null]);
    void loadPage({ atCursor: null, search: term });
  };

  const visibleRows = useMemo(
    () => (page === null ? [] : page.rows.filter((row) => matchesPartyFilter(row, filter))),
    [page, filter],
  );

  const pageSelectable = useMemo(
    () =>
      visibleRows.filter(
        (row) =>
          selected.has(row.externalPartyId) ||
          isAutoTransferable(row),
      ),
    [visibleRows, selected],
  );

  const allPageSelected = pageSelectable.length > 0 && pageSelectable.every((row) => selected.has(row.externalPartyId));
  const togglePage = () => {
    setSelected((current) => {
      const next = new Map(current);
      for (const row of pageSelectable) {
        if (allPageSelected) next.delete(row.externalPartyId);
        else if (!next.has(row.externalPartyId)) {
          const choice = selectionFromSuggested(row);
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
      const suggested = selectionFromSuggested(row);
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
        `انتقال ${confirmedSelection.size.toLocaleString('fa-IR')} مشتری انتخاب‌شده انجام شود؟`,
      )) return;
      await applySelections(confirmedSelection);
    } catch {
      setTransferError('انتقال انجام نشد؛ وضعیت اتصال و اطلاعات را بررسی کنید.');
    } finally {
      finishTransfer();
    }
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
          `انتقال همه: ${collected.size.toLocaleString('fa-IR')} مشتری واجد شرایط. موارد نیازمند بررسی دستی: ${skipped.toLocaleString('fa-IR')}. ادامه؟`,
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

  if (commercialOpen) {
    return <CustomerCommercialPanel key={connectionId} connectionId={connectionId} canManage={canManage}
      onBack={() => { setCommercialOpen(false); onSubViewChange?.(null); }} />;
  }

  if (outboundOpen) {
    return <CustomerOutboundGrid key={connectionId} connectionId={connectionId} canManage={canManage}
      onBack={() => { setOutboundOpen(false); onSubViewChange?.(null); setReloadToken(token => token + 1); }}
      onFinance={() => { setFinanceOpen(true); onSubViewChange?.('گزارش مالی مشتری'); }}
      onCommercial={() => { setCommercialOpen(true); onSubViewChange?.('تنظیمات تجاری مشتری'); }} />;
  }

  const openPicker = (externalPartyId: string) => {
    setPickerFor(externalPartyId);
    onSubViewChange?.('انتخاب مشتری CRM');
  };
  const closePicker = () => {
    setPickerFor(null);
    onSubViewChange?.(null);
  };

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

  if (pickerFor !== null) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-3)' }}>
        <SubViewBar
          label="انتخاب مشتری CRM"
          backLabel="بازگشت به فهرست مشتریان"
          onBack={closePicker}
        />
        <CustomerPicker
          connectionId={connectionId}
          onPick={(candidate, partyType) => {
            setSelected((current) => {
              const next = new Map(current);
              next.set(pickerFor, {
                internalPartyId: candidate.id,
                partyType,
                label: candidate.label,
              });
              return next;
            });
            closePicker();
          }}
        />
      </div>
    );
  }

  return (
    <div className="acct-list-section" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-3)' }}>
      <div style={{ ...styles.row, flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <div role="group" aria-label="جهت انتقال" style={styles.row}>
          <span aria-current="page" style={{ ...styles.button, ...styles.buttonPrimary }}>دریافت از حسابداری</span>
          <SecondaryButton label="ارسال به حسابداری" disabled={!canManage || applying || loading} onClick={() => { setOutboundOpen(true); onSubViewChange?.(null); }} />
        </div>
        <div role="group" aria-label="عملیات گروهی" style={styles.row}>
          <SecondaryButton label="تنظیمات تجاری مشتری" disabled={!canManage || applying || loading} onClick={() => { setCommercialOpen(true); onSubViewChange?.('تنظیمات تجاری مشتری'); }} />
          <SecondaryButton label="گزارش مالی مشتری" disabled={!canManage || applying || loading} onClick={() => { setFinanceOpen(true); onSubViewChange?.('گزارش مالی مشتری'); }} />
          <PrimaryButton label={applying ? 'در حال دریافت…' : selected.size ? `دریافت از حسابداری (${selected.size.toLocaleString('fa-IR')})` : 'دریافت همه از حسابداری'}
            disabled={!canManage || applying || loading || page === null} onClick={() => selected.size ? void transferSelected() : void transferAllEligible()} />
          {selected.size > 0 ? <SecondaryButton label="لغو انتخاب" disabled={applying} onClick={() => setSelected(new Map())} /> : null}
        </div>
      </div>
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
              onClick={() => setFilter(entry.id)}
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
          <div className="acct-table-scroll acct-catalog-grid" key={`${page.snapshot.snapshotId}:${pageIndex}:${sizeRef.current}:${submittedSearch}`}>
            <NativeSettingsTable columns={`36px minmax(100px, 1fr) minmax(130px, 1.3fr) minmax(60px, .6fr) minmax(110px,1fr) minmax(100px,1fr) minmax(210px,1.6fr) ${PARTY_ACTIONS_COLUMN_WIDTH}`}
              aria-label="مشتریان نرم‌افزار حسابداری"
              style={{ ...styles.table, minWidth: '840px' }}
            >
              <NativeSettingsHead>
                <NativeSettingsRow>
                  <NativeSettingsHeader style={styles.cell}>
                    <input type="checkbox" aria-label="انتخاب مشتریان این صفحه" checked={allPageSelected} disabled={!canManage || applying || pageSelectable.length === 0} onChange={togglePage} />
                  </NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>کد حسابداری</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>نام مشتری</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>نوع</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>کد ملی یا شناسه ملی</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>مشتری CRM</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>وضعیت</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>عملیات</NativeSettingsHeader>
                </NativeSettingsRow>
              </NativeSettingsHead>
              <NativeSettingsBody>
                {visibleRows.map((row) => {
                  const selection = selected.get(row.externalPartyId);
                  const linked =
                    row.decision === 'IN_SYNC' || row.decision === 'REMOTE_CHANGED';
                  const deletedCustomer = row.warnings.includes('CRM_CUSTOMER_DELETED');
                  const canCheck = !deletedCustomer && (isAutoTransferable(row) || selection !== undefined);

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
                        <span title={row.code !== '' && row.code !== row.externalPartyId ? `${row.code} (${row.externalPartyId})` : row.externalPartyId} style={SINGLE_LINE_TEXT_STYLE}>{row.code !== '' && row.code !== row.externalPartyId ? `${row.code} (${row.externalPartyId})` : row.externalPartyId}</span>
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}><span title={row.fullName} style={SINGLE_LINE_TEXT_STYLE}>{row.fullName}</span></NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>{PARTY_TYPE_LABELS[row.partyType]}</NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        {row.nationalCode === null ? '—' : row.nationalCode}
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        <span style={SINGLE_LINE_TEXT_STYLE} title={selection?.label ?? (linked ? 'وصل‌شده' : '—')}>{selection === undefined ? linked ? 'وصل‌شده' : '—' : selection.label}</span>
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        <div style={{ ...SINGLE_LINE_TEXT_STYLE, width: '100%' }} title={row.conflictCode ? partyReasonMessage(row.conflictCode) : PARTY_STATUS_LABELS[row.decision] ?? DECISION_LABELS[row.decision] ?? row.decision}>
                          <Badge tone={deletedCustomer ? 'warning' : partyStatusTone(row.decision)}>
                            {deletedCustomer ? 'مشتری حذف‌شده؛ بررسی در CRM' : (PARTY_STATUS_LABELS[row.decision] ??
                              DECISION_LABELS[row.decision] ??
                              row.decision)}
                          </Badge>
                          {row.conflictCode !== null && row.conflictCode !== 'CRM_CUSTOMER_DELETED' ? (
                            <span style={styles.meta}>{partyReasonMessage(row.conflictCode)}</span>
                          ) : null}
                        </div>
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        {row.profileChanges.length > 0 && row.suggestedInternalPartyId !== null ? (
                          <SecondaryButton size="compact" label="بررسی تغییرات" disabled={!canManage || applying}
                            onClick={() => { setReviewFor(row); setReviewMessage(null); onSubViewChange?.('بررسی تغییرات'); }} />
                        ) : deletedCustomer || linked || isAutoTransferable(row) ? (
                          '—'
                        ) : row.decision === 'DUPLICATE_REMOTE_CODE' ? (
                          '—'
                        ) : (
                          <SecondaryButton size="compact"
                            label={
                              selection === undefined ? 'انتخاب CRM' : 'تغییر'
                            }
                            disabled={!canManage || applying}
                            onClick={() => openPicker(row.externalPartyId)}
                          />
                        )}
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
                submittedSearch === ''
                  ? 'مشتری‌ای برای نمایش نیست'
                  : `مشتری‌ای با «${submittedSearch}» پیدا نشد`
              }
              description=""
            />
          ) : null}

          {filter !== 'ALL' ? <span style={styles.meta}>فیلتر وضعیت فقط روی این صفحه اعمال می‌شود؛ تعداد و صفحه‌بندی بر اساس کل نتیجهٔ جست‌وجو است.</span> : null}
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
    </div>
  );
};

const CustomerPicker = ({
  connectionId,
  onPick,
}: {
  connectionId: string;
  onPick: (candidate: PartyCandidateRow, partyType: 'PERSON' | 'COMPANY') => void;
}) => {
  const [partyType, setPartyType] = useState<'PERSON' | 'COMPANY'>('COMPANY');
  const [draft, setDraft] = useState('');
  const [page, setPage] = useState<PartyCandidatePage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = useCallback(
    async ({
      term,
      atCursor,
      type,
    }: {
      term: string;
      atCursor: string | null;
      type: 'PERSON' | 'COMPANY';
    }) => {
      setLoading(true);
      setError(null);

      try {
        const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, {
          action: 'search-party-candidates',
          connectionId,
          partyType: type,
          search: term,
          cursor: atCursor,
          pageSize: CANDIDATE_PAGE_SIZE,
        });

        if (!response.ok || response.data.success !== true) {
          setError(
            toPersianUiMessage(
              readString(response.data.message),
              'جست‌وجوی مشتریان CRM انجام نشد.',
            ),
          );
          return;
        }

        setPage(parsePartyCandidatePage(response.data.candidates));
      } catch {
        setError('ارتباط با سرور برقرار نشد.');
      } finally {
        setLoading(false);
      }
    },
    [connectionId],
  );

  useEffect(() => {
    void search({ term: '', atCursor: null, type: partyType });
  }, [partyType, search]);

  return (
    <div
      style={{
        border: '1px solid var(--t-border-color-medium)',
        borderRadius: 'var(--t-border-radius-sm)',
        padding: 'var(--t-spacing-3)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--t-spacing-2)',
        background: 'var(--t-background-secondary)',
      }}
    >
      <div style={styles.row}>
        <label style={{ ...styles.label, display: 'flex', alignItems: 'center', gap: '4px' }}>
          <input
            type="radio"
            checked={partyType === 'COMPANY'}
            onChange={() => setPartyType('COMPANY')}
          />
          شرکت
        </label>
        <label style={{ ...styles.label, display: 'flex', alignItems: 'center', gap: '4px' }}>
          <input
            type="radio"
            checked={partyType === 'PERSON'}
            onChange={() => setPartyType('PERSON')}
          />
          شخص
        </label>
      </div>

      <form
        style={{
          display: 'flex',
          gap: 'var(--t-spacing-2)',
          alignItems: 'flex-end',
          flexWrap: 'wrap',
        }}
        onSubmit={(event) => {
          event.preventDefault();
          void search({ term: draft.trim(), atCursor: null, type: partyType });
        }}
      >
        <div style={{ flex: '1 1 200px', minWidth: 0 }}>
          <SearchField
            label="جست‌وجو در مشتریان CRM"
            value={draft}
            placeholder="نام شرکت، نام شخص یا ایمیل"
            onChange={setDraft}
          />
        </div>
        <SecondaryButton
          label="جست‌وجو"
          onClick={() =>
            void search({ term: draft.trim(), atCursor: null, type: partyType })
          }
          disabled={loading}
        />
      </form>

      {error !== null ? (
        <InlineAlert tone="danger" title="جست‌وجو انجام نشد">
          {error}
        </InlineAlert>
      ) : null}

      {loading && page === null ? (
        <StateBlock state="loading" title="در حال جست‌وجو…" description="" />
      ) : null}

      {page !== null ? (
        page.rows.length === 0 ? (
          <EmptyState title="مشتری‌ای پیدا نشد" description="" />
        ) : (
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            {page.rows.map((candidate) => (
              <li
                key={candidate.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 'var(--t-spacing-2)',
                  alignItems: 'center',
                  borderBottom: '1px solid var(--t-border-color-light)',
                  paddingBottom: '4px',
                }}
              >
                <span style={{ fontSize: 'var(--t-font-size-sm)' }}>
                  {candidate.label}
                </span>
                <PrimaryButton
                  label="انتخاب"
                  onClick={() => onPick(candidate, partyType)}
                />
              </li>
            ))}
          </ul>
        )
      ) : null}

      {page !== null && page.hasNextPage ? (
        <SecondaryButton
          label="نمایش موارد بیشتر"
          disabled={loading}
          onClick={() =>
            void search({
              term: draft.trim(),
              atCursor: page.endCursor,
              type: partyType,
            })
          }
        />
      ) : null}
    </div>
  );
};

const CustomerFinancePanel = ({ connectionId, canManage, onBack }: {
  connectionId: string; canManage: boolean; onBack: () => void;
}) => {
  const [selection, setSelection] = useState<{ id: string; label: string; type: 'PERSON' | 'COMPANY' } | null>(null);
  return <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-3)' }}>
    <SubViewBar label="گزارش مالی مشتری" backLabel="بازگشت به فهرست مشتریان" onBack={onBack} />
    {!canManage ? <InlineAlert tone="danger" title="دسترسی محدود">مجوز تنظیمات حسابداری لازم است.</InlineAlert> :
      !selection ? <CustomerPicker connectionId={connectionId} onPick={(candidate, type) => setSelection({ id: candidate.id, label: candidate.label, type })} /> :
      <>
        <div style={styles.row}><span>{selection.label}</span><SecondaryButton label="تغییر مشتری" onClick={() => setSelection(null)} /></div>
        <CustomerFinanceReport key={selection.type + ':' + selection.id} connectionId={connectionId} selection={selection} canManage={canManage} />
      </>}
  </div>;
};

const CustomerCommercialPanel = ({ connectionId, canManage, onBack }: {
  connectionId: string; canManage: boolean; onBack: () => void;
}) => {
  const [selection, setSelection] = useState<{ id: string; label: string; type: 'PERSON' | 'COMPANY' } | null>(null);
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-3)' }}>
    <SubViewBar label="تنظیمات تجاری مشتری" backLabel="بازگشت به فهرست مشتریان" onBack={onBack} />
    {!selection ? <CustomerPicker connectionId={connectionId} onPick={(candidate, type) => setSelection({ id: candidate.id, label: candidate.label, type })} /> :
      <><div style={styles.row}><span>{selection.label}</span><Badge tone="info">{PARTY_TYPE_LABELS[selection.type]}</Badge><SecondaryButton label="تغییر مشتری" onClick={() => setSelection(null)} /></div>
        <CustomerPriceGroupMapping key={selection.type + ':' + selection.id} connectionId={connectionId} selection={selection} canManage={canManage} />
      </>}
  </div>;
};

const CustomerPriceGroupMapping = ({ connectionId, selection, canManage }: {
  connectionId: string; selection: { id: string; type: 'PERSON' | 'COMPANY' }; canManage: boolean;
}) => {
  const [groupId, setGroupId] = useState<string | null>(null);
  const [lists, setLists] = useState<{ id: string; name: string }[]>([]);
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      callAppRoute(ACCOUNTING_CONNECTION_ROUTE, { action: 'customer-price-list', connectionId, partyType: selection.type, internalPartyId: selection.id }),
      loadIrrPriceListOptions(),
    ]).then(([response, rows]) => {
      if (cancelled) return;
      if (!response.ok || response.data.success !== true) { setMessage('نگاشت گروه قیمتی قابل خواندن نیست.'); return; }
      setGroupId(readString(response.data.groupId) || null);
      setSelected(readString(response.data.priceListId));
      setLists(rows);
    }).catch(() => { if (!cancelled) setMessage('نگاشت گروه قیمتی قابل خواندن نیست.'); });
    return () => { cancelled = true; };
  }, [connectionId, selection.type, selection.id]);
  const save = async () => {
    if (!groupId || !selected || busy || !canManage) return;
    if (!await confirmAccountingAction('این نگاشت برای تمام مشتریان دارای همین گروه در این اتصال اعمال می‌شود. ادامه؟')) return;
    setBusy(true); setMessage(null);
    try {
      const response = await callAppRoute(ACCOUNTING_CONNECTION_ROUTE, { action: 'map-customer-price-group',
        connectionId, partyType: selection.type, internalPartyId: selection.id, expectedGroupId: groupId, priceListId: selected });
      setMessage(response.ok && response.data.success === true ? 'نگاشت گروه قیمتی ثبت شد.' : 'نگاشت ثبت نشد؛ هویت گروه یا فهرست را بررسی کنید.');
    } catch { setMessage('ارتباط با سرور برقرار نشد.'); }
    finally { setBusy(false); }
  };
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    {groupId !== null ? <>
      <span>گروه قیمتی حسابداری: {groupId}</span>
      <label style={styles.label}>فهرست قیمت CRM
        <select style={styles.input} value={selected} disabled={busy || !canManage} onChange={event => { setSelected(event.target.value); setMessage(null); }}>
          <option value="">انتخاب فهرست قیمت</option>
          {lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}
        </select>
      </label>
      <SecondaryButton label="ثبت نگاشت گروه قیمتی" onClick={() => void save()} disabled={busy || !selected || !canManage} />
    </> : <span style={styles.meta}>گروه قیمتی تأییدشده برای این مشتری موجود نیست.</span>}
    {message && <span role="status">{message}</span>}
  </div>;
};
