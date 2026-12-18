import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  copyToClipboard,
  enqueueSnackbar,
  msg,
  openSidePanelPage,
  SidePanelPages,
  useLocale,
  useRecordId,
  useTranslate,
} from 'twenty-sdk/front-component';

import { AccountingCustomerLinkCard } from 'src/components/accounting/accounting-customer-link-card';
import {
  RowMenu,
  type RowMenuItem,
} from 'src/components/financial-settings/row-menu';
import {
  LedgerRegister,
  type LedgerRegisterColumn,
  type LedgerRegisterState,
} from 'src/components/shared/ledger-register';
import { runDestructiveConfirm } from 'src/components/shared/run-destructive-confirm';
import {
  QUOTATION_DRAFT_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
  QUOTATION_LIFECYCLE_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';
import {
  callAccountingDocumentAction,
  listAccountingDocuments,
  type ListAccountingDocumentsResponse,
} from 'src/data/accounting-documents-api';
import {
  formatDocumentAmount,
  formatDocumentDate,
  isPersianLocale,
} from 'src/domain/accounting-documents/document-format';
import { type AccountingDocumentSort } from 'src/domain/accounting-documents/document-query';
import {
  mapAccountingDocumentRecord,
  type AccountingDocumentRow,
} from 'src/domain/accounting-documents/document-row';
import {
  findAccountingDocumentType,
  enabledAccountingDocumentTypes,
  type AccountingDocumentTypeId,
} from 'src/domain/accounting-documents/document-types';
import { MONEY_UNIT_LABELS } from 'src/domain/money/currency';
import {
  CUSTOMER_LINK_STATUSES,
  quotationStatusMessage,
} from 'src/domain/quotation/lifecycle-actions';
import { DRAFT_QUOTATION_NUMBER_LABEL } from 'src/domain/quotation/list-display';
import {
  isQuotationStatus,
  QUOTATION_STATUSES,
  type QuotationStatus,
} from 'src/domain/quotation/status';
import { toPersianUiMessage } from 'src/domain/quotation/ui-message';
import { useObjectNameSingular } from 'src/utils/use-object-name-singular';

const MESSAGES = {
  newQuotation: msg('پیش‌فاکتور جدید'),
  refresh: msg('بارگزاری مجدد'),
  search: msg('جستجو در شماره یا مشتری'),
  status: msg('وضعیت'),
  type: msg('نوع سند'),
  allStatuses: msg('همه وضعیت‌ها'),
  allTypes: msg('همه انواع'),
  number: msg('شماره سند'),
  issueDate: msg('تاریخ صدور'),
  expiryDate: msg('تاریخ اعتبار'),
  amount: msg('مبلغ کل'),
  currency: msg('ارز'),
  issuer: msg('صادرکننده'),
  resultCount: msg('{total} سند'),
  actions: msg('عملیات'),
  pageSize: msg('تعداد در صفحه'),
  authorityLoading: msg('در حال بررسی دسترسی…'),
  loading: msg('در حال بارگذاری اسناد…'),
  retry: msg('تلاش مجدد'),
  errorBody: msg('فهرست اسناد حسابداری خوانده نشد.'),
  missingContext: msg('رکورد مشتری برای نمایش اسناد مشخص نیست.'),
  emptyTitle: msg('هنوز سند حسابداری ثبت نشده است.'),
  emptyBody: msg('با ایجاد پیش‌فاکتور جدید، اولین سند این مشتری ساخته می‌شود.'),
  noMatchTitle: msg('سندی با این فیلترها پیدا نشد.'),
  noMatchBody: msg('عبارت جستجو یا فیلترها را تغییر دهید.'),
  clearFilters: msg('پاک کردن فیلترها'),
  previous: msg('قبلی'),
  next: msg('بعدی'),
  pageOf: msg('صفحه {page} از {pageCount}'),
  rowActions: msg('عملیات سند'),
  view: msg('مشاهده'),
  edit: msg('ویرایش'),
  send: msg('ارسال'),
  downloadPdf: msg('دانلود PDF'),
  customerLink: msg('لینک مشتری'),
  copyLink: msg('کپی لینک'),
  changeStatus: msg('تغییر وضعیت'),
  cancel: msg('لغو'),
  viewHistory: msg('تاریخچه'),
  editBlocked: msg('وضعیت فعلی اجازه ویرایش محتوا نمی‌دهد.'),
  sendBlocked: msg('ارسال از این وضعیت مجاز نیست.'),
  linkBlocked: msg('در این وضعیت لینک مشتری صادر نمی‌شود.'),
  copyLinkBlocked: msg('ابتدا لینک مشتری را صادر کنید.'),
  changeStatusBlocked: msg('وضعیت فعلی اجازه تغییر ندارد.'),
  cancelBlocked: msg('لغو از این وضعیت مجاز نیست.'),

  actionFailed: msg('عملیات انجام نشد.'),
  networkFailed: msg('ارتباط با سرور برقرار نشد.'),
  sendSuccess: msg('ارسال ثبت شد.'),
  transitionSuccess: msg('وضعیت به‌روز شد.'),
  pdfSuccess: msg('PDF آماده شد.'),
  linkIssued: msg('لینک مشتری صادر و کپی شد.'),
  linkCopied: msg('لینک کپی شد.'),
  cancelTitle: msg('لغو پیش‌فاکتور'),
  cancelSubtitle: msg('پیش‌فاکتور {number} لغو شود؟'),
  cancelConfirm: msg('لغو پیش‌فاکتور'),
  cancelSuccess: msg('پیش‌فاکتور لغو شد.'),
  editDraftTitle: msg('ویرایش پیش‌نویس'),
  missingCustomer: msg('برای ساخت پیش‌فاکتور، ابتدا مشتری را باز کنید.'),
};

const CSS = `
.ad-root { position: relative; display: flex; flex-direction: column; gap: 14px; }
/* The tab already titles this surface, so the action row is the whole header. */
.ad-header { display: flex; align-items: center; justify-content: flex-end; }
.ad-actions { display: inline-flex; align-items: center; gap: 8px; flex-wrap: nowrap; }
.ad-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 12px; border-radius: 6px; border: 1px solid transparent; font: inherit; font-size: 13px; font-weight: 600; white-space: nowrap; cursor: pointer; transition: background 0.15s ease, transform 0.1s ease; }
.ad-btn:active { transform: scale(0.98); }
.ad-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.ad-btn:focus-visible { outline: 2px solid var(--t-color-blue9); outline-offset: 2px; }
.ad-btn-primary { background: var(--t-color-blue9); color: var(--t-color-gray1); }
.ad-btn-primary:hover:not(:disabled) { background: var(--t-color-blue10); }
.ad-btn-ghost { background: var(--t-color-gray1); border-color: var(--t-color-gray6); color: var(--t-color-gray12); }
.ad-btn-ghost:hover:not(:disabled) { background: var(--t-color-gray4); }
.ad-banner { display: flex; align-items: flex-start; gap: 8px; padding: 11px 14px; background: var(--t-color-orange3); border: 1px solid var(--t-color-orange5); border-radius: 8px; font-size: 12.5px; line-height: 1.7; color: var(--t-color-orange11); }
/* One row at every width: the search shrinks, the two selects stay legible. */
.ad-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: nowrap; padding: 10px 12px; box-sizing: border-box; min-width: 0; }
.ad-search { flex: 1 1 auto; min-width: 64px; height: 34px; padding: 0 10px; border: 1px solid var(--t-color-gray5); border-radius: 6px; background: var(--t-color-gray1); color: var(--t-color-gray12); font: inherit; font-size: 13px; }
.ad-select { flex: 0 0 auto; max-width: 132px; height: 34px; padding: 0 8px; border: 1px solid var(--t-color-gray5); border-radius: 6px; background: var(--t-color-gray1); color: var(--t-color-gray12); font: inherit; font-size: 13px; }
.ad-search:focus-visible, .ad-select:focus-visible { outline: 2px solid var(--t-color-blue9); outline-offset: 2px; }
/* A mouse press must not leave a ring behind; a Tab press still must, so the
   component tracks which one put focus there instead of disabling outlines. */
.ad-modal[data-modality="pointer"] .ad-btn:focus,
.ad-modal[data-modality="pointer"] .ad-search:focus,
.ad-modal[data-modality="pointer"] .ad-select:focus,
.ad-modal[data-modality="pointer"] .ad-sort:focus,
.ad-modal[data-modality="pointer"] .ad-number-btn:focus { outline: none; }
/* Keep the regular table clipped, but allow its existing RowMenu to escape
   the register while open. The sticky header still uses the page scroll. */
.ad-register { border: 1px solid var(--t-color-gray5); border-radius: 8px; background: var(--t-color-gray1); overflow: clip; }
.ad-register:has(.fs-menu-root.is-open) { overflow: visible; }
.ad-head { border-start-start-radius: 7px; border-start-end-radius: 7px; }
.ad-head, .ad-row { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.2fr) 64px minmax(0, 1fr) minmax(0, 1fr) 64px; gap: 10px; align-items: center; }
.ad-head { position: sticky; top: 0; z-index: 2; padding: 9px 14px; border-bottom: 1px solid var(--t-color-gray4); background: var(--t-color-gray2); font-size: 11.5px; font-weight: 600; color: var(--t-color-gray11); }
.ad-row { padding: 12px 14px; border-bottom: 1px solid var(--t-color-gray4); transition: background 0.15s ease; }
.ad-row:last-child { border-bottom: 0; }
.ad-row:hover { background: var(--t-color-gray2); }
.ad-cell { min-width: 0; font-size: 13px; color: var(--t-color-gray12); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ad-number { font-weight: 600; }
.ad-number-btn { display: inline-block; max-width: 100%; margin: 0; padding: 0; border: 0; background: transparent; font: inherit; font-weight: 600; color: var(--t-color-blue9); text-align: start; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: ltr; unicode-bidi: isolate; }
.ad-number-btn:hover { text-decoration: underline; }
.ad-number-btn:focus-visible { outline: 2px solid var(--t-color-blue9); outline-offset: 2px; border-radius: 3px; }
.ad-number-empty { color: var(--t-color-gray9); font-weight: 500; }
.ad-amount { font-variant-numeric: tabular-nums; text-align: start; }
.ad-status { display: inline-flex; align-items: center; border-radius: 999px; padding: 2px 9px; font-size: 11.5px; font-weight: 600; background: var(--t-color-gray3); color: var(--t-color-gray11); }
.ad-status-sent { background: var(--t-color-blue9); color: var(--t-color-gray1); }
.ad-status-pending_internal_approval, .ad-status-ready_to_send { background: var(--t-color-orange3); color: var(--t-color-orange11); }
.ad-status-customer_accepted, .ad-status-converted { background: var(--t-color-turquoise3); color: var(--t-color-turquoise12); }
.ad-status-customer_rejected, .ad-status-expired, .ad-status-cancelled { background: var(--t-color-red3); color: var(--t-color-red11); }
.ad-sort { display: inline-flex; align-items: center; gap: 4px; border: 0; background: transparent; padding: 0; color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
.ad-sort:focus-visible { outline: 2px solid var(--t-color-blue9); outline-offset: 2px; border-radius: 3px; }
.ad-actions-head { text-align: center; }
.ad-actions-cell { display: inline-flex; justify-content: center; overflow: visible; }
/* Lift the entire grid item, not just the nested menu: a child cannot escape
   a lower stacking context or an ancestor's overflow clip. */
.ad-actions-cell:has(.fs-menu-root.is-open) { position: relative; z-index: 40; }
.ad-root .fs-menu-root.is-open { position: relative; z-index: 40; }
.ad-root .fs-menu { max-width: calc(100vw - 24px); max-height: min(65vh, 440px); overflow-y: auto; overscroll-behavior: contain; }
.ad-footer { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 10px 12px 12px; box-sizing: border-box; }
.ad-count { font-size: 12px; color: var(--t-color-gray11); font-variant-numeric: tabular-nums; }
.ad-pagination { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; font-size: 12.5px; color: var(--t-color-gray11); }
.ad-page-size { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--t-color-gray11); }
.ad-page-size .ad-select { max-width: 84px; }
.ad-empty { border: 1px solid var(--t-color-gray5); border-radius: 8px; background: var(--t-color-gray1); padding: 48px 24px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.ad-empty-ic { width: 46px; height: 46px; border-radius: 12px; background: var(--t-color-gray4); display: flex; align-items: center; justify-content: center; color: var(--t-color-gray11); margin-bottom: 4px; }
.ad-empty-ic svg { width: 22px; height: 22px; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.ad-empty h3 { margin: 0; font-size: 16px; font-weight: 600; color: var(--t-color-gray12); }
.ad-empty p { margin: 0; font-size: 13.5px; color: var(--t-color-gray11); max-width: 420px; line-height: 1.7; }
.ad-err { display: flex; align-items: flex-start; gap: 10px; padding: 13px 16px; background: var(--t-background-danger); border: 1px solid var(--t-color-red5); border-radius: 8px; font-size: 13.5px; color: var(--t-color-red12); line-height: 1.6; }
.ad-err svg { width: 16px; height: 16px; stroke: var(--t-color-red11); fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; margin-top: 3px; flex: none; }
.ad-err-body { flex: 1; min-width: 0; }
.ad-skel-note { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--t-color-gray11); }
.ad-skel-note svg { width: 15px; height: 15px; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; animation: ad-spin 1s linear infinite; }
@keyframes ad-spin { to { transform: rotate(360deg); } }
.ad-skel-row { display: grid; grid-template-columns: 1fr 1fr 1fr 1fr 1.1fr 0.5fr 1fr 1fr 32px; gap: 12px; align-items: center; padding: 16px 14px; border-bottom: 1px solid var(--t-color-gray4); }
.ad-skel-row:last-child { border-bottom: 0; }
.ad-skel { background: var(--t-color-gray4); border-radius: 6px; height: 14px; animation: ad-pulse 1.2s ease-in-out infinite alternate; }
@keyframes ad-pulse { from { opacity: 1; } to { opacity: 0.45; } }
.ad-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-width: 560px) {
  .ad-toolbar { flex-wrap: wrap; }
  .ad-search { flex: 1 1 100%; }
  .ad-toolbar .ad-select { flex: 1 1 0; max-width: none; min-width: 0; }
}
@media (max-width: 900px) {
  .ad-head { display: none; }
  .ad-row { grid-template-columns: 1fr auto; gap: 6px 10px; align-items: start; padding: 12px; }
  .ad-cell { white-space: normal; overflow: visible; }
  .ad-actions-cell { grid-column: 2; grid-row: 1; justify-self: center; }
  .ad-skel-row { grid-template-columns: 1fr 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .ad-skel, .ad-skel-note svg { animation: none !important; }
}
`;

const PAGE_SIZE = 8;
const ROW_PAGE_SIZES = [8, 20, 50] as const;

type LoadState =
  | { kind: 'LOADING' }
  | { kind: 'MISSING_CONTEXT' }
  | { kind: 'ERROR' }
  | {
      kind: 'READY';
      queryKey: string;
      response: ListAccountingDocumentsResponse;
    };

// What the server says this caller may do with one quotation. Fetched per row
// on first menu open, because the list route returns rows without permissions
// and offering an action from status alone would promise something the server
// then refuses.
type RowAuthority = {
  heldPermissions: readonly string[];
  contentEditable: boolean;
  enabledTargets: ReadonlySet<string>;
};

const readStringArray = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];

// The route answers `{ success, lifecycle }`; accepting either the wrapper or the
// payload keeps this reader correct without depending on the envelope shape.
const parseRowAuthority = (
  data: Record<string, unknown>,
): RowAuthority | null => {
  const snapshot =
    data.lifecycle !== null && typeof data.lifecycle === 'object'
      ? (data.lifecycle as Record<string, unknown>)
      : data;

  if (typeof snapshot.contentEditable !== 'boolean') {
    return null;
  }

  const enabledTargets = new Set<string>();

  for (const action of Array.isArray(snapshot.actions)
    ? snapshot.actions
    : []) {
    if (action === null || typeof action !== 'object') {
      continue;
    }

    const record = action as Record<string, unknown>;

    if (record.enabled === true && typeof record.toStatus === 'string') {
      enabledTargets.add(record.toStatus);
    }
  }

  return {
    heldPermissions: readStringArray(snapshot.heldPermissions),
    contentEditable: snapshot.contentEditable,
    enabledTargets,
  };
};

const RefreshIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M23 4v6h-6" />
    <path d="M1 20v-6h6" />
    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10" />
    <path d="M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
  </svg>
);

const PlusIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const AlertIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </svg>
);

const InboxIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M22 12h-6l-2 3h-4l-2-3H2" />
    <path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
  </svg>
);

export const AccountingDocuments = () => {
  const recordId = useRecordId();
  const objectName = useObjectNameSingular();
  const locale = useLocale();
  const { t } = useTranslate();
  const direction = isPersianLocale(locale) ? 'rtl' : 'ltr';

  const [loadedState, setState] = useState<LoadState>({ kind: 'LOADING' });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<QuotationStatus | 'ALL'>(
    'ALL',
  );
  const [typeFilter, setTypeFilter] = useState<
    AccountingDocumentTypeId | 'ALL'
  >('ALL');
  const [sort, setSort] = useState<AccountingDocumentSort>('DATE_DESC');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZE);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [issuedLinks, setIssuedLinks] = useState<Record<string, string>>({});
  const [authority, setAuthority] = useState<Record<string, RowAuthority>>({});
  const requestEpoch = useRef(0);
  const queryKey = JSON.stringify([
    objectName,
    recordId,
    search,
    statusFilter,
    typeFilter,
    sort,
    page,
    pageSize,
  ]);
  const activeQuery = useRef(queryKey);
  // A previous customer's response must not render even for one frame.
  const state: LoadState =
    loadedState.kind === 'READY' && loadedState.queryKey !== queryKey
      ? { kind: 'LOADING' }
      : loadedState;

  const load = useCallback(async () => {
    if (activeQuery.current !== queryKey) return;
    const epoch = ++requestEpoch.current;
    if (
      recordId === null ||
      (objectName !== 'person' && objectName !== 'company')
    ) {
      setState({ kind: 'MISSING_CONTEXT' });
      return;
    }

    setState({ kind: 'LOADING' });

    const response = await listAccountingDocuments({
      ...(objectName === 'person'
        ? { personId: recordId }
        : { companyId: recordId }),
      search,
      status: statusFilter,
      type: typeFilter,
      sort,
      page,
      pageSize,
    });

    if (epoch === requestEpoch.current && activeQuery.current === queryKey) {
      setState({ kind: 'READY', queryKey, response });
    }
  }, [
    recordId,
    objectName,
    search,
    statusFilter,
    typeFilter,
    sort,
    page,
    pageSize,
    queryKey,
  ]);

  useEffect(() => {
    activeQuery.current = queryKey;
    // Debounce filter/search changes and invalidate obsolete responses.
    const timer = setTimeout(() => {
      void load();
    }, 200);
    return () => {
      clearTimeout(timer);
      requestEpoch.current += 1;
    };
  }, [load, queryKey]);

  // Mouse focus and keyboard focus are styled differently, so the register marks
  // which one moved focus. This is state, not an imperative attribute write: the
  // host bridge renders the component from state, and React re-applies any JSX
  // attribute on every render, so only state survives a re-render. These are
  // bubbling handlers on purpose; a capture handler on this wrapper never runs
  // inside the front-component host.
  const [modality, setModality] = useState<'pointer' | 'keyboard'>('keyboard');

  useEffect(() => {
    setOpenMenuId(null);
    setIssuedLinks({});
    setAuthority({});
    setPage(1);
  }, [recordId, objectName]);

  // A page size is part of the query, so changing it invalidates the page number.
  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, typeFilter, sort, pageSize]);

  const rawRows = useMemo<AccountingDocumentRow[]>(() => {
    if (state.kind !== 'READY') {
      return [];
    }

    if (state.response.status === 'success') {
      return (state.response.data ?? []).flatMap((value) => {
        const row = mapAccountingDocumentRecord(value);

        return row === null ? [] : [row];
      });
    }

    return [];
  }, [state]);

  // The API owns the filtered count and the page boundary. Never page its page again.
  const result =
    state.kind === 'READY' && state.response.status === 'success'
      ? {
          rows: rawRows,
          total: state.response.total,
          page: state.response.page,
          pageCount: state.response.pageCount,
        }
      : { rows: [], total: 0, page: 1, pageCount: 1 };

  const isLoading = state.kind === 'LOADING';
  const isError =
    state.kind === 'MISSING_CONTEXT' ||
    state.kind === 'ERROR' ||
    (state.kind === 'READY' && state.response.status === 'error');
  const registerState: LedgerRegisterState = isLoading
    ? 'loading'
    : isError
      ? 'error'
      : result.rows.length === 0
        ? 'empty'
        : 'ready';

  const errorMessage =
    state.kind === 'MISSING_CONTEXT'
      ? t(MESSAGES.missingContext)
      : t(MESSAGES.errorBody);

  const statusLabel = (status: QuotationStatus): string =>
    t(msg(quotationStatusMessage(status)));

  const typeLabel = (typeId: AccountingDocumentTypeId): string => {
    const type = findAccountingDocumentType(typeId);

    return type === undefined ? typeId : t(msg(type.labelMessage));
  };

  // The stored unit is the code; people read a name. IRR is the only unit this
  // app stores, so it is the only one with authored copy.
  const currencyLabel = (currencyCode: string): string => {
    const code = currencyCode.trim().toUpperCase();

    if (!isPersianLocale(locale) || code === '') {
      return code === '' ? 'IRR' : code;
    }

    return code === 'IRR' ? MONEY_UNIT_LABELS.IRR : code;
  };

  const numberLabel = (row: AccountingDocumentRow): string =>
    row.number.trim() === ''
      ? t(msg(DRAFT_QUOTATION_NUMBER_LABEL))
      : row.number;

  const loadAuthority = async (row: AccountingDocumentRow) => {
    if (authority[row.id] !== undefined) {
      return;
    }

    try {
      const outcome = await callAccountingDocumentAction('get-lifecycle', {
        quotationId: row.id,
      });
      const parsed = outcome.ok ? parseRowAuthority(outcome.data) : null;

      if (parsed !== null) {
        setAuthority((current) => ({ ...current, [row.id]: parsed }));
      }
    } catch {
      // A refused probe leaves this row's actions off rather than guessing them
      // from status, which is exactly the promise this fetch exists to avoid.
    }
  };

  const forgetAuthority = (recordId: string) => {
    setAuthority((current) => {
      const next = { ...current };

      delete next[recordId];

      return next;
    });
  };

  const openRowMenu = (row: AccountingDocumentRow, next: boolean) => {
    if (!next) {
      // The close is queued for the next task: the row menu already defers its own
      // outside dismissal, and a menu that has moved to another row is left alone.
      setTimeout(() => {
        setOpenMenuId((current) => (current === row.id ? null : current));
      }, 0);

      return;
    }

    setOpenMenuId(row.id);
    void loadAuthority(row);
  };

  const notifyError = async (message: string | undefined) => {
    await enqueueSnackbar({
      message: toPersianUiMessage(message, t(MESSAGES.actionFailed)),
      variant: 'error',
    });
  };

  const openNewQuotation = async () => {
    if (
      recordId === null ||
      (objectName !== 'person' && objectName !== 'company')
    ) {
      await enqueueSnackbar({
        message: t(MESSAGES.missingCustomer),
        variant: 'error',
      });
      return;
    }

    try {
      await openSidePanelPage({
        page: SidePanelPages.ViewFrontComponent,
        frontComponentId: QUOTATION_DRAFT_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
        recordId,
        objectNameSingular: objectName,
        pageTitle: t(MESSAGES.newQuotation),
        pageIcon: 'IconFileInvoice',
      });
    } catch {
      await enqueueSnackbar({
        message: t(MESSAGES.networkFailed),
        variant: 'error',
      });
    }
  };

  const openDraftForRecord = async (row: AccountingDocumentRow) => {
    if (row.isFixture) {
      return;
    }

    try {
      await openSidePanelPage({
        page: SidePanelPages.ViewFrontComponent,
        frontComponentId: QUOTATION_DRAFT_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
        recordId: row.id,
        objectNameSingular: 'quotation',
        pageTitle: t(MESSAGES.editDraftTitle),
        pageIcon: 'IconPencil',
      });
    } catch {
      await enqueueSnackbar({
        message: t(MESSAGES.networkFailed),
        variant: 'error',
      });
    }
  };

  const openRecord = async (row: AccountingDocumentRow, tab?: string) => {
    if (row.isFixture) {
      return;
    }

    try {
      await openSidePanelPage({
        page: SidePanelPages.ViewRecord,
        objectNameSingular: 'quotation',
        recordId: row.id,
        ...(tab === undefined ? {} : { tab }),
      });
    } catch {
      await enqueueSnackbar({
        message: t(MESSAGES.networkFailed),
        variant: 'error',
      });
    }
  };

  const runRouteAction = async (
    row: AccountingDocumentRow,
    action: string,
    payload: Record<string, unknown>,
    successMessage: string,
  ) => {
    if (row.isFixture || busyRowId !== null) {
      return;
    }

    setBusyRowId(row.id);

    try {
      const outcome = await callAccountingDocumentAction(action, {
        quotationId: row.id,
        ...payload,
      });

      if (
        !outcome.ok ||
        (action === 'generate-pdf' && outcome.data.downloadedOnHost !== true)
      ) {
        await notifyError(outcome.ok ? undefined : outcome.message);
        if (action === 'transition' && outcome.data.code === 'ISSUER_REQUIRED' && row.status === 'PENDING_INTERNAL_APPROVAL') {
          await openDraftForRecord(row);
        }
        return;
      }

      await enqueueSnackbar({
        message: successMessage,
        variant: 'success',
      });

      if (action !== 'generate-pdf') {
        // The status moved, so the permission set for this row is stale.
        forgetAuthority(row.id);
        await load();
      }
    } catch {
      await enqueueSnackbar({
        message: t(MESSAGES.networkFailed),
        variant: 'error',
      });
    } finally {
      setBusyRowId(null);
    }
  };

  const runTransition = async (
    row: AccountingDocumentRow,
    toStatus: QuotationStatus,
    successMessage: string,
  ) => {
    await runRouteAction(
      row,
      'transition',
      {
        toStatus,
        ...(row.version === null ? {} : { version: row.version }),
      },
      successMessage,
    );
  };

  const issueLink = async (row: AccountingDocumentRow) => {
    if (row.isFixture || busyRowId !== null) {
      return;
    }

    setBusyRowId(row.id);

    try {
      const outcome = await callAccountingDocumentAction(
        'create-customer-link',
        { quotationId: row.id, ttlHours: 168 },
      );

      if (!outcome.ok) {
        await notifyError(outcome.message);
        return;
      }

      const viewUrl =
        typeof outcome.data.viewUrl === 'string' ? outcome.data.viewUrl : '';
      const linkId =
        typeof outcome.data.linkId === 'string' ? outcome.data.linkId : '';

      if (viewUrl === '' || linkId === '') {
        await enqueueSnackbar({
          message: t(MESSAGES.actionFailed),
          variant: 'error',
        });
        return;
      }

      setIssuedLinks((current) => ({ ...current, [row.id]: viewUrl }));
      await copyToClipboard(viewUrl);
      await enqueueSnackbar({
        message: t(MESSAGES.linkIssued),
        variant: 'success',
      });
    } catch {
      await enqueueSnackbar({
        message: t(MESSAGES.networkFailed),
        variant: 'error',
      });
    } finally {
      setBusyRowId(null);
    }
  };

  const copyIssuedLink = async (row: AccountingDocumentRow) => {
    const link = issuedLinks[row.id];

    if (link === undefined) {
      return;
    }

    await copyToClipboard(link);
    await enqueueSnackbar({
      message: t(MESSAGES.linkCopied),
      variant: 'success',
    });
  };

  const cancelDocument = async (row: AccountingDocumentRow) => {
    if (row.isFixture) {
      return;
    }

    await runDestructiveConfirm(
      {
        title: t(MESSAGES.cancelTitle),
        subtitle: t(MESSAGES.cancelSubtitle, { number: row.number }),
        confirmButtonText: t(MESSAGES.cancelConfirm),
      },
      async () => {
        await runTransition(row, 'CANCELLED', t(MESSAGES.cancelSuccess));
      },
    );
  };

  // Reuse the real quotation lifecycle/channel picker. A SENT transition is
  // only an internal record of sending, never a provider delivery.
  const openQuotationSend = async (row: AccountingDocumentRow) => {
    if (row.isFixture) return;
    try {
      await openSidePanelPage({
        page: SidePanelPages.ViewFrontComponent,
        frontComponentId:
          QUOTATION_LIFECYCLE_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
        recordId: row.id,
        objectNameSingular: 'quotation',
        pageTitle: t(MESSAGES.send),
        pageIcon: 'IconFileInvoice',
      });
    } catch {
      await notifyError(undefined);
    }
  };

  const buildMenuItems = (row: AccountingDocumentRow): RowMenuItem[] => {
    const snapshot = authority[row.id];

    // Until the server says what this caller may do, offering nothing is the
    // only honest menu: a status-derived list can promise a refused action.
    if (snapshot === undefined) {
      return [
        {
          id: 'authority-pending',
          label: t(MESSAGES.authorityLoading),
          disabled: true,
          onSelect: () => undefined,
        },
      ];
    }

    const holds = (permission: string): boolean =>
      snapshot.heldPermissions.includes(permission);
    const blocked = (
      allowed: boolean,
      reason: string,
    ): { disabled: boolean; disabledReason?: string } =>
      allowed
        ? { disabled: false }
        : { disabled: true, disabledReason: reason };

    const items: RowMenuItem[] = [
      {
        id: 'view',
        label: t(MESSAGES.view),
        onSelect: () => void openRecord(row),
      },
      {
        id: 'edit',
        label: t(MESSAGES.edit),
        ...blocked(snapshot.contentEditable, t(MESSAGES.editBlocked)),
        onSelect: () => void openDraftForRecord(row),
      },
      {
        id: 'send',
        label: t(MESSAGES.send),
        ...blocked(
          CUSTOMER_LINK_STATUSES.has(row.status) && holds('quotation.send'),
          t(MESSAGES.sendBlocked),
        ),
        onSelect: () => void openQuotationSend(row),
      },
      {
        id: 'pdf',
        label: t(MESSAGES.downloadPdf),
        onSelect: () =>
          void runRouteAction(row, 'generate-pdf', {}, t(MESSAGES.pdfSuccess)),
      },
      {
        id: 'link',
        label: t(MESSAGES.customerLink),
        ...blocked(
          CUSTOMER_LINK_STATUSES.has(row.status) && holds('quotation.send'),
          t(MESSAGES.linkBlocked),
        ),
        onSelect: () => void issueLink(row),
      },
      {
        id: 'copy-link',
        label: t(MESSAGES.copyLink),
        ...blocked(
          issuedLinks[row.id] !== undefined,
          t(MESSAGES.copyLinkBlocked),
        ),
        onSelect: () => void copyIssuedLink(row),
      },
    ];

    // The server lists one entry per transition it will accept from this caller,
    // so an entry's presence is already its permission.
    const targets = [...snapshot.enabledTargets].filter(
      (target): target is QuotationStatus =>
        target !== 'CANCELLED' && isQuotationStatus(target),
    );

    if (targets.length === 0) {
      items.push({
        id: 'change-status',
        label: t(MESSAGES.changeStatus),
        ...blocked(false, t(MESSAGES.changeStatusBlocked)),
        onSelect: () => undefined,
      });
    } else {
      for (const target of targets) {
        items.push({
          id: `change-status-${target}`,
          label: `${t(MESSAGES.changeStatus)}: ${statusLabel(target)}`,
          onSelect: () =>
            void runTransition(row, target, t(MESSAGES.transitionSuccess)),
        });
      }
    }

    items.push(
      {
        id: 'cancel',
        label: t(MESSAGES.cancel),
        danger: true,
        ...blocked(
          snapshot.enabledTargets.has('CANCELLED'),
          t(MESSAGES.cancelBlocked),
        ),
        onSelect: () => void cancelDocument(row),
      },
      {
        id: 'history',
        label: t(MESSAGES.viewHistory),
        onSelect: () => void openRecord(row, 'timeline'),
      },
    );

    return items;
  };

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setTypeFilter('ALL');
    setSort('DATE_DESC');
    setPage(1);
  };

  const sortIndicator = (prefix: 'DATE' | 'AMOUNT'): string =>
    sort.startsWith(prefix) ? (sort.endsWith('_ASC') ? '↑' : '↓') : '';

  const dateHeader = (
    <button
      type="button"
      className="ad-sort"
      onClick={() =>
        setSort((current) =>
          current === 'DATE_DESC' ? 'DATE_ASC' : 'DATE_DESC',
        )
      }
      aria-label={t(MESSAGES.issueDate)}
    >
      {t(MESSAGES.issueDate)}
      <span aria-hidden="true">{sortIndicator('DATE')}</span>
    </button>
  );

  const amountHeader = (
    <button
      type="button"
      className="ad-sort"
      onClick={() =>
        setSort((current) =>
          current === 'AMOUNT_DESC' ? 'AMOUNT_ASC' : 'AMOUNT_DESC',
        )
      }
      aria-label={t(MESSAGES.amount)}
    >
      {t(MESSAGES.amount)}
      <span aria-hidden="true">{sortIndicator('AMOUNT')}</span>
    </button>
  );

  const columns: LedgerRegisterColumn[] = [
    { key: 'number', header: t(MESSAGES.number) },
    { key: 'type', header: t(MESSAGES.type) },
    { key: 'issueDate', header: dateHeader },
    { key: 'expiryDate', header: t(MESSAGES.expiryDate) },
    { key: 'amount', header: amountHeader, className: 'ad-amount' },
    { key: 'currency', header: t(MESSAGES.currency) },
    { key: 'status', header: t(MESSAGES.status) },
    { key: 'issuer', header: t(MESSAGES.issuer) },
    {
      key: 'actions',
      header: t(MESSAGES.actions),
      className: 'ad-actions-head',
    },
  ];

  const header = (
    <div className="ad-header">
      <div className="ad-actions">
        <button
          type="button"
          className="ad-btn ad-btn-ghost"
          onClick={() => void load()}
          disabled={isLoading}
        >
          <RefreshIcon />
          {t(MESSAGES.refresh)}
        </button>
        <button
          type="button"
          className="ad-btn ad-btn-primary"
          onClick={() => void openNewQuotation()}
        >
          <PlusIcon />
          {t(MESSAGES.newQuotation)}
        </button>
      </div>
    </div>
  );

  const toolbar = (
    <div className="ad-toolbar">
      <input
        type="search"
        className="ad-search"
        value={search}
        placeholder={t(MESSAGES.search)}
        aria-label={t(MESSAGES.search)}
        onChange={(event) => setSearch(event.target.value)}
      />
      <select
        className="ad-select"
        value={statusFilter}
        aria-label={t(MESSAGES.status)}
        onChange={(event) =>
          setStatusFilter(event.target.value as QuotationStatus | 'ALL')
        }
      >
        <option value="ALL">{t(MESSAGES.allStatuses)}</option>
        {QUOTATION_STATUSES.map((status) => (
          <option key={status} value={status}>
            {statusLabel(status)}
          </option>
        ))}
      </select>
      <select
        className="ad-select"
        value={typeFilter}
        aria-label={t(MESSAGES.type)}
        onChange={(event) =>
          setTypeFilter(event.target.value as AccountingDocumentTypeId | 'ALL')
        }
      >
        <option value="ALL">{t(MESSAGES.allTypes)}</option>
        {enabledAccountingDocumentTypes().map((type) => (
          <option key={type.id} value={type.id}>
            {t(msg(type.labelMessage))}
          </option>
        ))}
      </select>
    </div>
  );

  const loadingBlock = (
    <>
      <div className="ad-skel-note">
        <RefreshIcon />
        {t(MESSAGES.loading)}
      </div>
      <div className="ad-register" aria-busy="true">
        <span className="ad-sr">{t(MESSAGES.loading)}</span>
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="ad-skel-row">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((cell) => (
              <div key={cell} className="ad-skel" />
            ))}
            <div className="ad-skel" style={{ width: 26 }} />
          </div>
        ))}
      </div>
    </>
  );

  const errorBlock = (
    <div className="ad-err" role="alert">
      <AlertIcon />
      <div className="ad-err-body">{errorMessage}</div>
      <button
        type="button"
        className="ad-btn ad-btn-ghost"
        onClick={() => void load()}
      >
        {t(MESSAGES.retry)}
      </button>
    </div>
  );

  const noDocuments =
    rawRows.length === 0 &&
    search.trim() === '' &&
    statusFilter === 'ALL' &&
    typeFilter === 'ALL';
  const emptyBlock = (
    <div className="ad-empty">
      <div className="ad-empty-ic">
        <InboxIcon />
      </div>
      <h3>{noDocuments ? t(MESSAGES.emptyTitle) : t(MESSAGES.noMatchTitle)}</h3>
      <p>{noDocuments ? t(MESSAGES.emptyBody) : t(MESSAGES.noMatchBody)}</p>
      {noDocuments ? (
        <button
          type="button"
          className="ad-btn ad-btn-primary"
          onClick={() => void openNewQuotation()}
        >
          <PlusIcon />
          {t(MESSAGES.newQuotation)}
        </button>
      ) : (
        <button
          type="button"
          className="ad-btn ad-btn-ghost"
          onClick={clearFilters}
        >
          {t(MESSAGES.clearFilters)}
        </button>
      )}
    </div>
  );

  const footer =
    registerState === 'ready' ? (
      <div className="ad-footer">
        <div className="ad-count">
          {t(MESSAGES.resultCount, { total: result.total })}
        </div>
        <div className="ad-pagination">
          <label className="ad-page-size">
            <span>{t(MESSAGES.pageSize)}</span>
            <select
              className="ad-select"
              value={String(pageSize)}
              aria-label={t(MESSAGES.pageSize)}
              onChange={(event) => setPageSize(Number(event.target.value))}
            >
              {ROW_PAGE_SIZES.map((size) => (
                <option key={size} value={String(size)}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="ad-btn ad-btn-ghost"
            disabled={result.page <= 1}
            onClick={() => setPage(Math.max(1, result.page - 1))}
          >
            {t(MESSAGES.previous)}
          </button>
          <span>
            {t(MESSAGES.pageOf, {
              page: result.page,
              pageCount: result.pageCount,
            })}
          </span>
          <button
            type="button"
            className="ad-btn ad-btn-ghost"
            disabled={result.page >= result.pageCount}
            onClick={() => setPage(Math.min(result.pageCount, result.page + 1))}
          >
            {t(MESSAGES.next)}
          </button>
        </div>
      </div>
    ) : null;

  return (
    <div
      className="ad-modal"
      data-modality={modality}
      onPointerDown={() => setModality('pointer')}
      onMouseDown={() => setModality('pointer')}
      onClick={() => setModality('pointer')}
      onKeyDown={(event) => {
        // Only Tab is keyboard navigation here. Letting any key count would put
        // the ring back on every keystroke typed into the search box.
        if (event.key === 'Tab') {
          setModality('keyboard');
        }
      }}
    >
      {recordId !== null && (objectName === 'person' || objectName === 'company') ? (
        <AccountingCustomerLinkCard
          partyType={objectName === 'person' ? 'PERSON' : 'COMPANY'}
          internalPartyId={recordId}
        />
      ) : null}
      <LedgerRegister
        classPrefix="ad"
        direction={direction}
        css={CSS}
        columns={columns}
        state={registerState}
        header={header}
        toolbar={toolbar}
        footer={footer}
        loading={loadingBlock}
        error={errorBlock}
        empty={emptyBlock}
        headAriaHidden={false}
      >
        {result.rows.map((row) => (
          <div key={row.id} className="ad-row" data-record-id={row.id}>
            <div className="ad-cell ad-number">
              {row.number.trim() === '' ? (
                <span className="ad-number-empty">{numberLabel(row)}</span>
              ) : (
                <button
                  type="button"
                  className="ad-number-btn"
                  title={numberLabel(row)}
                  onClick={() => void openRecord(row)}
                >
                  {row.number}
                </button>
              )}
            </div>
            <div className="ad-cell">{typeLabel(row.typeId)}</div>
            <div className="ad-cell">
              {formatDocumentDate(row.issueDateIso, locale)}
            </div>
            <div className="ad-cell">
              {formatDocumentDate(row.expiryDateIso, locale)}
            </div>
            <div className="ad-cell ad-amount">
              {formatDocumentAmount(row.amountExact, row.currencyCode, locale)}
            </div>
            <div className="ad-cell">{currencyLabel(row.currencyCode)}</div>
            <div className="ad-cell">
              <span
                className={`ad-status ad-status-${row.status.toLowerCase()}`}
              >
                {statusLabel(row.status)}
              </span>
            </div>
            <div className="ad-cell">{row.issuerLabel || '—'}</div>
            <div className="ad-cell ad-actions-cell">
              <RowMenu
                label={`${t(MESSAGES.rowActions)} ${numberLabel(row)}`}
                items={buildMenuItems(row)}
                open={openMenuId === row.id}
                onOpenChange={(next) => openRowMenu(row, next)}
              />
            </div>
          </div>
        ))}
      </LedgerRegister>
    </div>
  );
};
