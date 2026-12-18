import { useCallback, useEffect, useRef, useState } from 'react';

import {
  Badge,
  InlineAlert,
  PrimaryButton,
  SearchField,
  SecondaryButton,
} from 'src/components/accounting/accounting-business-ui';
import {
  parsePartyMappingPage,
  PARTY_STATUS_LABELS,
  type PartyMappingRow,
} from 'src/components/accounting/accounting-mapping-types';
import {
  PARTY_TYPE_LABELS,
  PartyOutboundFlow,
  PartyProfileReview,
  formatPartyApplyCounts,
  linkPartyToAccounting,
  partyReasonMessage,
  type PartyKind,
} from 'src/components/accounting/accounting-party-ui';
import {
  OPERATION_STATE_LABELS,
  readRows,
  readString,
  sharedStyles as styles,
} from 'src/components/accounting/accounting-shared';
import { confirmAccountingAction } from 'src/components/accounting/confirm-accounting-action';
import { ACCOUNTING_IMPORT_ROUTE, callAppRoute } from 'src/components/quotation-api';
import { toPersianAccountingMessage } from 'src/domain/accounting/errors';

type LinkView = { id: string; connectionId: string; connectionName: string | null; externalPartyId: string; externalCode: string | null; syncStatus: string; lastSyncedAt: string | null };
type ConnectionView = { id: string; name: string; isDefault: boolean };
type OperationView = { id: string; connectionId: string; kind: string; state: string; errorCode: string | null; externalDocumentId: string | null; updatedAt: string };
type RecordStatus = {
  canManage: boolean;
  linksVisible: boolean;
  customerUpdatedAt: string | null;
  links: LinkView[];
  connections: ConnectionView[];
  operations: OperationView[];
};
type CardView = 'STATUS' | 'PUSH' | 'LINK' | 'REVIEW';

const SYNC_LABELS: Record<string, string> = {
  IN_SYNC: 'هم‌خوان',
  REMOTE_CHANGED: 'در حسابداری تغییر کرده',
  CONFLICT: 'نیازمند بررسی',
};

const parseStatus = (data: Record<string, unknown>): RecordStatus => ({
  canManage: data.canManage === true,
  linksVisible: data.linksVisible !== false,
  customerUpdatedAt: readString(data.customerUpdatedAt) || null,
  links: readRows(data.links).map((row) => ({
    id: readString(row.id), connectionId: readString(row.connectionId), connectionName: readString(row.connectionName) || null,
    externalPartyId: readString(row.externalPartyId), externalCode: readString(row.externalCode) || null,
    syncStatus: readString(row.syncStatus), lastSyncedAt: readString(row.lastSyncedAt) || null,
  })),
  connections: readRows(data.connections).map((row) => ({ id: readString(row.id), name: readString(row.name), isDefault: row.isDefault === true })),
  operations: readRows(data.operations).map((row) => ({
    id: readString(row.id), connectionId: readString(row.connectionId), kind: readString(row.kind), state: readString(row.state),
    errorCode: readString(row.errorCode) || null, externalDocumentId: readString(row.externalDocumentId) || null, updatedAt: readString(row.updatedAt),
  })),
});

const formatDate = (value: string | null): string => {
  if (value === null) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('fa-IR');
};

// The accounting relationship of one Person or Company, shown on its own record. Every
// action goes through the same server authorities as the settings screens; a member
// without accounting authority sees the relationship status and nothing else.
export const AccountingCustomerLinkCard = ({ partyType, internalPartyId }: { partyType: PartyKind; internalPartyId: string }) => {
  const [status, setStatus] = useState<RecordStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<CardView>('STATUS');
  const [connectionId, setConnectionId] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const request = useRef(0);

  useEffect(() => {
    const current = ++request.current;
    setError(null);
    callAppRoute(ACCOUNTING_IMPORT_ROUTE, { action: 'party-record-status', partyType, internalPartyId })
      .then((response) => {
        if (current !== request.current) return;
        if (!response.ok || response.data.success !== true) {
          setError(toPersianAccountingMessage(response.data.code, 'وضعیت ارتباط حسابداری قابل خواندن نیست.'));
          return;
        }
        const parsed = parseStatus(response.data);
        setStatus(parsed);
        setConnectionId((previous) => previous !== '' && parsed.connections.some((connection) => connection.id === previous)
          ? previous : (parsed.connections.find((connection) => connection.isDefault) ?? parsed.connections[0])?.id ?? '');
      })
      .catch(() => { if (current === request.current) setError('ارتباط با سرور برقرار نشد.'); });
    return () => { request.current += 1; };
  }, [partyType, internalPartyId, reloadToken]);

  const reload = () => setReloadToken((token) => token + 1);
  const activeLink = status?.links.find((link) => link.connectionId === connectionId) ?? null;
  const canManage = status?.canManage === true;

  return (
    <section aria-label="ارتباط حسابداری" dir="rtl" style={{
      border: '1px solid var(--t-border-color-medium)', borderRadius: 'var(--t-border-radius-sm)',
      padding: 'var(--t-spacing-3)', display: 'flex', flexDirection: 'column', gap: 'var(--t-spacing-2)',
      background: 'var(--t-background-primary)', marginBottom: 'var(--t-spacing-3)',
    }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <strong>ارتباط حسابداری · {PARTY_TYPE_LABELS[partyType]}</strong>
        {canManage && status !== null && status.connections.length > 1 ? (
          <label style={{ ...styles.label, display: 'flex', gap: 6, alignItems: 'center' }}>اتصال
            <select style={styles.input} value={connectionId} onChange={(event) => { setConnectionId(event.target.value); setView('STATUS'); }}>
              {status.connections.map((connection) => <option key={connection.id} value={connection.id}>{connection.name}</option>)}
            </select>
          </label>
        ) : null}
      </div>

      {error !== null ? <InlineAlert tone="danger" title="ارتباط حسابداری">{error}</InlineAlert> : null}
      {status === null && error === null ? <span style={styles.meta}>در حال خواندن…</span> : null}

      {status !== null ? (
        <>
          {!status.linksVisible ? (
            <span style={styles.meta}>مشاهده ارتباط حسابداری برای نقش شما مجاز نیست.</span>
          ) : status.links.length === 0 ? (
            <span style={styles.meta}>این مشتری به هیچ مشتری حسابداری متصل نیست.</span>
          ) : (
            <ul aria-label="مشاهده ارتباط حسابداری" style={{ margin: 0, paddingInlineStart: 18, fontSize: 'var(--t-font-size-sm)' }}>
              {status.links.map((link) => (
                <li key={link.id}>
                  {link.connectionName ?? 'اتصال حسابداری'} — کد {link.externalCode ?? link.externalPartyId}{' '}
                  <Badge tone={link.syncStatus === 'IN_SYNC' ? 'success' : 'warning'}>{SYNC_LABELS[link.syncStatus] ?? link.syncStatus}</Badge>{' '}
                  <span style={styles.meta}>آخرین هم‌خوانی: {formatDate(link.lastSyncedAt)}</span>
                </li>
              ))}
            </ul>
          )}

          {!canManage ? (
            <span style={styles.meta}>ارسال، اتصال و به‌روزرسانی فقط برای نقش دارای مجوز تنظیمات حسابداری فعال است.</span>
          ) : connectionId === '' ? (
            <span style={styles.meta}>اتصال حسابداری فعالی وجود ندارد.</span>
          ) : (
            <>
              <div role="group" aria-label="عملیات ارتباط حسابداری" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <SecondaryButton label="مشاهده ارتباط حسابداری" onClick={() => setView('STATUS')} />
                <SecondaryButton label="ارسال به حسابداری" onClick={() => setView('PUSH')} />
                {activeLink === null ? <SecondaryButton label="اتصال به مشتری موجود" onClick={() => setView('LINK')} /> : null}
                {activeLink !== null ? <SecondaryButton label="بررسی تغییرات" onClick={() => setView('REVIEW')} /> : null}
              </div>
              {view === 'STATUS' ? <OperationList operations={status.operations.filter((operation) => operation.connectionId === connectionId)} /> : null}
              {view === 'PUSH' ? (
                <PartyOutboundFlow key={`${connectionId}:${internalPartyId}`} connectionId={connectionId}
                  selection={{ id: internalPartyId, type: partyType }} canManage={canManage} onDone={reload} />
              ) : null}
              {view === 'LINK' ? (
                <ExistingCustomerLink key={connectionId} connectionId={connectionId} partyType={partyType} internalPartyId={internalPartyId}
                  onLinked={() => { setView('STATUS'); reload(); }} />
              ) : null}
              {view === 'REVIEW' && activeLink !== null ? (
                <LinkedProfileReview key={activeLink.id} connectionId={connectionId} partyType={partyType} internalPartyId={internalPartyId}
                  externalPartyId={activeLink.externalPartyId} onUpdated={reload} />
              ) : null}
            </>
          )}
        </>
      ) : null}
    </section>
  );
};

const OperationList = ({ operations }: { operations: OperationView[] }) =>
  operations.length === 0 ? <span style={styles.meta}>عملیات ارسالی برای این مشتری ثبت نشده است.</span> : (
    <ul aria-label="وضعیت عملیات" style={{ margin: 0, paddingInlineStart: 18, fontSize: 'var(--t-font-size-sm)' }}>
      {operations.map((operation) => (
        <li key={operation.id}>
          {operation.kind === 'PARTY_CREATE' ? 'ایجاد در حسابداری' : 'به‌روزرسانی در حسابداری'}{' '}
          <Badge tone={operation.state === 'SUCCEEDED' ? 'success' : operation.state === 'CANCELLED' ? 'neutral' : 'warning'}>
            {OPERATION_STATE_LABELS[operation.state] ?? operation.state}
          </Badge>{' '}
          {operation.errorCode ? <span style={styles.meta}>{partyReasonMessage(operation.errorCode)} </span> : null}
          <span style={styles.meta}>{formatDate(operation.updatedAt)}</span>
        </li>
      ))}
    </ul>
  );

const searchAccountingParties = async (connectionId: string, search: string): Promise<PartyMappingRow[] | string> => {
  try {
    const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, { action: 'preview-parties-page', connectionId, cursor: null, pageSize: 10, search });
    if (!response.ok || response.data.success !== true) return toPersianAccountingMessage(response.data.code, 'جست‌وجوی مشتریان حسابداری انجام نشد.');
    return parsePartyMappingPage(response.data.page).rows;
  } catch {
    return 'ارتباط با سرور برقرار نشد.';
  }
};

const ExistingCustomerLink = ({ connectionId, partyType, internalPartyId, onLinked }: {
  connectionId: string; partyType: PartyKind; internalPartyId: string; onLinked: () => void;
}) => {
  const [draft, setDraft] = useState('');
  const [rows, setRows] = useState<PartyMappingRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const search = async () => {
    if (busy || draft.trim() === '') return;
    setBusy(true);
    setMessage(null);
    const result = await searchAccountingParties(connectionId, draft.trim());
    setBusy(false);
    if (typeof result === 'string') { setMessage({ tone: 'danger', text: result }); setRows(null); return; }
    setRows(result);
  };

  const link = async (row: PartyMappingRow) => {
    if (busy) return;
    if (!await confirmAccountingAction(`این مشتری CRM به «${row.fullName}» با کد ${row.code || row.externalPartyId} در حسابداری متصل شود؟ اطلاعات CRM تغییر نمی‌کند.`)) return;
    setBusy(true);
    setMessage(null);
    const result = await linkPartyToAccounting({ connectionId, externalPartyId: row.externalPartyId, internalPartyId, partyType });
    setBusy(false);
    if (!result.ok) { setMessage({ tone: 'danger', text: result.message }); return; }
    setMessage({ tone: 'success', text: formatPartyApplyCounts(result.counts) });
    onLinked();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <form style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}
        onSubmit={(event) => { event.preventDefault(); void search(); }}>
        <div style={{ flex: '1 1 200px', minWidth: 0 }}>
          <SearchField label="جست‌وجو در مشتریان حسابداری" value={draft} placeholder="نام، کد مشتری، کد ملی یا شماره همراه" onChange={setDraft} />
        </div>
        <SecondaryButton label="جست‌وجو" disabled={busy || draft.trim() === ''} onClick={() => void search()} />
      </form>
      {rows !== null && rows.length === 0 ? <span style={styles.meta}>مشتری حسابداری‌ای پیدا نشد.</span> : null}
      {rows !== null && rows.length > 0 ? (
        <ul aria-label="مشتریان حسابداری" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {rows.map((row) => {
            const typeMismatch = row.partyType !== 'UNKNOWN' && row.partyType !== partyType;
            const linkedElsewhere = row.existingLinkId !== null;
            return (
              <li key={row.externalPartyId} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', borderBottom: '1px solid var(--t-border-color-light)', paddingBottom: 4 }}>
                <span>{row.fullName} — کد {row.code || row.externalPartyId}</span>
                <Badge tone="neutral">{PARTY_TYPE_LABELS[row.partyType]}</Badge>
                {linkedElsewhere ? <span style={styles.meta}>{PARTY_STATUS_LABELS[row.decision] ?? 'متصل'}</span> : null}
                {typeMismatch ? <span style={styles.meta}>{partyReasonMessage('PARTY_TYPE_MISMATCH')}</span> : null}
                <PrimaryButton label="اتصال" disabled={busy || typeMismatch || linkedElsewhere} onClick={() => void link(row)} />
              </li>
            );
          })}
        </ul>
      ) : null}
      {message !== null ? <InlineAlert tone={message.tone} title="اتصال به مشتری موجود">{message.text}</InlineAlert> : null}
    </div>
  );
};

const LinkedProfileReview = ({ connectionId, partyType, internalPartyId, externalPartyId, onUpdated }: {
  connectionId: string; partyType: PartyKind; internalPartyId: string; externalPartyId: string; onUpdated: () => void;
}) => {
  const [row, setRow] = useState<PartyMappingRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger' | 'warning'; text: string } | null>(null);

  const load = useCallback(async () => {
    setMessage(null);
    const result = await searchAccountingParties(connectionId, externalPartyId);
    if (typeof result === 'string') { setMessage({ tone: 'danger', text: result }); return; }
    const match = result.find((candidate) => candidate.externalPartyId === externalPartyId) ?? null;
    if (match === null) { setMessage({ tone: 'warning', text: 'مشتری متصل در فهرست فعلی حسابداری پیدا نشد.' }); return; }
    if (match.suggestedInternalPartyId !== internalPartyId) { setMessage({ tone: 'danger', text: partyReasonMessage(match.conflictCode ?? 'LINKED_TARGET_MISMATCH') }); return; }
    setRow(match);
  }, [connectionId, externalPartyId, internalPartyId]);

  useEffect(() => { void load(); }, [load]);

  const apply = async (fields: string[]) => {
    if (row === null || busy) return;
    if (!await confirmAccountingAction(`${fields.length.toLocaleString('fa-IR')} فیلد از اطلاعات حسابداری در این مشتری CRM جایگزین شود؟`)) return;
    setBusy(true);
    const result = await linkPartyToAccounting({
      connectionId, externalPartyId, internalPartyId, partyType,
      updateProfile: { fields, reviewedRemoteVersion: row.remoteVersion, expectedCustomerUpdatedAt: row.crmUpdatedAt },
    });
    setBusy(false);
    if (!result.ok) { setMessage({ tone: 'danger', text: result.message }); return; }
    setMessage({ tone: 'success', text: formatPartyApplyCounts(result.counts) });
    setRow(null);
    onUpdated();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span style={styles.meta}>اتصال هیچ فیلدی از CRM را تغییر نمی‌دهد؛ فقط فیلدهایی که انتخاب کنید جایگزین می‌شوند.</span>
      {row !== null ? <PartyProfileReview changes={row.profileChanges} canManage busy={busy} onApply={(fields) => void apply(fields)} /> : null}
      {message !== null ? <InlineAlert tone={message.tone} title="بررسی تغییرات">{message.text}</InlineAlert> : null}
    </div>
  );
};