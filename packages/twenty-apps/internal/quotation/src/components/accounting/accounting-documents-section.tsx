import { NativeSettingsTable, NativeSettingsHead, NativeSettingsBody, NativeSettingsRow, NativeSettingsHeader, NativeSettingsCell } from 'src/components/shared/native-settings-table';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { SettingsDialog } from 'src/components/shared/settings-dialog';

import {
  ACCOUNTING_OUTBOUND_ROUTE,
  callAppRoute,
} from 'src/components/quotation-api';
import {
  Badge,
  Pager,
  EmptyState,
  InlineAlert,
  PrimaryButton,
  SearchField,
  SecondaryButton,
  StateBlock,
  type Tone,
} from 'src/components/accounting/accounting-business-ui';
import {
  type ConnectionRecord,
  type DocumentPreview,
  DocumentPreviewPanel,
  type OperationRow,
  OPERATION_STATE_LABELS,
  OperationTable,
  asRecord,
  readString,
  sharedStyles as styles,
} from 'src/components/accounting/accounting-shared';
import { toPersianAccountingMessage } from 'src/domain/accounting/errors';
import { formatExactAmountWithCurrency } from 'src/domain/money/display-format';
import { toPersianUiMessage } from 'src/domain/quotation/ui-message';

type QueueTab = 'PENDING' | 'REVIEW' | 'SENT';

type SendState = 'PENDING' | 'SENT' | 'ACKNOWLEDGED' | 'UNKNOWN' | 'IN_FLIGHT' | 'FAILED';

type ExportableRow = {
  quotationId: string;
  quotationNumber: string;
  status: string;
  customerName: string;
  issuedAt: string | null;
  totalExact: string | null;
  sendState: SendState;
  lastErrorCode: string | null;
  externalDocumentId: string | null;
  reconciliationOperationId: string | null;
};

type Observation = {
  status: 'IDENTITY_NOT_OBSERVED' | 'IDENTITY_CONFLICT' | 'DETAIL_MISMATCH' | 'DETAILS_OBSERVED';
  externalDocumentId: string | null;
  priceFieldsEqual: boolean | null;
  observedAt: string;
};
const OBSERVATION_LABELS: Record<Observation['status'], string> = {
  IDENTITY_NOT_OBSERVED: 'سند در گزارش اخیر پیدا نشد',
  IDENTITY_CONFLICT: 'اطلاعات شناسایی سند متعارض است',
  DETAIL_MISMATCH: 'سند پیدا شد؛ اقلام مغایرت دارند',
  DETAILS_OBSERVED: 'سند متناظر در گزارش پیدا شد',
};
type ReconciliationDialog = {
  connectionId: string;
  row: ExportableRow;
  loading: boolean;
  observation: Observation | null;
  error: string | null;
};
const parseObservation = (value: unknown): Observation | null => {
  const row = asRecord(value);
  const status = readString(row?.status);
  if (!row || !Object.prototype.hasOwnProperty.call(OBSERVATION_LABELS, status) ||
      row.fiscalConfirmed !== false || row.replayAllowed !== false) return null;
  return {
    status: status as Observation['status'],
    externalDocumentId: readString(row.externalDocumentId) || null,
    priceFieldsEqual: typeof row.priceFieldsEqual === 'boolean' ? row.priceFieldsEqual : null,
    observedAt: readString(row.observedAt),
  };
};

type ReviewResult = { tone: Tone; message: string };

type ReviewEntry = {
  row: ExportableRow;
  preview: DocumentPreview | null;
  expectedFingerprint: string | null;
  blockedMessage: string | null;
  result: ReviewResult | null;
};

// One review covers at most one page of the queue; each document needs its own preview.
const MAX_REVIEW_DOCUMENTS = 50;

const SEND_STATE_LABELS: Record<SendState, string> = {
  PENDING: 'در انتظار ارسال',
  SENT: 'ثبت‌شده در حسابداری',
  ACKNOWLEDGED: 'شماره دریافت شد؛ نیازمند تطبیق',
  UNKNOWN: 'نتیجه نامشخص؛ نیازمند بررسی',
  IN_FLIGHT: 'در حال ارسال',
  FAILED: 'ارسال نشد',
};

const SEND_STATE_TONES: Record<SendState, Tone> = {
  PENDING: 'info',
  SENT: 'success',
  ACKNOWLEDGED: 'warning',
  UNKNOWN: 'warning',
  IN_FLIGHT: 'warning',
  FAILED: 'danger',
};

const SEND_STATES = new Set<string>(Object.keys(SEND_STATE_LABELS));

const parseExportableRows = (value: unknown): ExportableRow[] => {
  const page = asRecord(value);
  const rows = Array.isArray(page?.rows) ? page.rows : [];
  return rows.flatMap((entry) => {
    const row = asRecord(entry);
    if (row === null) {
      return [];
    }
    const quotationId = readString(row.quotationId);
    if (quotationId === '') {
      return [];
    }
    const sendStateRaw = readString(row.sendState);
    return [
      {
        quotationId,
        quotationNumber: readString(row.quotationNumber) || quotationId.slice(0, 8),
        status: readString(row.status),
        customerName: readString(row.customerName) || '—',
        issuedAt: readString(row.issuedAt) || null,
        totalExact: readString(row.totalExact) || null,
        sendState: SEND_STATES.has(sendStateRaw) ? (sendStateRaw as SendState) : 'UNKNOWN',
        lastErrorCode: readString(row.lastErrorCode) || null,
        externalDocumentId: readString(row.externalDocumentId) || null,
        reconciliationOperationId: readString(row.reconciliationOperationId) || null,
      },
    ];
  });
};

const parseDocumentPreview = (value: unknown): DocumentPreview | null => {
  const preview = asRecord(value);
  return preview !== null && Array.isArray(preview.checks) && Array.isArray(preview.lines) &&
    Array.isArray(preview.warnings) && asRecord(preview.totals) !== null
    ? (preview as DocumentPreview)
    : null;
};

const formatIssuedAt = (iso: string | null): string => {
  if (iso === null || iso.trim() === '') {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  try {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return iso.slice(0, 10);
  }
};

const formatCount = (count: number) => count.toLocaleString('fa-IR');

export const AccountingDocumentsSection = ({
  connection,
  operations,
  busy,
  canManage,
  onReload,
  onGoToConnections,
}: {
  connection: ConnectionRecord | null;
  operations: OperationRow[];
  busy: boolean;
  canManage: boolean;
  outboundEnabled: boolean;
  documentExportEnabled: boolean;
  metadataVerified?: boolean;
  taxMappingCount: number;
  taxHandling: string;
  onReload: () => void;
  onGoToConnections?: () => void;
  onGoToCatalog?: () => void;
  onFixMoney?: () => void;
  onFixTax?: () => void;
  onTestConnection?: () => void;
}) => {
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [tab, setTab] = useState<QueueTab>('PENDING');
  const [rows, setRows] = useState<ExportableRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchDraft, setSearchDraft] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reloadToken, setReloadToken] = useState(0);
  const [review, setReview] = useState<ReviewEntry[] | null>(null);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [reconciliation, setReconciliation] = useState<ReconciliationDialog | null>(null);

  const connectionId = connection?.id ?? null;
  const [readiness, setReadiness] = useState<{ connectionId: string; outboundEnabled: boolean; documentExportEnabled: boolean; destinationWritable: boolean } | null>(null);
  const currentReadiness = readiness?.connectionId === connectionId ? readiness : null;
  const outboundDisabled = currentReadiness === null || !currentReadiness.outboundEnabled || !currentReadiness.documentExportEnabled || !currentReadiness.destinationWritable;
  const disabledReason = currentReadiness === null ? 'آمادگی ارسال تأیید نشده است.' :
    !currentReadiness.destinationWritable ? 'ارسال به این مقصد مجاز نیست.' :
    !currentReadiness.outboundEnabled || !currentReadiness.documentExportEnabled ? 'مجوز ارسال اسناد فعال نیست.' : '';
  const working = reviewing || sending || reconciliation?.loading === true;

  const loadQueue = useCallback(async () => {
    if (connectionId === null) {
      setRows([]);
      return;
    }

    setLoading(true);
    setError(null);
    setReadiness(null);

    try {
      const collected = new Map<string, ExportableRow>();
      const seen = new Set<string>();
      let cursor: string | null = null;
      let verified: typeof readiness = null;
      let completeReadiness = true;
      for (;;) {
        const response = await callAppRoute(ACCOUNTING_OUTBOUND_ROUTE, {
          action: 'list-exportable-quotations', connectionId, cursor, pageSize: 50,
        });
        if (!response.ok || response.data.success !== true) {
          setRows([]);
          setError(toPersianUiMessage(readString(response.data.message), 'خواندن صف اسناد انجام نشد.'));
          return;
        }
        const attestation = asRecord(response.data.readiness);
        if (attestation?.connectionId !== connectionId || typeof attestation.outboundEnabled !== 'boolean' ||
            typeof attestation.documentExportEnabled !== 'boolean' || typeof attestation.destinationWritable !== 'boolean') {
          completeReadiness = false;
        } else {
          const next = { connectionId, outboundEnabled: attestation.outboundEnabled,
            documentExportEnabled: attestation.documentExportEnabled, destinationWritable: attestation.destinationWritable };
          if (verified !== null && JSON.stringify(verified) !== JSON.stringify(next)) completeReadiness = false;
          verified = next;
        }
        const page = asRecord(response.data.page);
        if (!Array.isArray(page?.rows)) throw new Error('Invalid document queue');
        for (const row of parseExportableRows(page)) collected.set(row.quotationId, row);
        if (page?.hasNextPage !== true) break;
        const next = readString(page.nextCursor);
        if (!next || seen.has(next) || seen.size >= 1000) throw new Error('Incomplete document queue');
        seen.add(next); cursor = next;
      }
      setRows([...collected.values()]);
      setReadiness(completeReadiness ? verified : null);
    } catch {
      setRows([]);
      setError('خواندن کامل صف اسناد انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, [connectionId]);

  useEffect(() => {
    setSelected(new Set());
    void loadQueue();
  }, [loadQueue, reloadToken]);

  useEffect(() => { setReconciliation(null); }, [connectionId]);

  const visibleRows = useMemo(() => {
    const needle = submittedSearch.trim().toLowerCase();
    return rows.filter((row) => {
      const rowTab: QueueTab = row.sendState === 'SENT' ? 'SENT' : row.sendState === 'PENDING' ? 'PENDING' : 'REVIEW';
      if (tab !== rowTab) {
        return false;
      }
      return needle === '' || `${row.quotationNumber} ${row.customerName}`.toLowerCase().includes(needle);
    });
  }, [rows, tab, submittedSearch]);

  const currentPage = Math.min(pageNumber, Math.max(1, Math.ceil(visibleRows.length / pageSize)));
  const pageRows = useMemo(() => visibleRows.slice((currentPage - 1) * pageSize, currentPage * pageSize), [visibleRows, currentPage, pageSize]);
  useEffect(() => { setPageNumber(1); }, [connectionId, tab, submittedSearch, reloadToken]);

  // Only a never-attempted document can be sent; any earlier attempt is resolved by reconciliation.
  const selectableRows = useMemo(() => pageRows.filter((row) => row.sendState === 'PENDING'), [pageRows]);

  const allSelected =
    selectableRows.length > 0 &&
    selectableRows.every((row) => selected.has(row.quotationId));

  const togglePage = () => {
    setSelected((current) => {
      const next = new Set(current);
      for (const row of selectableRows) {
        if (allSelected) next.delete(row.quotationId);
        else next.add(row.quotationId);
      }
      return next;
    });
  };

  const checkInAccounting = async (row: ExportableRow) => {
    if (!connectionId || !row.reconciliationOperationId || !canManage || working) return;
    const target = { connectionId, row, loading: true, observation: null, error: null };
    setReconciliation(target);
    let observation: Observation | null = null;
    let failure: string | null = null;
    try {
      const response = await callAppRoute(ACCOUNTING_OUTBOUND_ROUTE, {
        action: 'reconcile-quotation', connectionId, quotationId: row.quotationId, operationId: row.reconciliationOperationId,
      });
      if (response.ok && response.data.success === true) observation = parseObservation(response.data.observation);
      if (!observation) failure = toPersianUiMessage(readString(response.data.message), 'بررسی سند در حسابداری انجام نشد.');
    } catch {
      failure = 'پاسخ حسابداری دریافت نشد؛ وضعیت ارسال تغییر نکرد.';
    }
    setReconciliation(previous => previous === target ? { ...target, loading: false, observation, error: failure } : previous);
  };

  const openReview = async (targets: ExportableRow[]) => {
    if (connectionId === null || targets.length === 0 || working) {
      return;
    }
    const limited = targets.slice(0, MAX_REVIEW_DOCUMENTS);
    setReviewNotice(targets.length > limited.length
      ? `در هر ارسال حداکثر ${formatCount(MAX_REVIEW_DOCUMENTS)} سند بررسی می‌شود؛ ${formatCount(limited.length)} سند اول نمایش داده شده است.`
      : null);
    setReviewing(true);
    setDetailId(limited.length === 1 ? limited[0].quotationId : null);
    setReview(limited.map((row) => ({ row, preview: null, expectedFingerprint: null, blockedMessage: null, result: null })));
    const entries: ReviewEntry[] = [];
    try {
      for (const row of limited) {
        let entry: ReviewEntry = { row, preview: null, expectedFingerprint: null, blockedMessage: null, result: null };
        try {
          const response = await callAppRoute(ACCOUNTING_OUTBOUND_ROUTE, {
            action: 'preview-quotation-export', connectionId, quotationId: row.quotationId,
          });
          const payload = asRecord(response.data.preview);
          const decision = asRecord(payload?.decision);
          const preview = parseDocumentPreview(payload?.documentPreview);
          const fingerprint = readString(payload?.expectedFingerprint);
          if (!response.ok || response.data.success !== true || preview === null) {
            entry = { ...entry, blockedMessage: toPersianUiMessage(readString(response.data.message), 'پیش‌نمایش این سند خوانده نشد.') };
          } else if (decision?.kind !== 'READY' || preview.document === null || !/^[0-9a-f]{64}$/.test(fingerprint)) {
            const code = readString(decision?.code) || preview.documentError?.code;
            const liveDisabled = connection?.adapterId === 'asan' && [
              'OUTBOUND_DISABLED', 'DOCUMENT_EXPORT_DISABLED', 'TRANSPORT_NOT_APPROVED', 'ASAN_LIVE_WRITE_NOT_APPROVED',
            ].includes(code ?? '');
            entry = { ...entry, preview, blockedMessage: liveDisabled
              ? 'ارسال واقعی به آسان هنوز مجاز نیست. برای آزمایش از اتصال حسابداری آزمایشی استفاده کنید.'
              : toPersianAccountingMessage(code, 'این سند در وضعیت فعلی قابل ارسال نیست.') };
          } else {
            entry = { ...entry, preview, expectedFingerprint: fingerprint };
          }
        } catch {
          entry = { ...entry, blockedMessage: 'پیش‌نمایش این سند خوانده نشد.' };
        }
        entries.push(entry);
        setReview([...entries, ...limited.slice(entries.length).map((pending) => ({ row: pending, preview: null, expectedFingerprint: null, blockedMessage: null, result: null }))]);
      }
      setApproved(new Set(entries.filter((entry) => entry.expectedFingerprint !== null).map((entry) => entry.row.quotationId)));
    } finally {
      setReviewing(false);
    }
  };

  const closeReview = () => {
    if (working) return;
    const sent = review?.some((entry) => entry.result !== null) === true;
    setReview(null);
    setApproved(new Set());
    setDetailId(null);
    setReviewNotice(null);
    if (sent) {
      setSelected(new Set());
      setReloadToken((token) => token + 1);
      onReload();
    }
  };

  const sendApproved = async () => {
    if (connectionId === null || review === null || working || outboundDisabled || !canManage) {
      return;
    }
    setSending(true);
    const next = [...review];
    try {
      for (const [index, entry] of next.entries()) {
        if (entry.expectedFingerprint === null || !approved.has(entry.row.quotationId) || entry.result !== null) {
          continue;
        }
        let result: ReviewResult;
        try {
          const response = await callAppRoute(ACCOUNTING_OUTBOUND_ROUTE, {
            action: 'execute-quotation-export', connectionId,
            quotationId: entry.row.quotationId, expectedFingerprint: entry.expectedFingerprint,
          });
          const outcome = asRecord(response.data.outcome);
          const documentNumber = readString(outcome?.documentNumber) || readString(outcome?.externalDocumentId);
          const code = readString(response.data.code);
          result = response.ok && response.data.success === true && documentNumber !== ''
            ? { tone: 'success', message: `ثبت شد — شماره سند ${documentNumber}` }
            : code === 'RECONCILIATION_REQUIRED'
              ? { tone: 'warning', message: toPersianAccountingMessage(code, 'نتیجه نامشخص است؛ دوباره ارسال نکنید.') }
              : { tone: 'danger', message: toPersianUiMessage(readString(response.data.message), 'ارسال این سند انجام نشد.') };
        } catch {
          result = { tone: 'warning', message: 'پاسخ ارسال دریافت نشد؛ پیش از تلاش دوباره، وضعیت سند را در فهرست بررسی کنید.' };
        }
        next[index] = { ...entry, result };
        if (result.tone === 'warning') {
          for (let pendingIndex = index + 1; pendingIndex < next.length; pendingIndex++) {
            const pending = next[pendingIndex];
            if (pending.expectedFingerprint && approved.has(pending.row.quotationId) && pending.result === null) {
              next[pendingIndex] = { ...pending, result: { tone: 'warning', message: 'ارسال نشد؛ ابتدا نتیجه سند قبلی را بررسی کنید.' } };
            }
          }
          setReview([...next]);
          break;
        }
        setReview([...next]);
      }
    } finally {
      setSending(false);
    }
  };

  if (connectionId === null) {
    return (
      <EmptyState
        title="اتصال پیش‌فرض معتبر نیست"
        description="برای ارسال اسناد، ابتدا یک اتصال پیش‌فرض فعال تنظیم کنید."
        action={
          onGoToConnections === undefined ? undefined : (
            <PrimaryButton label="رفتن به اتصال‌ها" onClick={onGoToConnections} />
          )
        }
      />
    );
  }

  const readyEntries = review?.filter((entry) => entry.expectedFingerprint !== null) ?? [];
  const approvedPending = readyEntries.filter((entry) => approved.has(entry.row.quotationId) && entry.result === null);
  const blockedCount = review === null ? 0 : review.filter((entry) => entry.blockedMessage !== null).length;
  const finished = review !== null && review.some((entry) => entry.result !== null) && approvedPending.length === 0;
  const detail = review?.find((entry) => entry.row.quotationId === detailId) ?? null;
  const pendingRows = rows.filter((row) => row.sendState === 'PENDING');

  return (
    <div className="acct-list-section" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-3)' }}>
      {outboundDisabled && !loading && error === null ? <span role="status" style={styles.meta}>{disabledReason}</span> : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {(
          [
            { id: 'PENDING' as const, label: 'در انتظار ارسال' },
            { id: 'REVIEW' as const, label: 'نیازمند بررسی' },
            { id: 'SENT' as const, label: 'ارسال‌شده‌ها' },
          ] as const
        ).map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={tab === entry.id ? 'true' : 'false'}
            style={{
              ...styles.button,
              ...(tab === entry.id ? styles.buttonPrimary : {}),
            }}
            onClick={() => {
              setTab(entry.id);
              setSelected(new Set());
            }}
          >
            {entry.label}
          </button>
        ))}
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
            setSubmittedSearch(searchDraft.trim());
          }}
        >
          <div style={{ flex: '1 1 180px', minWidth: 0 }}>
            <SearchField
              label="جست‌وجو"
              value={searchDraft}
              placeholder="شماره یا مشتری"
              onChange={setSearchDraft}
            />
          </div>
          <SecondaryButton
            label="جست‌وجو"
            onClick={() => setSubmittedSearch(searchDraft.trim())}
            disabled={loading || working}
          />
        </form>
        <SecondaryButton
          label={loading || busy ? 'در حال خواندن…' : 'بارگزاری مجدد'}
          onClick={() => {
            setReloadToken((token) => token + 1);
            onReload();
          }}
          disabled={loading || working || busy}
        />
      </div>
      <div role="group" aria-label="عملیات گروهی" style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--t-spacing-2)' }}>
        {tab === 'PENDING' && !outboundDisabled && selected.size === 0 && pendingRows.length > 0 ? (
          <SecondaryButton
            label="بررسی و ارسال همه"
            onClick={() => void openReview(pendingRows)}
            disabled={!canManage || working || loading}
          />
        ) : null}
        {tab === 'PENDING' && !outboundDisabled && selected.size > 0 ? (
          <PrimaryButton
            label={`بررسی و ارسال انتخاب‌شده‌ها (${formatCount(selected.size)})`}
            onClick={() => void openReview(rows.filter((row) => selected.has(row.quotationId) && row.sendState === 'PENDING'))}
            disabled={!canManage || working}
          />
        ) : null}
      </div>

      {error !== null ? (
        <InlineAlert tone="danger" title="خواندن صف اسناد انجام نشد">
          {error}
        </InlineAlert>
      ) : null}

      {loading && rows.length === 0 ? (
        <StateBlock state="loading" title="در حال خواندن صف اسناد…" description="" />
      ) : null}

      <div className="acct-table-scroll" key={`${currentPage}:${pageSize}:${tab}:${submittedSearch}`}>
        <NativeSettingsTable columns="40px minmax(100px, 1fr) minmax(95px, .9fr) minmax(130px, 1.3fr) minmax(110px, 1fr) minmax(130px, 1.2fr) minmax(90px, .8fr) minmax(110px, 1fr)"
          aria-label="صف اسناد حسابداری"
          style={{ ...styles.table, minWidth: '860px' }}
        >
          <NativeSettingsHead>
            <NativeSettingsRow>
              <NativeSettingsHeader style={styles.cell}>
                {tab === 'PENDING' ? (
                  <input
                    type="checkbox"
                    checked={allSelected}
                    disabled={
                      !canManage || selectableRows.length === 0 || working || outboundDisabled
                    }
                    aria-label="انتخاب همه اسناد مجاز این صفحه"
                    onChange={togglePage}
                  />
                ) : null}
              </NativeSettingsHeader>
              <NativeSettingsHeader style={styles.cell}>شماره پیش‌فاکتور</NativeSettingsHeader>
              <NativeSettingsHeader style={styles.cell}>تاریخ صدور</NativeSettingsHeader>
              <NativeSettingsHeader style={styles.cell}>مشتری</NativeSettingsHeader>
              <NativeSettingsHeader style={styles.cell}>مبلغ کل</NativeSettingsHeader>
              <NativeSettingsHeader style={styles.cell}>وضعیت ارسال</NativeSettingsHeader>
              <NativeSettingsHeader style={styles.cell}>شماره سند</NativeSettingsHeader>
              <NativeSettingsHeader style={styles.cell}>عملیات</NativeSettingsHeader>
            </NativeSettingsRow>
          </NativeSettingsHead>
          <NativeSettingsBody>
            {pageRows.map((row) => {
              const checked = selected.has(row.quotationId);
              const canSend = row.sendState === 'PENDING';
              const amount =
                row.totalExact === null
                  ? '—'
                  : formatExactAmountWithCurrency(row.totalExact, 'IRR');

              return (
                <NativeSettingsRow key={row.quotationId}>
                  <NativeSettingsCell style={styles.cell}>
                    {tab === 'PENDING' ? (
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!canManage || !canSend || working || outboundDisabled}
                        aria-label={`انتخاب ${row.quotationNumber}`}
                        onChange={() => {
                          setSelected((current) => {
                            const next = new Set(current);
                            if (next.has(row.quotationId)) {
                              next.delete(row.quotationId);
                            } else {
                              next.add(row.quotationId);
                            }
                            return next;
                          });
                        }}
                      />
                    ) : null}
                  </NativeSettingsCell>
                  <NativeSettingsCell style={styles.cell}>{row.quotationNumber}</NativeSettingsCell>
                  <NativeSettingsCell style={styles.cell}>{formatIssuedAt(row.issuedAt)}</NativeSettingsCell>
                  <NativeSettingsCell style={styles.cell}>{row.customerName}</NativeSettingsCell>
                  <NativeSettingsCell style={styles.cell}>{amount}</NativeSettingsCell>
                  <NativeSettingsCell style={{ ...styles.cell, minWidth: 0, whiteSpace: 'normal', overflowWrap: 'anywhere', overflow: 'hidden' }}>
                    {/* The host cell lays children out in a row; one block keeps the reason under its badge. */}
                    <div style={{ display: 'block', width: '100%', minWidth: 0 }}>
                      <Badge tone={SEND_STATE_TONES[row.sendState]} wrap>
                        {SEND_STATE_LABELS[row.sendState]}
                      </Badge>
                      {row.lastErrorCode === null || row.sendState === 'ACKNOWLEDGED' ? null : (
                        <span
                          style={{
                            display: 'block',
                            ...styles.meta,
                            marginTop: 'var(--t-spacing-1)',
                            fontSize: 'var(--t-font-size-xs)',
                            whiteSpace: 'normal',
                            overflowWrap: 'anywhere',
                            lineHeight: 1.5,
                          }}
                        >
                          {toPersianAccountingMessage(row.lastErrorCode, 'نیازمند بررسی')}
                        </span>
                      )}
                    </div>
                  </NativeSettingsCell>
                  <NativeSettingsCell style={{ ...styles.cell, direction: 'ltr', textAlign: 'right', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={row.externalDocumentId ?? undefined}>
                    {row.externalDocumentId ?? '—'}
                  </NativeSettingsCell>
                  <NativeSettingsCell style={styles.cell}>
                    {tab === 'PENDING' && canSend ? (
                      <SecondaryButton
                        label={outboundDisabled ? 'پیش‌نمایش' : 'ارسال'}
                        disabled={!canManage || working || loading}
                        onClick={() => void openReview([row])}
                      />
                    ) : tab === 'REVIEW' && row.reconciliationOperationId ? (
                      <SecondaryButton label="بررسی سند" size="compact" disabled={!canManage || working || loading} onClick={() => void checkInAccounting(row)} />
                    ) : '—'}
                  </NativeSettingsCell>
                </NativeSettingsRow>
              );
            })}
          </NativeSettingsBody>
        </NativeSettingsTable>

      {visibleRows.length === 0 && !loading ? (
        <EmptyState
          title={
            tab === 'PENDING'
              ? 'سندی در صف ارسال نیست'
              : tab === 'REVIEW' ? 'سندی نیازمند بررسی نیست' : 'سند ارسال‌شده‌ای نیست'
          }
          description=""
        />
      ) : null}

      <div style={styles.section}>
        <p style={styles.subtitle}>تاریخچهٔ عملیات</p>
        {operations.length === 0 ? (
          <EmptyState title="هنوز عملیاتی ثبت نشده است" description="" />
        ) : (
          <div style={{ minWidth: 480 }}>
            <OperationTable operations={operations} />
          </div>
        )}
        {operations.some(
          (row) =>
            row.state === 'FAILED_RETRYABLE' ||
            row.state === 'FAILED_FINAL' ||
            row.state === 'MANUAL_EXPORT_REQUIRED',
        ) ? (
          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
            {[...new Set(operations.map((row) => row.state))].map((state) => (
              <Badge key={state} tone="warning">
                {`${OPERATION_STATE_LABELS[state] ?? state}`}
              </Badge>
            ))}
          </div>
        ) : null}
      </div>
      </div>
      <Pager pageNumber={currentPage} totalKnown={visibleRows.length} pageSize={pageSize}
        rowCount={pageRows.length} busy={loading || working} hasPreviousPage={currentPage > 1}
        hasNextPage={currentPage * pageSize < visibleRows.length} onNext={() => setPageNumber(currentPage + 1)}
        onPrevious={() => setPageNumber(currentPage - 1)} onPageChange={setPageNumber}
        onPageSizeChange={(size) => { setPageSize(size); setPageNumber(1); }} />

      {reconciliation !== null ? (
        <SettingsDialog title={'بررسی پیش‌فاکتور ' + reconciliation.row.quotationNumber + ' در حسابداری'} size="md"
          busy={reconciliation.loading} onClose={() => setReconciliation(null)}
          footer={<SecondaryButton label="بستن" disabled={reconciliation.loading} onClick={() => setReconciliation(null)} />}>
          {reconciliation.loading ? <StateBlock state="loading" title="در حال خواندن گزارش حسابداری…" description="" /> : null}
          {reconciliation.error ? <InlineAlert tone="danger">{reconciliation.error}</InlineAlert> : null}
          {reconciliation.observation ? <>
            <InlineAlert tone="info" title={OBSERVATION_LABELS[reconciliation.observation.status]}>
              {reconciliation.observation.status === 'IDENTITY_NOT_OBSERVED'
                ? 'نبود سند در گزارش اخیر به معنی ثبت نشدن آن نیست.'
                : 'این نتیجه فقط مشاهده گزارش حسابداری است؛ ثبت مالی قطعی را تأیید نمی‌کند.'}
            </InlineAlert>
            {reconciliation.observation.externalDocumentId ? <p style={styles.meta}>شماره سند مشاهده‌شده: {reconciliation.observation.externalDocumentId}</p> : null}
            {reconciliation.observation.priceFieldsEqual !== null ? <p style={styles.meta}>{reconciliation.observation.priceFieldsEqual ? 'مبالغ گزارش با مبالغ ارسال‌شده یکسان است.' : 'مبالغ گزارش با مبالغ ارسال‌شده متفاوت است.'}</p> : null}
            <p style={styles.meta}>زمان بررسی: {formatIssuedAt(reconciliation.observation.observedAt)}</p>
          </> : null}
          <InlineAlert tone="warning">برای جلوگیری از ثبت تکراری، ارسال دوباره مجاز نیست. وضعیت اصلی عملیات محفوظ می‌ماند.</InlineAlert>
        </SettingsDialog>
      ) : null}

      {review !== null ? (
        <SettingsDialog
          title={review.length === 1 ? `ارسال پیش‌فاکتور ${review[0].row.quotationNumber} به حسابداری` : 'ارسال پیش‌فاکتورها به حسابداری'}
          size="xl"
          busy={working}
          onClose={closeReview}
          footer={finished || readyEntries.length === 0 || outboundDisabled
            ? <SecondaryButton label="بستن" disabled={working} onClick={closeReview} />
            : <>
                <PrimaryButton
                  label={sending ? 'در حال ارسال…' : `تأیید و ارسال (${formatCount(approvedPending.length)})`}
                  disabled={working || !canManage || approvedPending.length === 0}
                  onClick={() => void sendApproved()}
                />
                <SecondaryButton label="انصراف" disabled={working} onClick={closeReview} />
              </>}
        >
          {connection === null ? null : (
            <p style={{ ...styles.meta, margin: 0 }}>
              مقصد: {connection.name} — {connection.adapterId === 'mock' ? 'حسابداری آزمایشی' : connection.adapterId === 'asan' ? 'آسان واقعی' : 'حسابداری'}
            </p>
          )}
          <div style={{ ...styles.row, justifyContent: 'space-between' }} role="status">
            <span style={styles.meta}>
              {reviewing ? 'در حال آماده‌سازی پیش‌نمایش اسناد…' : `${formatCount(review.length)} سند بررسی شد`}
            </span>
            {reviewing ? null : <Badge tone="success">{`${formatCount(readyEntries.length)} آماده ارسال`}</Badge>}
            {blockedCount > 0 ? <Badge tone="danger">{`${formatCount(blockedCount)} قابل ارسال نیست`}</Badge> : null}
          </div>
          {reviewNotice === null ? null : <InlineAlert tone="info" title="محدودیت ارسال گروهی">{reviewNotice}</InlineAlert>}
          {outboundDisabled ? <InlineAlert tone="warning" title="ارسال غیرفعال است">{disabledReason}</InlineAlert> : null}

          {review.length > 1 ? (
            <NativeSettingsTable columns="32px minmax(100px, 1fr) minmax(120px, 1.2fr) minmax(110px, 1fr) minmax(200px, 2fr) 82px" aria-label="بررسی اسناد قبل از ارسال" style={styles.table}>
              <NativeSettingsHead>
                <NativeSettingsRow>
                  <NativeSettingsHeader style={styles.cell}>تأیید</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>شماره</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>مشتری</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>مبلغ نهایی</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>وضعیت</NativeSettingsHeader>
                  <NativeSettingsHeader style={styles.cell}>جزئیات</NativeSettingsHeader>
                </NativeSettingsRow>
              </NativeSettingsHead>
              <NativeSettingsBody>
                {review.map((entry) => {
                  const id = entry.row.quotationId;
                  const ready = entry.expectedFingerprint !== null;
                  const status = entry.result ?? (entry.blockedMessage !== null
                    ? { tone: 'danger' as const, message: entry.blockedMessage }
                    : ready ? { tone: 'success' as const, message: 'آماده ارسال' } : { tone: 'neutral' as const, message: 'در حال بررسی…' });
                  return (
                    <NativeSettingsRow key={id}>
                      <NativeSettingsCell style={styles.cell}>
                        {ready && entry.result === null ? (
                          <input type="checkbox" aria-label={`تأیید ${entry.row.quotationNumber}`} checked={approved.has(id)}
                            disabled={working || !canManage || outboundDisabled}
                            onChange={() => setApproved((current) => {
                              const next = new Set(current);
                              if (next.has(id)) next.delete(id); else next.add(id);
                              return next;
                            })} />
                        ) : '—'}
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>{entry.row.quotationNumber}</NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>{entry.row.customerName}</NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>{entry.row.totalExact === null ? '—' : formatExactAmountWithCurrency(entry.row.totalExact, 'IRR')}</NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        <span style={{ ...(status.tone === 'danger' ? styles.error : styles.meta), whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.55 }}>{status.message}</span>
                      </NativeSettingsCell>
                      <NativeSettingsCell style={styles.cell}>
                        {entry.preview === null ? '—' : (
                          <SecondaryButton size="compact" label={detailId === id ? 'پنهان کردن' : 'نمایش'} disabled={working}
                            onClick={() => setDetailId(detailId === id ? null : id)} />
                        )}
                      </NativeSettingsCell>
                    </NativeSettingsRow>
                  );
                })}
              </NativeSettingsBody>
            </NativeSettingsTable>
          ) : null}

          {review.length === 1 && (review[0].blockedMessage !== null || review[0].result !== null) ? (
            <InlineAlert
              tone={review[0].result?.tone ?? 'danger'}
              title={review[0].result === null ? 'این سند قابل ارسال نیست' : 'نتیجه ارسال'}
            >
              {review[0].result?.message ?? review[0].blockedMessage}
            </InlineAlert>
          ) : null}

          {detail?.preview ? (
            <div style={review.length > 1 ? { borderTop: '1px solid var(--t-border-color-medium)', paddingTop: 8 } : undefined}>
              {review.length > 1 ? <p style={styles.subtitle}>{`پیش‌فاکتور ${detail.row.quotationNumber} — ${detail.row.customerName}`}</p> : null}
              <DocumentPreviewPanel preview={detail.preview} />
            </div>
          ) : null}
        </SettingsDialog>
      ) : null}
    </div>
  );
};
