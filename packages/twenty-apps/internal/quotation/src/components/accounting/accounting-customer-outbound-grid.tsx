import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { NativeSettingsTable, NativeSettingsHead, NativeSettingsBody, NativeSettingsRow, NativeSettingsHeader, NativeSettingsCell } from 'src/components/shared/native-settings-table';
import { SettingsDialog } from 'src/components/shared/settings-dialog';
import { ACCOUNTING_IMPORT_ROUTE, ACCOUNTING_OUTBOUND_ROUTE, callAppRoute } from 'src/components/quotation-api';
import { Badge, EmptyState, InlineAlert, Pager, PrimaryButton, SearchField, SecondaryButton, StateBlock } from 'src/components/accounting/accounting-business-ui';
import { confirmAccountingAction } from 'src/components/accounting/confirm-accounting-action';
import { parsePartyCandidatePage, type PartyCandidatePage, type PartyCandidateRow } from 'src/components/accounting/accounting-mapping-types';
import { asRecord, readString, sharedStyles as styles } from 'src/components/accounting/accounting-shared';
import { PARTY_TYPE_LABELS, linkPartyToAccounting, PartyOutboundPreviewView, readPartyOutboundPreview, type PartyOutboundPreviewModel } from 'src/components/accounting/accounting-party-ui';
import { toPersianAccountingMessage } from 'src/domain/accounting/errors';

type PartyKind = 'PERSON' | 'COMPANY';
type Customer = PartyCandidateRow & { type: PartyKind };
type Reviewed = { customer: Customer; preview: PartyOutboundPreviewModel | null; message: string | null };
type Receipt = { state: 'DONE' | 'REFUSED' | 'UNKNOWN' | 'NOT_PROCESSED'; message: string; externalCode?: string };

const PAGE_SIZE = 25;
const MAX_REVIEW_ROWS = 250;
const keyFor = (customer: Customer) => customer.type + ':' + customer.id;
const oneLine: CSSProperties = { display: 'block', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
const SAFE_EXECUTE_REFUSALS = new Set([
  'FORBIDDEN', 'CONNECTION_INACTIVE', 'INVALID_INPUT', 'OUTBOUND_DISABLED', 'ASAN_LIVE_WRITE_NOT_APPROVED',
  'ASAN_CUSTOMER_ALREADY_EXISTS', 'ASAN_CUSTOMER_LOOKUP_REQUIRED', 'ASAN_CUSTOMER_NAME_MISSING',
  'ACCOUNTING_PARTY_NAME_MISSING', 'ACCOUNTING_PARTY_NATIONAL_ID_INVALID', 'ACCOUNTING_PARTY_IDENTITY_MISSING',
  'ACCOUNTING_PARTY_PREVIEW_STALE', 'ACCOUNTING_PARTY_CRM_STALE', 'ACCOUNTING_PARTY_REMOTE_STALE',
  'ACCOUNTING_PARTY_IDENTITY_CONFLICT', 'ACCOUNTING_PARTY_REMOTE_ID_INVALID',
  'NATIONAL_CODE_CONFLICT', 'LEGAL_ID_CONFLICT', 'AMBIGUOUS_MOBILE', 'DUPLICATE_REMOTE_CODE',
]);
const responseMessage = (data: Record<string, unknown>, fallback: string) =>
  toPersianAccountingMessage(data.code, readString(data.message) || fallback);

const readPage = async (connectionId: string, type: PartyKind, search: string, cursor: string | null, pageSize = PAGE_SIZE): Promise<PartyCandidatePage> => {
  const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, {
    action: 'search-party-candidates', connectionId, partyType: type, search, cursor, pageSize,
  });
  if (!response.ok || response.data.success !== true) {
    throw new Error(responseMessage(response.data, 'خواندن مشتریان CRM انجام نشد.'));
  }
  const raw = asRecord(response.data.candidates);
  if (!raw || !Array.isArray(raw.rows) || typeof raw.hasNextPage !== 'boolean') {
    throw new Error('پاسخ فهرست مشتریان معتبر نیست.');
  }
  const page = parsePartyCandidatePage(raw);
  if (page.rows.length !== raw.rows.length || (page.hasNextPage && (!page.endCursor || page.endCursor === cursor))) {
    throw new Error('فهرست مشتریان کامل خوانده نشد.');
  }
  return page;
};

// Read-only preview, followed by the existing fingerprint-bound, single-customer
// authority. A bulk confirmation deliberately does not invent a new vendor write API.
export const previewOutboundCustomer = async (connectionId: string, customer: Customer): Promise<Reviewed> => {
  try {
    const reply = await callAppRoute(ACCOUNTING_OUTBOUND_ROUTE, {
      action: 'preview-party-push', connectionId, partyType: customer.type, internalPartyId: customer.id,
    });
    if (!reply.ok || reply.data.success !== true) return { customer, preview: null, message: responseMessage(reply.data, 'پیش‌نمایش مشتری انجام نشد.') };
    const preview = readPartyOutboundPreview(reply.data.preview);
    const raw = asRecord(reply.data.preview);
    if (!preview || preview.connectionId !== connectionId || preview.partyType !== customer.type || readString(raw?.internalPartyId) !== customer.id) {
      return { customer, preview: null, message: 'پیش‌نمایش با مشتری و اتصال انتخاب‌شده هم‌خوان نیست.' };
    }
    return { customer, preview, message: preview.canExecute ? null : toPersianAccountingMessage(preview.blockedCode, 'ارسال این مشتری مجاز نیست؛ وضعیت آن را بررسی کنید.') };
  } catch {
    return { customer, preview: null, message: 'ارتباط با سرور برای پیش‌نمایش برقرار نشد.' };
  }
};

export const executeReviewedCustomer = async (connectionId: string, reviewed: Reviewed): Promise<Receipt> => {
  if (reviewed.preview?.canExecute !== true) return { state: 'NOT_PROCESSED', message: 'این مشتری برای ارسال تأیید نشده است.' };
  try {
    const reply = await callAppRoute(ACCOUNTING_OUTBOUND_ROUTE, {
      action: 'execute-party-push', connectionId, partyType: reviewed.customer.type,
      internalPartyId: reviewed.customer.id, expectedFingerprint: reviewed.preview.fingerprint,
    });
    if (!reply.ok || reply.data.success !== true) {
      const code = readString(reply.data.code);
      return SAFE_EXECUTE_REFUSALS.has(code)
        ? { state: 'REFUSED', message: responseMessage(reply.data, 'ارسال مشتری رد شد.') }
        : { state: 'UNKNOWN', message: responseMessage(reply.data, 'نتیجه ثبت در حسابداری تأیید نشد؛ ارسال مجدد نکنید.') };
    }
    const outcome = asRecord(reply.data.outcome);
    const externalCode = readString(outcome?.externalCode) || readString(outcome?.externalPartyId);
    return readString(outcome?.operationId) && readString(outcome?.externalPartyId)
      ? { state: 'DONE', message: 'کد حسابداری: ' + externalCode, externalCode }
      : { state: 'UNKNOWN', message: 'نتیجه ثبت در حسابداری تأیید نشد؛ ارسال مجدد نکنید.' };
  } catch {
    return { state: 'UNKNOWN', message: 'پاسخ ارسال دریافت نشد؛ پیش از تکرار وضعیت عملیات را بررسی کنید.' };
  }
};

export type CustomerTransferDirection = 'INCOMING' | 'OUTGOING';

const TRANSFER_TABS: { id: CustomerTransferDirection; label: string; arrow: string }[] = [
  { id: 'INCOMING', label: 'دریافت از حسابداری', arrow: '↓' },
  { id: 'OUTGOING', label: 'ارسال به حسابداری', arrow: '↑' },
];

const tabStyle = (active: boolean): CSSProperties => ({
  ...styles.button,
  border: 'none',
  borderBottom: active ? '2px solid var(--t-color-blue)' : '2px solid transparent',
  borderRadius: 0,
  background: 'transparent',
  color: active ? 'var(--t-font-color-primary)' : 'var(--t-font-color-secondary)',
  fontWeight: active ? 600 : 500,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
});

// Shared by both directions so the tabs and the action buttons never move
// when the operator switches between incoming and outgoing transfers.
export const CustomerTransferToolbar = ({ direction, onDirectionChange, tabsDisabled, selectedCount, primaryLabel, primaryDisabled, onPrimary, onClearSelection, clearDisabled, onFinance, financeDisabled }: {
  direction: CustomerTransferDirection; onDirectionChange: (direction: CustomerTransferDirection) => void; tabsDisabled: boolean;
  selectedCount: number; primaryLabel: string; primaryDisabled: boolean; onPrimary: () => void;
  onClearSelection: () => void; clearDisabled: boolean; onFinance: () => void; financeDisabled: boolean;
}) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8, borderBottom: '1px solid var(--t-border-color-medium)' }}>
    <div role="tablist" aria-label="جهت انتقال مشتری" style={{ display: 'flex', gap: 4 }}>
      {TRANSFER_TABS.map(tab => (
        <button key={tab.id} type="button" role="tab" aria-selected={direction === tab.id}
          disabled={tabsDisabled && direction !== tab.id} style={tabStyle(direction === tab.id)}
          onClick={() => { if (direction !== tab.id) onDirectionChange(tab.id); }}>
          <span aria-hidden="true">{tab.arrow}</span>{tab.label}
        </button>
      ))}
    </div>
    <div role="group" aria-label="عملیات" style={{ ...styles.row, paddingBottom: 6 }}>
      <SecondaryButton label="گزارش مالی مشتری" onClick={onFinance} disabled={financeDisabled} />
      <SecondaryButton label={selectedCount > 0 ? 'لغو انتخاب (' + selectedCount.toLocaleString('fa-IR') + ')' : 'لغو انتخاب'} onClick={onClearSelection} disabled={clearDisabled || selectedCount === 0} />
      <span style={{ display: 'inline-flex', minWidth: 190 }}><PrimaryButton label={primaryLabel} onClick={onPrimary} disabled={primaryDisabled} /></span>
    </div>
  </div>
);

// Both transfer directions share the same native table and column layout.
export const CustomerTransferTable = ({ label, checked, disabled, onSelectPage, children }: {
  label: string; checked: boolean; disabled: boolean; onSelectPage: () => void; children: ReactNode;
}) => (
  <NativeSettingsTable columns="36px minmax(100px,1fr) minmax(130px,1.3fr) minmax(60px,.6fr) minmax(110px,1fr) minmax(100px,1fr) minmax(210px,1.6fr) 148px"
    aria-label={label} style={{ ...styles.table, minWidth: '840px' }}>
    <NativeSettingsHead><NativeSettingsRow>
      <NativeSettingsHeader style={styles.cell}><input type="checkbox" aria-label="انتخاب مشتریان این صفحه" checked={checked} disabled={disabled} onChange={onSelectPage} /></NativeSettingsHeader>
      {['کد حسابداری', 'نام مشتری', 'نوع', 'اطلاعات مشتری', 'مشتری CRM', 'وضعیت', 'عملیات'].map(label => <NativeSettingsHeader key={label} style={styles.cell}>{label}</NativeSettingsHeader>)}
    </NativeSettingsRow></NativeSettingsHead>
    <NativeSettingsBody>{children}</NativeSettingsBody>
  </NativeSettingsTable>
);

export const CustomerOutboundGrid = ({ connectionId, canManage, onBack, onFinance }: {
  connectionId: string; canManage: boolean; onBack: () => void; onFinance: () => void;
}) => {
  const [type, setType] = useState<PartyKind>('COMPANY');
  const [draft, setDraft] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [page, setPage] = useState<PartyCandidatePage | null>(null);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [selected, setSelected] = useState<Map<string, Customer>>(new Map());
  const [receipts, setReceipts] = useState<Map<string, Receipt>>(new Map());
  const [lastBatch, setLastBatch] = useState<Customer[]>([]);
  const [showResults, setShowResults] = useState(false);
  const [reviewedByKey, setReviewedByKey] = useState<Map<string, Reviewed>>(new Map());
  const [reviews, setReviews] = useState<Reviewed[] | null>(null);
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<Reviewed | null>(null);
  const [manual, setManual] = useState<Reviewed | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const operation = useRef(false);
  const generation = useRef(0);

  const load = useCallback(async (kind: PartyKind, term: string, stack: (string | null)[], requestedPage = stack.length) => {
    const requestId = ++generation.current;
    setLoading(true); setError(null); setPage(null);
    try {
      let next = await readPage(connectionId, kind, term, stack.at(-1) ?? null, pageSize);
      const nextStack = [...stack];
      while (nextStack.length < requestedPage && next.hasNextPage && next.endCursor) {
        if (requestId !== generation.current) return;
        if (nextStack.includes(next.endCursor)) throw new Error('صفحه‌بندی فهرست معتبر نیست.');
        nextStack.push(next.endCursor);
        next = await readPage(connectionId, kind, term, next.endCursor, pageSize);
      }
      if (requestId === generation.current) { setPage(next); setCursors(nextStack); }
    } catch (cause) {
      if (requestId === generation.current) setError(cause instanceof Error ? cause.message : 'ارتباط با سرور برقرار نشد.');
    } finally { if (requestId === generation.current) setLoading(false); }
  }, [connectionId, pageSize]);
  useEffect(() => { void load(type, submitted, [null]); return () => { generation.current += 1; }; }, [type, submitted, load]);

  const pageRows: Customer[] = (page?.rows ?? []).map(row => ({ ...row, type }));
  const selectable = pageRows.filter(row => !['DONE', 'UNKNOWN'].includes(receipts.get(keyFor(row))?.state ?? ''));
  const allChecked = selectable.length > 0 && selectable.every(row => selected.has(keyFor(row)));
  const locked = !canManage || busy || loading || reviews !== null || manual !== null;
  const selectPage = () => setSelected(previous => {
    const next = new Map(previous);
    for (const row of selectable) {
      if (allChecked) next.delete(keyFor(row));
      else next.set(keyFor(row), row);
    }
    return next;
  });
  const selectRow = (row: Customer) => setSelected(previous => {
    const next = new Map(previous);
    if (next.has(keyFor(row))) next.delete(keyFor(row)); else next.set(keyFor(row), row);
    return next;
  });
  const submitSearch = () => {
    if (draft.trim() === submitted) void load(type, submitted, [null]); else setSubmitted(draft.trim());
  };
  const prepare = async (allResults: boolean) => {
    if (operation.current || locked) return;
    operation.current = true; setBusy(true); setError(null);
    try {
      let candidates = [...selected.values()];
      if (allResults) {
        // People and companies are not automatically customers. The operator must
        // explicitly choose a type and acknowledge the exact CRM search scope.
        const scope = PARTY_TYPE_LABELS[type] + (submitted ? ' — جست‌وجو: ' + submitted : ' — همه نتایج این نوع');
        if (!await confirmAccountingAction('پیش‌نمایش تمام رکوردهای ' + scope + '؟ فقط مواردی را که واقعاً مشتری هستند پس از بررسی ارسال کنید. هنوز هیچ داده‌ای ارسال نمی‌شود.')) return;
        const collected = new Map<string, Customer>();
        const seenCursors = new Set<string>();
        let cursor: string | null = null;
        for (let index = 0; index < MAX_REVIEW_ROWS; index++) {
          const next = await readPage(connectionId, type, submitted, cursor);
          for (const row of next.rows) {
            const customer = { ...row, type };
            const key = keyFor(customer);
            if (!['DONE', 'UNKNOWN'].includes(receipts.get(key)?.state ?? '')) collected.set(key, customer);
          }
          if (collected.size > MAX_REVIEW_ROWS || (next.hasNextPage && index === MAX_REVIEW_ROWS - 1)) throw new Error('نتیجه بیش از ظرفیت یک بررسی است؛ جست‌وجو را محدود کنید یا مشتریان را انتخاب کنید.');
          if (!next.hasNextPage) break;
          if (!next.endCursor || seenCursors.has(next.endCursor)) throw new Error('صفحه‌بندی کامل نیست؛ هیچ مشتری ارسال نشد.');
          seenCursors.add(next.endCursor); cursor = next.endCursor;
        }
        candidates = [...collected.values()];
        // Even a valid identity is not evidence of a business customer. For the
        // all-results path require an explicit per-row inclusion in the review.
      }
      if (!candidates.length) { setError('مشتری قابل بررسی انتخاب نشده است.'); return; }
      if (candidates.length > MAX_REVIEW_ROWS) { setError('حداکثر ۲۵۰ مشتری در هر پیش‌نمایش؛ انتخاب را محدود کنید.'); return; }
      const rows: Reviewed[] = [];
      for (const customer of candidates) {
        setProgress('بررسی ' + (rows.length + 1).toLocaleString('fa-IR') + ' از ' + candidates.length.toLocaleString('fa-IR'));
        rows.push(await previewOutboundCustomer(connectionId, customer));
      }
      setReviewedByKey(previous => new Map([...previous, ...rows.map(row => [keyFor(row.customer), row] as const)]));
      setReviews(rows);
      setApproved(new Set(allResults ? [] : rows.filter(row => row.preview?.canExecute).map(row => keyFor(row.customer))));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'پیش‌نمایش کامل نشد؛ هیچ مشتری ارسال نشد.');
    } finally { operation.current = false; setBusy(false); setProgress(''); }
  };

  const reviewSingle = async (customer: Customer) => {
    if (operation.current || locked || receipts.get(keyFor(customer))?.state === 'UNKNOWN') return;
    operation.current = true; setBusy(true); setError(null); setProgress('بررسی ' + customer.label);
    try {
      const result = await previewOutboundCustomer(connectionId, customer);
      setReviewedByKey(previous => new Map(previous).set(keyFor(customer), result));
      if (result.preview?.canExecute || (result.preview?.candidates.length ?? 0) > 0) {
        setManual(result);
      } else {
        setError(customer.label + ': ' + (result.message ?? 'ارسال این مشتری امکان‌پذیر نیست.'));
      }
    } finally { operation.current = false; setBusy(false); setProgress(''); }
  };

  const executeSingle = async (row: Reviewed) => {
    if (operation.current || !canManage || !row.preview?.canExecute) return;
    operation.current = true; setBusy(true); setError(null);
    try {
      const receipt = await executeReviewedCustomer(connectionId, row);
      const key = keyFor(row.customer);
      setReceipts(previous => new Map(previous).set(key, receipt));
      setLastBatch([row.customer]); setManual(null); setShowResults(true);
      setSelected(previous => { const next = new Map(previous); next.delete(key); return next; });
    } finally { operation.current = false; setBusy(false); }
  };

  const eligibleReviews = (reviews ?? []).filter(row => row.preview?.canExecute === true);
  const ready = eligibleReviews.filter(row => approved.has(keyFor(row.customer)));
  const blockedCount = (reviews?.length ?? 0) - eligibleReviews.length;
  const allEligibleApproved = eligibleReviews.length > 0 && ready.length === eligibleReviews.length;
  const closeReviews = () => { setReviews(null); setDetail(null); setApproved(new Set()); };

  const execute = async () => {
    if (operation.current || !canManage || ready.length === 0) return;
    operation.current = true; setBusy(true); setError(null);
    try {
      if (!await confirmAccountingAction('ارسال ' + ready.length.toLocaleString('fa-IR') + ' مشتری بررسی و تأییدشده به حسابداری انجام شود؟')) return;
      const nextReceipts = new Map(receipts);
      setLastBatch(ready.map(row => row.customer));
      let uncertain = false;
      for (const row of ready) {
        const key = keyFor(row.customer);
        if (uncertain) { nextReceipts.set(key, { state: 'NOT_PROCESSED', message: 'به علت نامشخص بودن نتیجه قبلی، ارسال نشد.' }); continue; }
        setProgress('ارسال ' + row.customer.label);
        const result = await executeReviewedCustomer(connectionId, row);
        nextReceipts.set(key, result);
        uncertain = result.state === 'UNKNOWN';
        setReceipts(new Map(nextReceipts));
      }
      setReceipts(nextReceipts); setReviews(null); setDetail(null); setShowResults(true);
      setSelected(previous => new Map([...previous].filter(([key]) => !nextReceipts.has(key))));
      if (uncertain) setError('ارسال گروهی متوقف شد؛ ابتدا وضعیت نتیجه نامشخص را تعیین کنید.');
    } catch {
      setError('ارسال متوقف شد؛ پیش از تکرار وضعیت عملیات را بررسی کنید.');
    } finally { operation.current = false; setBusy(false); setProgress(''); }
  };

  const formatStatus = (customer: Customer) => {
    const receipt = receipts.get(keyFor(customer));
    if (!receipt) {
      const review = reviewedByKey.get(keyFor(customer));
      return !review ? 'آماده بررسی برای ارسال' : review.preview?.canExecute ? (review.preview.mode === 'CREATE' ? 'آماده ارسال' : 'آماده به‌روزرسانی') : 'نیازمند بررسی';
    }
    return receipt.state === 'DONE' ? 'ارسال تأیید شد' : receipt.state === 'REFUSED' ? 'رد شد' : receipt.state === 'UNKNOWN' ? 'نتیجه نامشخص' : 'ارسال نشد';
  };

  return <div className="acct-list-section" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-3)' }}>
    <CustomerTransferToolbar direction="OUTGOING" onDirectionChange={onBack} tabsDisabled={busy || reviews !== null || manual !== null}
      selectedCount={selected.size}
      primaryLabel={busy ? 'در حال بررسی…' : selected.size ? 'ارسال انتخاب‌شده‌ها (' + selected.size.toLocaleString('fa-IR') + ')' : 'ارسال همه به حسابداری'}
      primaryDisabled={locked || !page} onPrimary={() => void prepare(selected.size === 0)}
      onClearSelection={() => setSelected(new Map())} clearDisabled={locked}
      onFinance={onFinance} financeDisabled={locked} />
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--t-spacing-2)', alignItems: 'flex-end' }}>
      <form style={{ display: 'flex', flex: '1 1 240px', gap: 'var(--t-spacing-2)', alignItems: 'flex-end' }} onSubmit={event => { event.preventDefault(); if (!locked) submitSearch(); }}>
        <div style={{ flex: '1 1 180px', minWidth: 0 }}><SearchField label="جست‌وجو" placeholder="نام شرکت، نام شخص یا ایمیل" value={draft} onChange={setDraft} /></div>
        <SecondaryButton label="جست‌وجو" onClick={submitSearch} disabled={locked} />
      </form>
      {(['PERSON', 'COMPANY'] as const).map(kind => <button key={kind} aria-pressed={type === kind} type="button" style={{ ...styles.button, ...(type === kind ? styles.buttonPrimary : {}) }} disabled={locked} onClick={() => setType(kind)}>{kind === 'PERSON' ? 'اشخاص' : 'شرکت‌ها'}</button>)}
      <SecondaryButton label="بارگذاری مجدد" onClick={() => void load(type, submitted, [null])} disabled={locked} />
    </div>
    <span style={styles.meta}>مشتریان CRM را برای ثبت یا به‌روزرسانی در حسابداری انتخاب کنید؛ هیچ مشتری بدون تأیید ارسال نمی‌شود.</span>
    {progress ? <span role="status" style={styles.meta}>{progress}</span> : null}
    {error ? <InlineAlert tone="danger" title="ارسال مشتریان">{error}</InlineAlert> : null}
    {receipts.size > 0 ? <div role="status" style={styles.row}><span style={styles.meta}>ارسال‌شده: {[...receipts.values()].filter(row => row.state === 'DONE').length.toLocaleString('fa-IR')} — ارسال‌نشده: {[...receipts.values()].filter(row => row.state !== 'DONE').length.toLocaleString('fa-IR')}</span>{lastBatch.length > 0 ? <SecondaryButton label="نتیجه آخرین ارسال" onClick={() => setShowResults(true)} disabled={busy || reviews !== null || manual !== null} /> : null}</div> : null}
    {loading && page === null ? <StateBlock state="loading" title="در حال خواندن مشتریان…" description="" /> : null}
    {page ? <>
      <div className="acct-table-scroll acct-catalog-grid">
        <CustomerTransferTable label="مشتریان CRM" checked={allChecked} disabled={locked || !selectable.length} onSelectPage={selectPage}>
          {pageRows.map(customer => {
            const key = keyFor(customer);
            const receipt = receipts.get(key);
            const reviewed = reviewedByKey.get(key);
            const code = reviewed?.preview?.externalCode ?? reviewed?.preview?.externalPartyId ?? '—';
            const blocked = receipt?.state === 'DONE' || receipt?.state === 'UNKNOWN';
            return <NativeSettingsRow key={key}>
              <NativeSettingsCell style={styles.cell}><input type="checkbox" aria-label={'انتخاب ' + customer.label} checked={selected.has(key)} disabled={locked || blocked} onChange={() => selectRow(customer)} /></NativeSettingsCell>
              <NativeSettingsCell style={{ ...styles.cell, direction: 'ltr', textAlign: 'right' }}><span style={oneLine} title={receipt?.externalCode ?? code}>{receipt?.externalCode ?? code}</span></NativeSettingsCell>
              <NativeSettingsCell style={styles.cell}><span title={customer.label} style={oneLine}>{customer.label}</span></NativeSettingsCell>
              <NativeSettingsCell style={styles.cell}>{PARTY_TYPE_LABELS[customer.type]}</NativeSettingsCell>
              <NativeSettingsCell style={styles.cell}><span title={customer.detail ?? ''} style={oneLine}>{customer.detail ?? '—'}</span></NativeSettingsCell>
              <NativeSettingsCell style={styles.cell}>ثبت‌شده</NativeSettingsCell>
              <NativeSettingsCell style={styles.cell}><span title={receipt?.message ?? reviewed?.message ?? 'برای بررسی و تأیید، «ارسال» را بزنید'} style={oneLine}><Badge tone={receipt?.state === 'DONE' ? 'success' : receipt || reviewed?.message ? 'warning' : 'info'}>{formatStatus(customer)}</Badge>{reviewed?.message && !receipt ? <span style={styles.meta}> {reviewed.message}</span> : null}</span></NativeSettingsCell>
              <NativeSettingsCell style={styles.cell}><SecondaryButton size="compact" label={receipt?.state === 'UNKNOWN' ? 'نتیجه نامشخص' : 'ارسال'} onClick={() => void reviewSingle(customer)} disabled={locked || blocked} /></NativeSettingsCell>
            </NativeSettingsRow>;
          })}
        </CustomerTransferTable>
      </div>
      {!pageRows.length ? <EmptyState title="مشتری‌ای پیدا نشد" description="" /> : null}
      <Pager pageNumber={cursors.length} totalKnown={page.totalKnown} hasNextPage={page.hasNextPage} hasPreviousPage={cursors.length > 1} busy={locked} rowCount={pageRows.length}
        pageSize={pageSize} onPageSizeChange={setPageSize} onPageChange={target => {
          if (target !== cursors.length) void load(type, submitted, cursors.slice(0, Math.min(target, cursors.length)), target);
        }}
        onNext={() => { if (page.endCursor) void load(type, submitted, [...cursors, page.endCursor]); }} onPrevious={() => void load(type, submitted, cursors.slice(0, -1))} />
    </> : null}
    {reviews !== null ? <SettingsDialog title="ارسال مشتریان به حسابداری" size="xl" busy={busy} onClose={closeReviews}
      footer={eligibleReviews.length === 0
        ? <SecondaryButton label="بستن" disabled={busy} onClick={closeReviews} />
        : <><PrimaryButton label={'تأیید و ارسال (' + ready.length.toLocaleString('fa-IR') + ')'} disabled={busy || !canManage || !ready.length} onClick={() => void execute()} /><SecondaryButton label="انصراف" disabled={busy} onClick={closeReviews} /></>}>
      <div style={{ ...styles.row, justifyContent: 'space-between' }} role="status">
        <span style={styles.meta}>{reviews.length.toLocaleString('fa-IR')} مشتری بررسی شد</span>
        <Badge tone="success">{eligibleReviews.length.toLocaleString('fa-IR')} آماده ارسال</Badge>
        {blockedCount > 0 ? <Badge tone="danger">{blockedCount.toLocaleString('fa-IR')} دارای خطا</Badge> : null}
      </div>
      {eligibleReviews.length === 0 ? (
        <InlineAlert tone="warning" title="هیچ مشتری آماده ارسال نیست">علت خطای هر مشتری در جدول مشخص است. پس از اصلاح اطلاعات یا ارتباط مشتری، دوباره ارسال را بررسی کنید.</InlineAlert>
      ) : (
        <div style={{ ...styles.row, justifyContent: 'space-between' }}>
          <span style={styles.meta}>{ready.length.toLocaleString('fa-IR')} مشتری برای ارسال تأیید شده است.{blockedCount > 0 ? ' موارد دارای خطا ارسال نمی‌شوند.' : ''}</span>
          <SecondaryButton label={allEligibleApproved ? 'لغو تأیید همه' : 'تأیید همه موارد قابل ارسال'}
            disabled={busy || !canManage} onClick={() => setApproved(allEligibleApproved ? new Set() : new Set(eligibleReviews.map(row => keyFor(row.customer))))} />
        </div>
      )}
      <NativeSettingsTable columns={eligibleReviews.length === 0
        ? 'minmax(155px,1.2fr) minmax(240px,2fr) 82px'
        : '32px minmax(130px,1fr) 98px minmax(190px,1.6fr) 82px'} aria-label="بررسی امکان ارسال" style={styles.table}>
        <NativeSettingsHead><NativeSettingsRow>
          {eligibleReviews.length > 0 ? <NativeSettingsHeader style={styles.cell}>تأیید</NativeSettingsHeader> : null}
          <NativeSettingsHeader style={styles.cell}>مشتری</NativeSettingsHeader>
          {eligibleReviews.length > 0 ? <NativeSettingsHeader style={styles.cell}>وضعیت</NativeSettingsHeader> : null}
          <NativeSettingsHeader style={styles.cell}>علت خطا</NativeSettingsHeader>
          <NativeSettingsHeader style={styles.cell}>عملیات</NativeSettingsHeader>
        </NativeSettingsRow></NativeSettingsHead>
        <NativeSettingsBody>{reviews.map(row => {
          const key = keyFor(row.customer);
          const eligible = row.preview?.canExecute === true;
          const reason = eligible ? '—' : row.message ?? 'ارسال این مشتری امکان‌پذیر نیست.';
          return <NativeSettingsRow key={key}>
            {eligibleReviews.length > 0 ? <NativeSettingsCell style={styles.cell}>{eligible
              ? <input type="checkbox" aria-label={'تأیید ' + row.customer.label} checked={approved.has(key)} disabled={busy || !canManage} onChange={() => setApproved(previous => { const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next; })} />
              : '—'}</NativeSettingsCell> : null}
            <NativeSettingsCell style={styles.cell}><span title={row.customer.label} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{row.customer.label}</span></NativeSettingsCell>
            {eligibleReviews.length > 0 ? <NativeSettingsCell style={styles.cell}><Badge tone={eligible ? 'success' : 'danger'}>{eligible ? 'آماده ارسال' : 'دارای خطا'}</Badge></NativeSettingsCell> : null}
            <NativeSettingsCell style={styles.cell}><span style={{ ...(eligible ? styles.meta : styles.error), minWidth: 0, whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.55 }}>{reason}</span></NativeSettingsCell>
            <NativeSettingsCell style={styles.cell}>{row.preview ? <SecondaryButton size="compact" label="جزئیات" disabled={busy} onClick={() => setDetail(row)} /> : '—'}</NativeSettingsCell>
          </NativeSettingsRow>;
        })}</NativeSettingsBody>
      </NativeSettingsTable>
      {detail?.preview ? <div style={{ borderTop: '1px solid var(--t-border-color-medium)', paddingTop: 8 }}>
        <PartyOutboundPreviewView preview={detail.preview} busy={busy} canManage={false} onConfirm={() => {}} onLinkCandidate={() => {}} />
      </div> : null}
    </SettingsDialog> : null}
    {showResults ? <SettingsDialog title="نتیجه ارسال مشتریان" size="xl" onClose={() => setShowResults(false)}>
      <NativeSettingsTable columns="minmax(135px,1fr) minmax(90px,.6fr) minmax(200px,1.7fr)" aria-label="نتیجه آخرین ارسال" style={styles.table}>
        <NativeSettingsHead><NativeSettingsRow><NativeSettingsHeader style={styles.cell}>مشتری</NativeSettingsHeader><NativeSettingsHeader style={styles.cell}>وضعیت</NativeSettingsHeader><NativeSettingsHeader style={styles.cell}>نتیجه</NativeSettingsHeader></NativeSettingsRow></NativeSettingsHead>
        <NativeSettingsBody>{lastBatch.map(customer => <NativeSettingsRow key={keyFor(customer)}><NativeSettingsCell style={styles.cell}>{customer.label}</NativeSettingsCell><NativeSettingsCell style={styles.cell}>{formatStatus(customer)}</NativeSettingsCell><NativeSettingsCell style={styles.cell}>{receipts.get(keyFor(customer))?.message ?? 'ارسال نشد'}</NativeSettingsCell></NativeSettingsRow>)}</NativeSettingsBody>
      </NativeSettingsTable>
    </SettingsDialog> : null}
    {manual?.preview ? <SettingsDialog title={'ارسال به حسابداری — ' + manual.customer.label} size="xl" busy={busy} onClose={() => setManual(null)}>
      <PartyOutboundPreviewView preview={manual.preview} canManage={canManage} busy={busy}
        onConfirm={() => void executeSingle(manual)}
        onLinkCandidate={async candidate => {
          if (operation.current || !canManage) return;
          operation.current = true; setBusy(true); setError(null);
          try {
            if (!await confirmAccountingAction('مشتری «' + manual.customer.label + '» به مشتری «' + candidate.fullName + '» در حسابداری متصل شود؟')) return;
            const result = await linkPartyToAccounting({ connectionId, externalPartyId: candidate.externalPartyId, internalPartyId: manual.customer.id, partyType: manual.customer.type });
            if (!result.ok) { setManual(null); setError(result.message); return; }
            const key = keyFor(manual.customer);
            setReceipts(previous => new Map(previous).set(key, { state: 'DONE', message: 'ارتباط مشتری ثبت شد.', externalCode: candidate.code }));
            setSelected(previous => { const next = new Map(previous); next.delete(key); return next; });
            setLastBatch([manual.customer]); setManual(null); setShowResults(true);
          } finally { operation.current = false; setBusy(false); }
        }} />
    </SettingsDialog> : null}
  </div>;
};
