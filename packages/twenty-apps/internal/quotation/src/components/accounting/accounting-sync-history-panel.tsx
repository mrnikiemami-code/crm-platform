import { useEffect, useRef, useState, type CSSProperties } from 'react';

import {
  Badge,
  Details,
  EmptyState,
  InlineAlert,
  Pager,
  SearchField,
  SecondaryButton,
  StateBlock,
  type Tone,
} from 'src/components/accounting/accounting-business-ui';
import {
  OPERATION_STATE_LABELS,
  readRows,
  sharedStyles as styles,
} from 'src/components/accounting/accounting-shared';
import {
  NativeSettingsBody,
  NativeSettingsCell,
  NativeSettingsHead,
  NativeSettingsHeader,
  NativeSettingsRow,
  NativeSettingsTable,
} from 'src/components/shared/native-settings-table';
import { SettingsDialog } from 'src/components/shared/settings-dialog';
import {
  callAccountingSyncHistoryConnectionsNestAction,
  callAccountingSyncHistoryNestAction,
} from 'src/components/quotation-api';
import { toPersianAccountingMessage } from 'src/domain/accounting/errors';

type SubjectFamily = 'ITEM' | 'CUSTOMER' | 'DOCUMENT' | 'UNKNOWN';
type SubjectStatus = 'FOUND' | 'DELETED' | 'MISSING' | 'UNAVAILABLE';
type ConnectionStatus = SubjectStatus | 'NONE';

export type SyncHistoryRow = {
  id: string;
  kind: string;
  state: string;
  attempts: number;
  referenceCode: string | null;
  connection: { status: ConnectionStatus; name: string | null };
  createdAt: string | null;
  updatedAt: string | null;
  errorCode: string | null;
  subject: { family: SubjectFamily; status: SubjectStatus; name: string | null };
  // Present only for readers who administer the accounting connection.
  technical: {
    internalEntityId: string | null;
    internalRevision: number | null;
    correlationId: string | null;
    payloadFingerprint: string | null;
  } | null;
};

type ConnectionOption = { id: string; name: string; deleted: boolean };

type DateRange = 'ALL' | 'TODAY' | 'DAYS_7' | 'DAYS_30' | 'DAYS_90';

type Filters = {
  search: string;
  kind: string;
  state: string;
  connectionId: string;
  range: DateRange;
};

const EMPTY_FILTERS: Filters = {
  search: '',
  kind: '',
  state: '',
  connectionId: '',
  range: 'ALL',
};

// Every ledger kind is an outbound exchange; the label says what went where.
export const SYNC_HISTORY_KIND_LABELS: Record<string, string> = {
  CATALOG_ITEM_CREATE: 'ارسال کالای جدید به حسابداری',
  CATALOG_ITEM_UPDATE: 'به‌روزرسانی کالا در حسابداری',
  CATALOG_ITEM_DEACTIVATE: 'غیرفعال‌سازی کالا در حسابداری',
  QUOTATION_REVISION_PUSH: 'ارسال پیش‌فاکتور به حسابداری',
  PARTY_CREATE: 'ارسال مشتری جدید به حسابداری',
  PARTY_UPDATE: 'به‌روزرسانی مشتری در حسابداری',
};

const STATE_TONES: Record<string, Tone> = {
  SUCCEEDED: 'success',
  PENDING: 'info',
  IN_FLIGHT: 'info',
  FAILED_RETRYABLE: 'danger',
  FAILED_FINAL: 'danger',
  MANUAL_EXPORT_REQUIRED: 'warning',
  CANCELLED: 'neutral',
};

const FAILED_STATES = new Set([
  'FAILED_RETRYABLE',
  'FAILED_FINAL',
  'MANUAL_EXPORT_REQUIRED',
]);

const MISSING_SUBJECT_LABELS: Record<SubjectFamily, string> = {
  ITEM: 'کالای حذف‌شده',
  CUSTOMER: 'مشتری حذف‌شده',
  DOCUMENT: 'سند حذف‌شده',
  UNKNOWN: 'رکورد نامشخص',
};

// Unavailable is not deleted: the record may exist but sit outside the reader's access.
const UNAVAILABLE_SUBJECT_LABELS: Record<SubjectFamily, string> = {
  ITEM: 'کالا (اطلاعات آن برای شما در دسترس نیست)',
  CUSTOMER: 'مشتری (اطلاعات آن برای شما در دسترس نیست)',
  DOCUMENT: 'سند (اطلاعات آن برای شما در دسترس نیست)',
  UNKNOWN: 'رکورد نامشخص',
};

const DATE_RANGE_OPTIONS: { id: DateRange; label: string; days: number | null }[] = [
  { id: 'ALL', label: 'همهٔ زمان‌ها', days: null },
  { id: 'TODAY', label: 'امروز', days: 0 },
  { id: 'DAYS_7', label: '۷ روز اخیر', days: 7 },
  { id: 'DAYS_30', label: '۳۰ روز اخیر', days: 30 },
  { id: 'DAYS_90', label: '۹۰ روز اخیر', days: 90 },
];

const TABLE_COLUMNS =
  'minmax(200px, 2fr) minmax(170px, 1.4fr) minmax(150px, 1.1fr) minmax(100px, .8fr) minmax(130px, 1fr) minmax(64px, .5fr) minmax(110px, .9fr) minmax(130px, .9fr)';
const TABLE_MIN_WIDTH = '1064px';

export const formatSyncHistoryTime = (iso: string | null): string => {
  if (iso === null) {
    return '—';
  }

  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

export const syncHistorySubjectName = (row: SyncHistoryRow): string => {
  const { family, status, name } = row.subject;
  const missing = MISSING_SUBJECT_LABELS[family] ?? MISSING_SUBJECT_LABELS.UNKNOWN;

  if (status === 'UNAVAILABLE') {
    return UNAVAILABLE_SUBJECT_LABELS[family] ?? UNAVAILABLE_SUBJECT_LABELS.UNKNOWN;
  }

  if ((status === 'FOUND' || status === 'DELETED') && name !== null && name !== '') {
    return status === 'DELETED' ? `${name} (حذف‌شده)` : name;
  }

  return row.referenceCode === null
    ? missing
    : `${missing} (کد حسابداری ${row.referenceCode})`;
};

export const syncHistoryConnectionName = (row: SyncHistoryRow): string => {
  const { status, name } = row.connection;
  const label = name !== null && name !== '' ? name : 'اتصال بدون نام';

  switch (status) {
    case 'FOUND':
      return label;
    case 'DELETED':
      return `${label} (غیرفعال‌شده)`;
    case 'MISSING':
      return 'اتصال حذف‌شده';
    case 'NONE':
      return 'بدون اتصال';
    default:
      return 'اتصال (اطلاعات آن برای شما در دسترس نیست)';
  }
};

export const syncHistoryKindLabel = (kind: string): string =>
  SYNC_HISTORY_KIND_LABELS[kind] ?? 'عملیات ناشناخته';

export const syncHistoryStateLabel = (state: string): string =>
  OPERATION_STATE_LABELS[state] ?? 'وضعیت ناشناخته';

const readSubject = (value: unknown): SyncHistoryRow['subject'] => {
  const subject =
    value !== null && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  const family = subject.family;
  const status = subject.status;

  return {
    family:
      family === 'ITEM' || family === 'CUSTOMER' || family === 'DOCUMENT'
        ? family
        : 'UNKNOWN',
    status:
      status === 'FOUND' || status === 'DELETED' || status === 'UNAVAILABLE'
        ? status
        : 'MISSING',
    name: typeof subject.name === 'string' ? subject.name : null,
  };
};

const readNullableText = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

const CONNECTION_STATUSES: ConnectionStatus[] = ['FOUND', 'DELETED', 'MISSING', 'UNAVAILABLE', 'NONE'];

const readConnection = (value: unknown): SyncHistoryRow['connection'] => {
  const connection =
    value !== null && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  const status = CONNECTION_STATUSES.find((entry) => entry === connection.status);

  return { status: status ?? 'UNAVAILABLE', name: readNullableText(connection.name) };
};

export const parseSyncHistoryRows = (value: unknown): SyncHistoryRow[] =>
  readRows(value).map((row) => {
    const technical =
      row.technical !== null && typeof row.technical === 'object'
        ? (row.technical as Record<string, unknown>)
        : null;

    return {
      id: String(row.id ?? ''),
      kind: String(row.kind ?? ''),
      state: String(row.state ?? ''),
      attempts: typeof row.attempts === 'number' ? row.attempts : 0,
      referenceCode: readNullableText(row.referenceCode),
      connection: readConnection(row.connection),
      createdAt: readNullableText(row.createdAt),
      updatedAt: readNullableText(row.updatedAt),
      errorCode: readNullableText(row.errorCode),
      subject: readSubject(row.subject),
      technical:
        technical === null
          ? null
          : {
              internalEntityId: readNullableText(technical.internalEntityId),
              internalRevision:
                typeof technical.internalRevision === 'number'
                  ? technical.internalRevision
                  : null,
              correlationId: readNullableText(technical.correlationId),
              payloadFingerprint: readNullableText(technical.payloadFingerprint),
            },
    };
  });

export const parseSyncHistoryConnections = (value: unknown): ConnectionOption[] =>
  readRows(value)
    .map((connection) => ({
      id: String(connection.id ?? ''),
      name: readNullableText(connection.name) ?? 'اتصال بدون نام',
      deleted: connection.deleted === true,
    }))
    .filter((connection) => connection.id !== '');

const rangeStart = (range: DateRange): string | null => {
  const option = DATE_RANGE_OPTIONS.find((entry) => entry.id === range);

  if (option === undefined || option.days === null) {
    return null;
  }

  const start = new Date();

  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - option.days);

  return start.toISOString();
};

const REFUSAL_MESSAGES: Record<string, string> = {
  FORBIDDEN: 'شما به سوابق تبادل اطلاعات حسابداری دسترسی ندارید.',
  PERMISSION_DENIED: 'شما به سوابق تبادل اطلاعات حسابداری دسترسی ندارید.',
  INVALID_INPUT: 'فیلترهای انتخاب‌شده معتبر نیستند؛ آن‌ها را پاک کنید و دوباره تلاش کنید.',
};

const INVALID_FIELD_MESSAGES: Record<string, string> = {
  search: 'متن جست‌وجو باید حداکثر ۱۰۰ نویسه و بدون نویسه‌های کنترلی باشد.',
  kinds: 'نوع عملیات انتخاب‌شده شناخته‌شده نیست.',
  states: 'نتیجهٔ انتخاب‌شده شناخته‌شده نیست.',
  connectionId: 'اتصال حسابداری انتخاب‌شده معتبر نیست.',
  createdFrom: 'تاریخ شروع بازهٔ زمانی معتبر نیست.',
  createdTo: 'تاریخ پایان بازهٔ زمانی معتبر نیست.',
  dateRange: 'تاریخ شروع بازهٔ زمانی نمی‌تواند بعد از تاریخ پایان باشد.',
  page: 'شمارهٔ صفحه معتبر نیست.',
  pageSize: 'تعداد ردیف هر صفحه معتبر نیست.',
};

export const syncHistoryFailureMessage = (data: Record<string, unknown>): string => {
  const code = typeof data.code === 'string' ? data.code : '';
  const field = typeof data.field === 'string' ? data.field : '';

  if (code === 'INVALID_INPUT' && INVALID_FIELD_MESSAGES[field] !== undefined) {
    return INVALID_FIELD_MESSAGES[field];
  }

  return REFUSAL_MESSAGES[code] ?? toPersianAccountingMessage(code, 'خواندن سوابق انجام نشد؛ دوباره تلاش کنید.');
};

const filterSelectStyle: CSSProperties = { ...styles.input, width: '100%' };

const DetailRow = ({ label, value, ltr = false }: { label: string; value: string; ltr?: boolean }) => (
  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 160px) minmax(0, 1fr)', gap: 'var(--t-spacing-2)', alignItems: 'baseline' }}>
    <span style={{ ...styles.meta, fontSize: 'var(--t-font-size-sm)' }}>{label}</span>
    <span style={{ fontSize: 'var(--t-font-size-sm)', overflowWrap: 'anywhere', ...(ltr ? { direction: 'ltr', textAlign: 'right', unicodeBidi: 'isolate' } : {}) }}>
      {value}
    </span>
  </div>
);

const SyncHistoryDetails = ({ row, onClose }: { row: SyncHistoryRow; onClose: () => void }) => {
  const failed = FAILED_STATES.has(row.state);

  return (
    <SettingsDialog
      title={`جزئیات عملیات: ${syncHistorySubjectName(row)}`}
      size="lg"
      testId="accounting-sync-history-details"
      onClose={onClose}
      footer={<SecondaryButton label="بستن" onClick={onClose} />}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-2)' }}>
        <DetailRow label="نام" value={syncHistorySubjectName(row)} />
        <DetailRow label="نوع عملیات" value={syncHistoryKindLabel(row.kind)} />
        <DetailRow label="اتصال حسابداری" value={syncHistoryConnectionName(row)} />
        <DetailRow label="نتیجه" value={syncHistoryStateLabel(row.state)} />
        <DetailRow label="زمان عملیات" value={formatSyncHistoryTime(row.createdAt)} />
        <DetailRow label="آخرین تغییر وضعیت" value={formatSyncHistoryTime(row.updatedAt)} />
        <DetailRow label="تعداد تلاش" value={row.attempts.toLocaleString('fa-IR')} />
        <DetailRow label="کد مرجع حسابداری" value={row.referenceCode ?? 'ثبت نشده'} ltr={row.referenceCode !== null} />
      </div>

      {row.state === 'SUCCEEDED' ? (
        <InlineAlert tone="success" title="انجام شد">
          این عملیات در نرم‌افزار حسابداری با موفقیت انجام شد.
        </InlineAlert>
      ) : null}

      {failed ? (
        <InlineAlert tone={row.state === 'MANUAL_EXPORT_REQUIRED' ? 'warning' : 'danger'} title="علت خطا">
          {row.errorCode === null
            ? 'علت این خطا در سابقهٔ عملیات ثبت نشده است.'
            : toPersianAccountingMessage(
                row.errorCode,
                row.technical === null
                  ? 'برای این خطا توضیح فارسی ثبت نشده است؛ برای جزئیات با مدیر تنظیمات حسابداری تماس بگیرید.'
                  : 'برای این خطا توضیح فارسی ثبت نشده است؛ کد فنی آن در بخش اطلاعات فنی آمده است.',
              )}
        </InlineAlert>
      ) : null}

      {row.technical !== null ? (
        <Details summary="اطلاعات فنی">
          <DetailRow label="شناسه عملیات" value={row.id} ltr />
          <DetailRow label="شناسه رکورد داخلی" value={row.technical.internalEntityId ?? '—'} ltr />
          <DetailRow
            label="نسخهٔ داخلی"
            value={row.technical.internalRevision === null ? '—' : String(row.technical.internalRevision)}
            ltr
          />
          <DetailRow label="شناسه پیگیری" value={row.technical.correlationId ?? '—'} ltr />
          <DetailRow label="کد فنی خطا" value={row.errorCode ?? '—'} ltr />
          <DetailRow label="اثر انگشت درخواست" value={row.technical.payloadFingerprint ?? '—'} ltr />
          <DetailRow label="نوع و وضعیت فنی" value={`${row.kind} / ${row.state}`} ltr />
        </Details>
      ) : null}
    </SettingsDialog>
  );
};

// A read-only register: there is deliberately no create, edit, delete, retry or state
// control here. The ledger is written only by the accounting send paths on the server.
export const AccountingSyncHistoryPanel = () => {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [searchDraft, setSearchDraft] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [rows, setRows] = useState<SyncHistoryRow[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [connections, setConnections] = useState<ConnectionOption[]>([]);
  const [connectionsHasMore, setConnectionsHasMore] = useState(false);
  const [connectionSearch, setConnectionSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<SyncHistoryRow | null>(null);
  const requestSequence = useRef(0);
  const connectionSequence = useRef(0);

  const loadConnections = async (search: string) => {
    const sequence = connectionSequence.current + 1;

    connectionSequence.current = sequence;

    try {
      const response = await callAccountingSyncHistoryConnectionsNestAction({ search });

      if (sequence !== connectionSequence.current || !response.ok || response.data.success !== true) {
        return;
      }

      setConnections(parseSyncHistoryConnections(response.data.connections));
      setConnectionsHasMore(response.data.hasMore === true);
    } catch {
      // The connection filter stays as it was; the register itself is unaffected.
    }
  };

  const load = async (nextFilters: Filters, nextPage: number, nextPageSize: number) => {
    const sequence = requestSequence.current + 1;

    requestSequence.current = sequence;
    setLoading(true);

    try {
      const response = await callAccountingSyncHistoryNestAction({
        search: nextFilters.search,
        kinds: nextFilters.kind === '' ? [] : [nextFilters.kind],
        states: nextFilters.state === '' ? [] : [nextFilters.state],
        connectionId: nextFilters.connectionId,
        createdFrom: rangeStart(nextFilters.range) ?? '',
        page: nextPage,
        pageSize: nextPageSize,
      });

      if (sequence !== requestSequence.current) {
        return;
      }

      if (!response.ok || response.data.success !== true) {
        setError(syncHistoryFailureMessage(response.data));

        return;
      }

      setError(null);
      setRows(parseSyncHistoryRows(response.data.operations));
      setTotal(typeof response.data.total === 'number' ? response.data.total : null);
    } catch {
      if (sequence === requestSequence.current) {
        setError('ارتباط با سرور برقرار نشد؛ دوباره تلاش کنید.');
      }
    } finally {
      if (sequence === requestSequence.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    void load(EMPTY_FILTERS, 1, 25);
    void loadConnections('');
    // Initial read only; every later read is started by the control that changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyFilters = (next: Filters) => {
    setFilters(next);
    setPage(1);
    void load(next, 1, pageSize);
  };

  const goToPage = (nextPage: number) => {
    setPage(nextPage);
    void load(filters, nextPage, pageSize);
  };

  const filtered =
    filters.search !== '' ||
    filters.kind !== '' ||
    filters.state !== '' ||
    filters.connectionId !== '' ||
    filters.range !== 'ALL';

  return (
    <div className="sync-history-root" style={{ ...styles.root, overflowY: 'hidden' }} dir="rtl">
      <style>{`
        .sync-history-root :focus, .sync-history-root :focus-visible { outline: none !important; }
        .sync-history-root button, .sync-history-root input, .sync-history-root select { min-height: 38px; }
        .sync-history-root .acct-numbered-pagination button,
        .sync-history-root .acct-numbered-pagination input { min-height: 30px; }
        .sync-history-root > header, .sync-history-filters, .sync-history-root > .sync-history-footer { flex: 0 0 auto; }
        .sync-history-table-scroll { flex: 1 1 0; min-height: 240px; min-width: 0; overflow: auto; overscroll-behavior: contain; }
        .sync-history-filters { display: grid; grid-template-columns: minmax(220px, 2fr) repeat(4, minmax(140px, 1fr)) auto; gap: var(--t-spacing-2); align-items: end; }
        @media (max-width: 1100px) { .sync-history-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 600px) { .sync-history-filters { grid-template-columns: minmax(0, 1fr); } }
      `}</style>

      <header style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
        <h2 style={styles.title}>سوابق تبادل اطلاعات حسابداری</h2>
        <p style={styles.meta}>
          فهرست فقط‌خواندنی همهٔ ارسال‌های کالا، مشتری و سند به نرم‌افزار حسابداری؛ جدیدترین عملیات در ابتدا.
        </p>
      </header>

      <div className="sync-history-filters" role="search" aria-label="جست‌وجو و فیلتر سوابق">
        <form
          style={{ display: 'flex', gap: 'var(--t-spacing-2)', alignItems: 'flex-end', minWidth: 0 }}
          onSubmit={(event) => {
            event.preventDefault();
            applyFilters({ ...filters, search: searchDraft.trim() });
          }}
        >
          <div style={{ flex: '1 1 auto', minWidth: 0 }}>
            <SearchField
              label="جست‌وجو"
              value={searchDraft}
              placeholder="نام کالا، مشتری، شماره سند یا کد مرجع"
              onChange={setSearchDraft}
            />
          </div>
          <SecondaryButton label="جست‌وجو" onClick={() => applyFilters({ ...filters, search: searchDraft.trim() })} />
        </form>
        <label style={{ ...styles.field, minWidth: 0 }}>
          <span style={styles.label}>نوع عملیات</span>
          <select style={filterSelectStyle} value={filters.kind} onChange={(event) => applyFilters({ ...filters, kind: event.target.value })}>
            <option value="">همهٔ انواع</option>
            {Object.entries(SYNC_HISTORY_KIND_LABELS).map(([kind, label]) => (
              <option key={kind} value={kind}>{label}</option>
            ))}
          </select>
        </label>
        <label style={{ ...styles.field, minWidth: 0 }}>
          <span style={styles.label}>نتیجه</span>
          <select style={filterSelectStyle} value={filters.state} onChange={(event) => applyFilters({ ...filters, state: event.target.value })}>
            <option value="">همهٔ نتایج</option>
            {Object.entries(OPERATION_STATE_LABELS).map(([state, label]) => (
              <option key={state} value={state}>{label}</option>
            ))}
          </select>
        </label>
        <label style={{ ...styles.field, minWidth: 0 }}>
          <span style={styles.label}>اتصال حسابداری</span>
          <select style={filterSelectStyle} value={filters.connectionId} onChange={(event) => applyFilters({ ...filters, connectionId: event.target.value })}>
            <option value="">همهٔ اتصال‌ها</option>
            {connections.map((connection) => (
              <option key={connection.id} value={connection.id}>
                {connection.deleted ? `${connection.name} (غیرفعال‌شده)` : connection.name}
              </option>
            ))}
          </select>
          {connectionsHasMore ? (
            <input
              style={{ ...filterSelectStyle, marginTop: 'var(--t-spacing-1)' }}
              value={connectionSearch}
              placeholder="فهرست کامل نیست؛ نام اتصال را جست‌وجو کنید"
              aria-label="جست‌وجوی اتصال حسابداری"
              onChange={(event) => setConnectionSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void loadConnections(connectionSearch.trim());
                }
              }}
            />
          ) : null}
        </label>
        <label style={{ ...styles.field, minWidth: 0 }}>
          <span style={styles.label}>بازهٔ زمانی</span>
          <select style={filterSelectStyle} value={filters.range} onChange={(event) => applyFilters({ ...filters, range: event.target.value as DateRange })}>
            {DATE_RANGE_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </label>
        <SecondaryButton
          label="پاک کردن فیلترها"
          disabled={!filtered}
          onClick={() => {
            setSearchDraft('');
            applyFilters(EMPTY_FILTERS);
          }}
        />
      </div>

      {error !== null ? (
        <InlineAlert tone="danger" title="خواندن سوابق انجام نشد">
          {error}
        </InlineAlert>
      ) : null}

      {loading && rows.length === 0 && error === null ? (
        <StateBlock state="loading" title="در حال خواندن سوابق…" />
      ) : null}

      {!loading && rows.length === 0 && error === null ? (
        <EmptyState
          title={filtered ? 'سابقه‌ای با این فیلترها پیدا نشد' : 'هنوز تبادلی با حسابداری ثبت نشده است'}
          description={filtered ? 'فیلترها را تغییر دهید یا پاک کنید.' : 'پس از ارسال کالا، مشتری یا سند به حسابداری، سابقهٔ آن اینجا نمایش داده می‌شود.'}
        />
      ) : null}

      {rows.length > 0 ? (
        <div className="sync-history-table-scroll" aria-busy={loading ? 'true' : 'false'}>
          <NativeSettingsTable
            columns={TABLE_COLUMNS}
            aria-label="سوابق تبادل اطلاعات حسابداری"
            style={{ ...styles.table, minWidth: TABLE_MIN_WIDTH, opacity: loading ? 0.6 : 1 }}
          >
            <NativeSettingsHead>
              <NativeSettingsRow>
                <NativeSettingsHeader style={styles.cell}>نام</NativeSettingsHeader>
                <NativeSettingsHeader style={styles.cell}>نوع عملیات</NativeSettingsHeader>
                <NativeSettingsHeader style={styles.cell}>اتصال حسابداری</NativeSettingsHeader>
                <NativeSettingsHeader style={styles.cell}>نتیجه</NativeSettingsHeader>
                <NativeSettingsHeader style={styles.cell}>زمان عملیات</NativeSettingsHeader>
                <NativeSettingsHeader style={styles.cell}>تعداد تلاش</NativeSettingsHeader>
                <NativeSettingsHeader style={styles.cell}>کد مرجع حسابداری</NativeSettingsHeader>
                <NativeSettingsHeader style={styles.cell}>عملیات</NativeSettingsHeader>
              </NativeSettingsRow>
            </NativeSettingsHead>
            <NativeSettingsBody>
              {rows.map((row) => {
                const name = syncHistorySubjectName(row);

                return (
                  <NativeSettingsRow key={row.id}>
                    <NativeSettingsCell style={{ ...styles.cell, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={name}>
                      {name}
                    </NativeSettingsCell>
                    <NativeSettingsCell style={styles.cell}>{syncHistoryKindLabel(row.kind)}</NativeSettingsCell>
                    <NativeSettingsCell style={{ ...styles.cell, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={syncHistoryConnectionName(row)}>
                      {syncHistoryConnectionName(row)}
                    </NativeSettingsCell>
                    <NativeSettingsCell style={styles.cell}>
                      <Badge tone={STATE_TONES[row.state] ?? 'neutral'}>{syncHistoryStateLabel(row.state)}</Badge>
                    </NativeSettingsCell>
                    <NativeSettingsCell style={styles.cell}>{formatSyncHistoryTime(row.createdAt)}</NativeSettingsCell>
                    <NativeSettingsCell style={styles.cell}>{row.attempts.toLocaleString('fa-IR')}</NativeSettingsCell>
                    <NativeSettingsCell style={{ ...styles.cell, direction: 'ltr', textAlign: 'right', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={row.referenceCode ?? undefined}>
                      {row.referenceCode ?? '—'}
                    </NativeSettingsCell>
                    <NativeSettingsCell style={styles.cell}>
                      <SecondaryButton label="مشاهده جزئیات" size="compact" onClick={() => setDetail(row)} />
                    </NativeSettingsCell>
                  </NativeSettingsRow>
                );
              })}
            </NativeSettingsBody>
          </NativeSettingsTable>
        </div>
      ) : null}

      <div className="sync-history-footer">
        <Pager
          pageNumber={page}
          totalKnown={total}
          pageSize={pageSize}
          rowCount={rows.length}
          busy={loading}
          hasPreviousPage={page > 1}
          hasNextPage={total !== null && page * pageSize < total}
          onNext={() => goToPage(page + 1)}
          onPrevious={() => goToPage(page - 1)}
          onPageChange={goToPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
            void load(filters, 1, size);
          }}
        />
      </div>

      {detail !== null ? <SyncHistoryDetails row={detail} onClose={() => setDetail(null)} /> : null}
    </div>
  );
};
