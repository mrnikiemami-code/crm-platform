import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  enqueueSnackbar,
  openSidePanelPage,
  SidePanelPages,
  useSelectedRecordIds,
} from 'twenty-sdk/front-component';

import {
  QUOTATION_DRAFT_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';
import { CUSTOMER_LINK_STATUSES } from 'src/domain/quotation/lifecycle-actions';
import { permissionLabel, toPersianUiMessage } from 'src/domain/quotation/ui-message';

type QuotationRouteBridge = (request: {
  action: string;
  payload?: Record<string, unknown>;
}) => Promise<unknown>;

type HostClipboard = (request: { text: string }) => Promise<unknown>;

type LifecycleAction = {
  toStatus: string;
  label: string;
  requiredPermission: string;
  enabled: boolean;
};

type LifecycleSnapshot = {
  quotationId: string;
  status: string;
  version: number;
  name: string | null;
  quotationNumber: string | null;
  contentEditable: boolean;
  contentLocked: boolean;
  isTerminal: boolean;
  heldPermissions?: string[];
  actions: LifecycleAction[];
  sentMeansRecordOnly: true;
  revisionHistory?: Array<{
    id: string;
    name: string;
    version: number;
    status: string;
    issuedAt: string | null;
    snapshotHash: string;
  }>;
};

type PanelState =
  | { kind: 'LOADING' }
  | { kind: 'ERROR'; message: string }
  | { kind: 'READY'; lifecycle: LifecycleSnapshot };

const SHARE_CHANNELS = [
  { value: 'BALE', label: 'بله' },
  { value: 'WHATSAPP', label: 'واتساپ' },
  { value: 'TELEGRAM', label: 'تلگرام' },
  { value: 'INSTAGRAM', label: 'اینستاگرام' },
  { value: 'EITAA', label: 'ایتا' },
  { value: 'RUBIKA', label: 'روبیکا' },
  { value: 'SOROUSH', label: 'سروش' },
] as const;

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'پیش‌نویس',
  PENDING_INTERNAL_APPROVAL: 'در انتظار تأیید',
  READY_TO_SEND: 'آماده ارسال',
  SENT: 'ارسال ثبت‌شده',
  CUSTOMER_ACCEPTED: 'مورد قبول مشتری',
  CUSTOMER_REJECTED: 'رد شده توسط مشتری',
  EXPIRED: 'منقضی',
  CANCELLED: 'لغو شده',
  CONVERTED: 'تبدیل‌شده',
};

const styles: Record<string, CSSProperties> = {
  root: {
    direction: 'rtl',
    fontFamily: 'var(--t-font-family)',
    color: 'var(--t-font-color-primary)',
    padding: 'var(--t-spacing-4)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--t-spacing-3)',
    height: '100%',
    boxSizing: 'border-box',
  },
  title: {
    margin: 0,
    fontSize: 'var(--t-font-size-md)',
    fontWeight: 'var(--t-font-weight-semi-bold)',
  },
  meta: {
    margin: 0,
    fontSize: 'var(--t-font-size-sm)',
    color: 'var(--t-font-color-secondary)',
  },
  notice: {
    margin: 0,
    fontSize: 'var(--t-font-size-sm)',
    color: 'var(--t-font-color-secondary)',
    background: 'var(--t-background-secondary)',
    padding: 'var(--t-spacing-3)',
    borderRadius: 'var(--t-border-radius-sm)',
  },
  actions: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--t-spacing-2)',
  },
  button: {
    border: '1px solid var(--t-border-color-medium)',
    background: 'var(--t-background-primary)',
    color: 'var(--t-font-color-primary)',
    borderRadius: 'var(--t-border-radius-sm)',
    padding: 'var(--t-spacing-2) var(--t-spacing-3)',
    cursor: 'pointer',
    fontFamily: 'inherit',
    fontSize: 'var(--t-font-size-sm)',
    textAlign: 'right',
  },
  buttonDisabled: {
    opacity: 0.45,
    cursor: 'not-allowed',
  },
  buttonPrimary: {
    background: 'var(--t-color-blue)',
    color: 'var(--t-font-color-inverted)',
    borderColor: 'var(--t-color-blue)',
  },
  channelRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 'var(--t-spacing-2)',
  },
  channelChip: {
    border: '1px solid var(--t-border-color-medium)',
    background: 'var(--t-background-primary)',
    color: 'var(--t-font-color-primary)',
    borderRadius: 'var(--t-border-radius-sm)',
    padding: 'var(--t-spacing-1) var(--t-spacing-2)',
    cursor: 'pointer',
    fontFamily: 'inherit',
    fontSize: 'var(--t-font-size-sm)',
  },
  channelChipSelected: {
    background: 'var(--t-color-blue)',
    color: 'var(--t-font-color-inverted)',
    borderColor: 'var(--t-color-blue)',
  },
  error: {
    color: 'var(--t-color-red)',
    fontSize: 'var(--t-font-size-sm)',
    margin: 0,
  },
};

const readHostCommunicationApi = (): {
  callQuotationRoute: QuotationRouteBridge | null;
  copyToClipboard: HostClipboard | null;
} => {
  const api = (
    globalThis as unknown as {
      frontComponentHostCommunicationApi?: {
        callQuotationRoute?: QuotationRouteBridge;
        copyToClipboard?: HostClipboard;
      };
    }
  ).frontComponentHostCommunicationApi;

  return {
    callQuotationRoute:
      typeof api?.callQuotationRoute === 'function'
        ? api.callQuotationRoute
        : null,
    copyToClipboard:
      typeof api?.copyToClipboard === 'function' ? api.copyToClipboard : null,
  };
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

export const QuotationLifecyclePanel = () => {
  const selectedIds = useSelectedRecordIds();
  const quotationId = selectedIds[0] ?? null;
  const [state, setState] = useState<PanelState>({ kind: 'LOADING' });
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [customerLink, setCustomerLink] = useState<{
    linkId: string;
    viewUrl: string;
    expiresAt: string;
  } | null>(null);
  const [shareChannel, setShareChannel] = useState<string>('BALE');
  const [baleChatId, setBaleChatId] = useState('');
  const [shareResult, setShareResult] = useState<{
    shareId: string;
    outcome: string;
    channelLabel: string;
    shareText: string;
    linkId: string;
    customerLabel: string;
    providerMessageId: string | null;
    communicationId: string | null;
  } | null>(null);

  const loadLifecycle = useCallback(async () => {
    if (quotationId === null) {
      setState({
        kind: 'ERROR',
        message: 'پیش‌فاکتوری انتخاب نشده است.',
      });
      return;
    }

    const { callQuotationRoute } = readHostCommunicationApi();

    if (callQuotationRoute === null) {
      setState({
        kind: 'ERROR',
        message:
          'پل ارتباطی میزبان در دسترس نیست. صفحه را تازه کنید یا از نسخهٔ به‌روز فرانت استفاده کنید.',
      });
      return;
    }

    setState({ kind: 'LOADING' });

    const response = asRecord(
      await callQuotationRoute({
        action: 'get-lifecycle',
        payload: { quotationId },
      }),
    );

    if (response?.success !== true) {
      setState({
        kind: 'ERROR',
        message: toPersianUiMessage(response?.message, 'بارگذاری وضعیت پیش‌فاکتور ناموفق بود.'),
      });
      return;
    }

    const lifecycle = asRecord(response.lifecycle);

    if (lifecycle === null) {
      setState({
        kind: 'ERROR',
        message: 'پاسخ وضعیت نامعتبر است.',
      });
      return;
    }

    setState({
      kind: 'READY',
      lifecycle: lifecycle as unknown as LifecycleSnapshot,
    });
  }, [quotationId]);

  useEffect(() => {
    void loadLifecycle();
  }, [loadLifecycle]);

  const issueCustomerLink = async () => {
    if (busyRef.current || quotationId === null) {
      return;
    }

    const { callQuotationRoute, copyToClipboard } = readHostCommunicationApi();

    if (callQuotationRoute === null) {
      return;
    }

    busyRef.current = true;
    setBusy(true);

    try {
      // Session-cookie bridge: the signed-in user is the actor, not the app token.
      const response = asRecord(
        await callQuotationRoute({
          action: 'create-customer-link',
          payload: { quotationId, ttlHours: 168 },
        }),
      );

      if (response?.success !== true) {
        await enqueueSnackbar({
          message: toPersianUiMessage(response?.message, 'صدور لینک مشتری انجام نشد.'),
          variant: 'error',
        });
        return;
      }

      const viewUrl =
        typeof response.viewUrl === 'string' ? response.viewUrl : '';
      const linkId =
        typeof response.linkId === 'string' ? response.linkId : '';

      if (viewUrl === '' || linkId === '') {
        await enqueueSnackbar({
          message: 'لینک مشتری ساخته نشد.',
          variant: 'error',
        });
        return;
      }

      setCustomerLink({
        linkId,
        viewUrl,
        expiresAt:
          typeof response.expiresAt === 'string' ? response.expiresAt : '',
      });

      if (copyToClipboard !== null) {
        await copyToClipboard({ text: viewUrl });
      }

      await enqueueSnackbar({
        message: toPersianUiMessage(response.message, 'لینک مشتری صادر شد.'),
        variant: 'success',
      });
    } catch {
      await enqueueSnackbar({
        message: 'ارتباط با سرور برقرار نشد.',
        variant: 'error',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const shareQuotationOnChannel = async () => {
    if (busyRef.current || quotationId === null) {
      return;
    }

    const { callQuotationRoute, copyToClipboard } = readHostCommunicationApi();

    if (callQuotationRoute === null) {
      return;
    }

    busyRef.current = true;
    setBusy(true);

    try {
      const response = asRecord(
        await callQuotationRoute({
          action: 'share-quotation',
          payload: {
            quotationId,
            channel: shareChannel,
            ttlHours: 168,
            ...(shareChannel === 'BALE' && baleChatId.trim() !== ''
              ? { chatId: baleChatId.trim() }
              : {}),
          },
        }),
      );

      if (response?.success !== true) {
        await enqueueSnackbar({
          message: toPersianUiMessage(response?.message, 'اشتراک‌گذاری انجام نشد.'),
          variant: 'error',
        });
        return;
      }

      const shareText =
        typeof response.shareText === 'string' ? response.shareText : '';
      const viewUrl =
        typeof response.viewUrl === 'string' ? response.viewUrl : '';
      const linkId =
        typeof response.linkId === 'string' ? response.linkId : '';
      const shareId =
        typeof response.shareId === 'string' ? response.shareId : '';
      const outcome =
        typeof response.outcome === 'string' ? response.outcome : '';

      if (shareText === '' || linkId === '' || shareId === '') {
        await enqueueSnackbar({
          message: 'پاسخ اشتراک‌گذاری ناقص بود.',
          variant: 'error',
        });
        return;
      }

      setShareResult({
        shareId,
        outcome,
        channelLabel:
          typeof response.channelLabel === 'string'
            ? response.channelLabel
            : shareChannel,
        shareText,
        linkId,
        customerLabel:
          typeof response.customerLabel === 'string'
            ? response.customerLabel
            : '',
        providerMessageId:
          typeof response.providerMessageId === 'string'
            ? response.providerMessageId
            : null,
        communicationId:
          typeof response.communicationId === 'string'
            ? response.communicationId
            : null,
      });

      if (viewUrl !== '') {
        setCustomerLink({
          linkId,
          viewUrl,
          expiresAt: '',
        });
      }

      if (copyToClipboard !== null && outcome !== 'PROVIDER_SENT') {
        await copyToClipboard({ text: shareText });
      }

      // A provider that refused the message must not read like a prepared
      // share; the server's generic success copy is only true when nothing
      // was sent on the user's behalf.
      await enqueueSnackbar({
        message:
          outcome === 'PROVIDER_FAILED'
            ? 'ارسال از کانال انجام نشد؛ متن و لینک برای ارسال دستی آماده است.'
            : toPersianUiMessage(response.message, 'متن اشتراک آماده شد.'),
        variant:
          outcome === 'PROVIDER_SENT'
            ? 'success'
            : outcome === 'PROVIDER_FAILED'
              ? 'error'
              : 'info',
      });
    } catch {
      await enqueueSnackbar({
        message: 'ارتباط با سرور برقرار نشد.',
        variant: 'error',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const revokeIssuedCustomerLink = async () => {
    if (busyRef.current || customerLink === null || quotationId === null) {
      return;
    }

    const { callQuotationRoute } = readHostCommunicationApi();

    if (callQuotationRoute === null) {
      return;
    }

    busyRef.current = true;
    setBusy(true);

    try {
      const response = asRecord(
        await callQuotationRoute({
          action: 'revoke-customer-link',
          payload: {
            quotationId,
            linkId: customerLink.linkId,
          },
        }),
      );

      if (response?.success !== true) {
        await enqueueSnackbar({
          message: toPersianUiMessage(response?.message, 'لغو لینک مشتری انجام نشد.'),
          variant: 'error',
        });
        return;
      }

      setCustomerLink(null);
      await enqueueSnackbar({
        message: toPersianUiMessage(response.message, 'لینک مشتری لغو شد.'),
        variant: 'success',
      });
    } catch {
      await enqueueSnackbar({
        message: 'ارتباط با سرور برقرار نشد.',
        variant: 'error',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const runAction = async (action: string, payload: Record<string, unknown>) => {
    if (busyRef.current) {
      return;
    }

    const { callQuotationRoute } = readHostCommunicationApi();

    if (callQuotationRoute === null || quotationId === null) {
      return;
    }

    busyRef.current = true;
    setBusy(true);

    try {
      const response = asRecord(
        await callQuotationRoute({
          action,
          payload: { quotationId, ...payload },
        }),
      );

      if (response?.success !== true) {
        await enqueueSnackbar({
          message: toPersianUiMessage(response?.message, 'عملیات انجام نشد.'),
          variant: 'error',
        });
        if (action === 'transition' && response?.code === 'ISSUER_REQUIRED' && state.kind === 'READY' && state.lifecycle.contentEditable) {
          await openDraftForm();
        }
        return;
      }

      if (action === 'generate-pdf') {
        // Host bridge performs the real browser download; worker only confirms.
        await enqueueSnackbar({
          message: toPersianUiMessage(response.message, 'PDF دانلود شد.'),
          variant: 'success',
        });
        return;
      }

      await enqueueSnackbar({
        message: toPersianUiMessage(response.message, 'وضعیت به‌روز شد.'),
        variant: 'success',
      });
      await loadLifecycle();
    } catch {
      await enqueueSnackbar({
        message: 'ارتباط با سرور برقرار نشد.',
        variant: 'error',
      });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // Opening the draft form here is what makes a record opened from the list
  // editable: everything else in this tab changes state, never content.
  const openDraftForm = async () => {
    if (quotationId === null) {
      return;
    }

    try {
      await openSidePanelPage({
        page: SidePanelPages.ViewFrontComponent,
        frontComponentId: QUOTATION_DRAFT_FRONT_COMPONENT_UNIVERSAL_IDENTIFIER,
        recordId: quotationId,
        objectNameSingular: 'quotation',
        pageTitle: 'ویرایش پیش‌نویس',
        pageIcon: 'IconPencil',
      });
    } catch (openFailure) {
      console.error(
        'quotation-lifecycle-panel: open draft form failed',
        openFailure,
      );
      await enqueueSnackbar({
        message: 'باز کردن فرم ویرایش ممکن نشد؛ صفحه را دوباره باز کنید.',
        variant: 'error',
      });
    }
  };

  if (state.kind === 'LOADING') {
    return (
      <div style={styles.root} dir="rtl">
        <p style={styles.meta}>در حال بارگذاری…</p>
      </div>
    );
  }

  if (state.kind === 'ERROR') {
    return (
      <div style={styles.root} dir="rtl">
        <p style={styles.error}>{state.message}</p>
        <button type="button" style={styles.button} onClick={() => void loadLifecycle()}>
          تلاش دوباره
        </button>
      </div>
    );
  }

  const { lifecycle } = state;
  const statusLabel = STATUS_LABELS[lifecycle.status] ?? lifecycle.status;
  const canManageCustomerLink =
    Array.isArray(lifecycle.heldPermissions) &&
    lifecycle.heldPermissions.includes('quotation.send');

  return (
    <div style={styles.root} dir="rtl">
      <h2 style={styles.title}>گردش وضعیت</h2>
      <p style={styles.meta}>
        وضعیت: {statusLabel}
        {lifecycle.quotationNumber
          ? ` — شماره ${lifecycle.quotationNumber}`
          : ''}
        {` — نسخه ${lifecycle.version}`}
      </p>

      {Array.isArray(lifecycle.revisionHistory) && lifecycle.revisionHistory.length > 0 ? (
        <div>
          <h3>تاریخچه نسخه‌های قطعی</h3>
          {lifecycle.revisionHistory.map((revision) => (
            <div key={revision.id} style={styles.notice}>
              <div>{revision.name}</div>
              <div>نسخه {revision.version} — {revision.status === 'ISSUED' ? 'صادر شده' : revision.status === 'SUPERSEDED' ? 'جایگزین شده' : revision.status}</div>
              <div>زمان صدور: {revision.issuedAt && Number.isFinite(Date.parse(revision.issuedAt)) ? new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(revision.issuedAt)) : '—'}</div>
              <div dir="ltr" style={{ overflowWrap: 'anywhere' }}>{revision.snapshotHash}</div>
            </div>
          ))}
        </div>
      ) : null}

      {lifecycle.contentLocked ? (
        <p style={styles.notice}>
          محتوای پیش‌فاکتور قفل است. ویرایش ردیف‌ها و فیلدهای محتوا ممکن نیست؛ فقط
          عملیات مجاز وضعیت در دسترس است.
        </p>
      ) : (
        <>
          <p style={styles.notice}>
            ویرایش سند از فرم پیش‌نویس انجام می‌شود؛ پس از ذخیره، همان پیش‌فاکتور
            به‌روزرسانی می‌شود و رکورد جدیدی ساخته نمی‌شود.
          </p>
          <button
            type="button"
            style={{ ...styles.button, ...styles.buttonPrimary }}
            onClick={() => void openDraftForm()}
          >
            ویرایش پیش‌نویس
          </button>
        </>
      )}

      {lifecycle.status === 'SENT' ||
      lifecycle.status === 'READY_TO_SEND' ? (
        <p style={styles.notice}>
          «ثبت ارسال» فقط ثبت داخلی است و به معنی ارسال واقعی از کانال پیامک/ایمیل
          نیست. تصمیم مشتری در این مرحله داخلی ثبت می‌شود.
        </p>
      ) : null}

      <div style={styles.actions}>
        {lifecycle.actions.map((action) => {
          const disabled = busy || !action.enabled;

          return (
            <button
              key={action.toStatus}
              type="button"
              disabled={disabled}
              style={{
                ...styles.button,
                ...(action.toStatus === 'READY_TO_SEND' ||
                action.toStatus === 'SENT'
                  ? styles.buttonPrimary
                  : {}),
                ...(disabled ? styles.buttonDisabled : {}),
              }}
              title={
                action.enabled
                  ? undefined
                  : `نیاز به مجوز ${permissionLabel(action.requiredPermission)}`
              }
              onClick={() =>
                void runAction('transition', {
                  toStatus: action.toStatus,
                  version: lifecycle.version,
                })
              }
            >
              {action.label}
            </button>
          );
        })}

        <button
          type="button"
          disabled={busy}
          style={{
            ...styles.button,
            ...(busy ? styles.buttonDisabled : {}),
          }}
          onClick={() => void runAction('generate-pdf', {})}
        >
          دانلود PDF فارسی
        </button>

        {CUSTOMER_LINK_STATUSES.has(lifecycle.status) ? (
          <>
            <button
              type="button"
              disabled={busy || !canManageCustomerLink}
              style={{
                ...styles.button,
                ...(busy || !canManageCustomerLink
                  ? styles.buttonDisabled
                  : {}),
              }}
              title={
                canManageCustomerLink
                  ? undefined
                  : 'نیاز به مجوز quotation.send'
              }
              onClick={() => void issueCustomerLink()}
            >
              صدور لینک مشاهده مشتری
            </button>

            <p style={styles.meta}>ارسال پیش‌فاکتور — انتخاب کانال</p>
            <div style={styles.channelRow}>
              {SHARE_CHANNELS.map((channel) => {
                const selected = shareChannel === channel.value;

                return (
                  <button
                    key={channel.value}
                    type="button"
                    disabled={busy || !canManageCustomerLink}
                    style={{
                      ...styles.channelChip,
                      ...(selected ? styles.channelChipSelected : {}),
                      ...(busy || !canManageCustomerLink
                        ? styles.buttonDisabled
                        : {}),
                    }}
                    onClick={() => setShareChannel(channel.value)}
                  >
                    {channel.label}
                  </button>
                );
              })}
            </div>
            {shareChannel === 'BALE' ? (
              <input
                type="text"
                dir="ltr"
                value={baleChatId}
                disabled={busy || !canManageCustomerLink}
                placeholder="شناسه گفت‌وگوی بله (chat_id)"
                onChange={(event) => setBaleChatId(event.target.value)}
                style={{
                  ...styles.button,
                  cursor: 'text',
                  textAlign: 'left',
                }}
              />
            ) : null}

            <button
              type="button"
              disabled={
                busy ||
                !canManageCustomerLink ||
                (shareChannel === 'BALE' && baleChatId.trim() === '')
              }
              style={{
                ...styles.button,
                ...styles.buttonPrimary,
                ...(busy ||
                !canManageCustomerLink ||
                (shareChannel === 'BALE' && baleChatId.trim() === '')
                  ? styles.buttonDisabled
                  : {}),
              }}
              title={
                canManageCustomerLink
                  ? shareChannel === 'BALE'
                    ? 'ارسال واقعی از Provider Registry بله'
                    : 'برای کانال‌های بدون اتصال واقعی فقط کپی متن/لینک انجام می‌شود'
                  : 'نیاز به مجوز quotation.send'
              }
              onClick={() => void shareQuotationOnChannel()}
            >
              ارسال پیش‌فاکتور
            </button>
            <p style={styles.notice}>
              بله از Provider Registry و Send/Persist ارسال می‌شود؛ فقط پاسخ موفق
              API وضعیت «ارسال‌شده» می‌گیرد. سایر کانال‌ها هنوز دستی هستند.
            </p>
          </>
        ) : null}

        {shareResult !== null ? (
          <div style={styles.notice}>
            <p style={styles.meta}>
              نتیجه:{' '}
              {shareResult.outcome === 'MANUAL_SHARE'
                ? 'اشتراک‌گذاری دستی'
                : shareResult.outcome === 'PROVIDER_SENT'
                  ? 'ارسال‌شده توسط ارائه‌دهنده'
                  : shareResult.outcome === 'PROVIDER_FAILED'
                    ? 'ارسال ناموفق'
                    : shareResult.outcome}
              {` — ${shareResult.channelLabel}`}
              {shareResult.customerLabel
                ? ` — مشتری ${shareResult.customerLabel}`
                : ''}
            </p>
            <p style={styles.meta}>
              شناسه اشتراک: {shareResult.shareId} — لینک: {shareResult.linkId}
              {shareResult.communicationId
                ? ` — ارتباط: ${shareResult.communicationId}`
                : ''}
              {shareResult.providerMessageId
                ? ` — پیام: ${shareResult.providerMessageId}`
                : ''}
            </p>
            <pre
              style={{
                ...styles.meta,
                whiteSpace: 'pre-wrap',
                margin: 0,
              }}
            >
              {shareResult.shareText}
            </pre>
          </div>
        ) : null}

        {customerLink !== null ? (
          <>
            <p style={styles.notice}>
              لینک فقط یک‌بار نمایش داده می‌شود. توکن در سامانه ذخیره نمی‌شود.
              {customerLink.expiresAt
                ? ` انقضا: ${customerLink.expiresAt}`
                : ''}
            </p>
            <p style={styles.meta}>{customerLink.viewUrl}</p>
            <button
              type="button"
              disabled={busy}
              style={{
                ...styles.button,
                ...(busy ? styles.buttonDisabled : {}),
              }}
              onClick={() => void revokeIssuedCustomerLink()}
            >
              لغو همین لینک
            </button>
          </>
        ) : null}

        <button
          type="button"
          disabled={busy}
          style={styles.button}
          onClick={() => void loadLifecycle()}
        >
          بارگزاری مجدد
        </button>
      </div>
    </div>
  );
};
