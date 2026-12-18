import { useEffect, useRef, useState } from 'react';

import {
  Badge,
  InlineAlert,
  PrimaryButton,
  SecondaryButton,
} from 'src/components/accounting/accounting-business-ui';
import {
  readPartyFieldChanges,
  type PartyFieldChangeView,
} from 'src/components/accounting/accounting-mapping-types';
import { confirmAccountingAction } from 'src/components/accounting/confirm-accounting-action';
import {
  ACCOUNTING_IMPORT_ROUTE,
  ACCOUNTING_OUTBOUND_ROUTE,
  callAppRoute,
} from 'src/components/quotation-api';
import {
  asRecord,
  readString,
  sharedStyles as styles,
} from 'src/components/accounting/accounting-shared';
import { toPersianAccountingMessage } from 'src/domain/accounting/errors';

export type PartyKind = 'PERSON' | 'COMPANY';

export const PARTY_TYPE_LABELS: Record<string, string> = {
  PERSON: 'شخص',
  COMPANY: 'شرکت',
  UNKNOWN: 'نامشخص',
};

// One label per CRM or accounting field, shared by the review and preview screens so a
// field never reads differently depending on the direction of the change.
const PARTY_FIELD_LABELS: Record<string, string> = {
  name: 'نام',
  fullName: 'نام',
  nationalCode: 'کد ملی / شناسه ملی',
  legalNationalId: 'شناسه ملی',
  economicCode: 'کد اقتصادی',
  mobile: 'شماره همراه',
  phones: 'شماره همراه',
  accountingMobile: 'شماره همراه',
  firstPhone: 'تلفن',
  accountingPhone: 'تلفن',
  secondPhone: 'تلفن دوم',
  accountingSecondPhone: 'تلفن دوم',
  fax: 'نمابر',
  accountingFax: 'نمابر',
  address: 'نشانی',
  accountingAddress: 'نشانی',
  postalCode: 'کد پستی',
  accountGroup: 'گروه حساب',
  emails: 'ایمیل',
  email: 'ایمیل',
  accountingEmail: 'ایمیل',
  registrationNumber: 'شماره ثبت',
  partyType: 'نوع حقیقی یا حقوقی',
  nameSplit: 'تفکیک نام و نام خانوادگی',
};

export const partyFieldLabel = (field: string): string => PARTY_FIELD_LABELS[field] ?? field;

export const partyReasonMessage = (code: string | null | undefined): string =>
  toPersianAccountingMessage(code, 'این مورد نیازمند بررسی است.');

export type PartyApplyCounts = {
  createdCustomers: number;
  createdLinks: number;
  updatedLinks: number;
  profileUpdates: number;
  unchanged: number;
  refused: number;
  notProcessed: number;
};
export type PartyApplyRowResult = { externalPartyId: string; status: string; code: string | null };

const count = (value: unknown): number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;

export const EMPTY_PARTY_APPLY_COUNTS: PartyApplyCounts = {
  createdCustomers: 0, createdLinks: 0, updatedLinks: 0, profileUpdates: 0, unchanged: 0, refused: 0, notProcessed: 0,
};

// Returns null when the server answer cannot be trusted as a complete report.
export const readPartyApplyOutcome = (value: unknown): { counts: PartyApplyCounts; results: PartyApplyRowResult[] } | null => {
  const outcome = asRecord(value);
  const counts = asRecord(outcome?.counts);
  if (counts === null || !Array.isArray(outcome?.results)) return null;
  return {
    counts: {
      createdCustomers: count(counts.createdCustomers), createdLinks: count(counts.createdLinks),
      updatedLinks: count(counts.updatedLinks), profileUpdates: count(counts.profileUpdates),
      unchanged: count(counts.unchanged), refused: count(counts.refused), notProcessed: count(counts.notProcessed),
    },
    results: outcome.results.flatMap((entry) => {
      const row = asRecord(entry);
      const externalPartyId = readString(row?.externalPartyId);
      return externalPartyId === '' ? [] : [{ externalPartyId, status: readString(row?.status), code: readString(row?.code) || null }];
    }),
  };
};

export const addPartyApplyCounts = (left: PartyApplyCounts, right: PartyApplyCounts): PartyApplyCounts => ({
  createdCustomers: left.createdCustomers + right.createdCustomers,
  createdLinks: left.createdLinks + right.createdLinks,
  updatedLinks: left.updatedLinks + right.updatedLinks,
  profileUpdates: left.profileUpdates + right.profileUpdates,
  unchanged: left.unchanged + right.unchanged,
  refused: left.refused + right.refused,
  notProcessed: left.notProcessed + right.notProcessed,
});

const fa = (value: number) => value.toLocaleString('fa-IR');

const COUNT_LABELS: { key: keyof PartyApplyCounts; label: string }[] = [
  { key: 'createdCustomers', label: 'مشتری جدید در CRM' },
  { key: 'createdLinks', label: 'اتصال جدید' },
  { key: 'updatedLinks', label: 'اتصال به‌روزشده' },
  { key: 'profileUpdates', label: 'اطلاعات به‌روزشده' },
  { key: 'unchanged', label: 'بدون تغییر' },
  { key: 'refused', label: 'ردشده' },
  { key: 'notProcessed', label: 'پردازش‌نشده' },
];

export const formatPartyApplyCounts = (counts: PartyApplyCounts): string =>
  COUNT_LABELS.filter(({ key }) => counts[key] > 0 || key === 'refused')
    .map(({ key, label }) => `${label}: ${fa(counts[key])}`).join(' · ');

// Every category is listed separately; refused rows carry their own reason so a batch
// with one conflict does not read as a general failure or as a success.
export const PartyApplyResultPanel = ({ counts, results, names }: {
  counts: PartyApplyCounts;
  results: PartyApplyRowResult[];
  names?: Map<string, string>;
}) => {
  const refused = results.filter((row) => row.status === 'REFUSED');
  return (
    <div role="status" aria-label="نتیجهٔ انتقال مشتریان" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {COUNT_LABELS.map(({ key, label }) => (
          <Badge key={key} tone={key === 'refused' ? (counts.refused > 0 ? 'danger' : 'neutral') : counts[key] > 0 ? 'success' : 'neutral'}>
            {label}: {fa(counts[key])}
          </Badge>
        ))}
      </div>
      {refused.length > 0 ? (
        <ul style={{ margin: 0, paddingInlineStart: 18, fontSize: 'var(--t-font-size-sm)' }}>
          {refused.slice(0, 20).map((row) => (
            <li key={row.externalPartyId}>
              {names?.get(row.externalPartyId) ?? row.externalPartyId}: {partyReasonMessage(row.code)}
            </li>
          ))}
          {refused.length > 20 ? <li>و {fa(refused.length - 20)} مورد دیگر</li> : null}
        </ul>
      ) : null}
    </div>
  );
};

export const PartyFieldChangesTable = ({ changes, caption, selected, onToggle, disabled = false }: {
  changes: PartyFieldChangeView[];
  caption: string;
  selected?: Set<string>;
  onToggle?: (field: string) => void;
  disabled?: boolean;
}) => (
  <table aria-label={caption} style={{ borderCollapse: 'collapse', width: '100%', fontSize: 'var(--t-font-size-sm)' }}>
    <thead>
      <tr>
        {onToggle ? <th style={styles.cell} scope="col"><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}>انتخاب</span></th> : null}
        <th style={{ ...styles.cell, textAlign: 'start' }} scope="col">فیلد</th>
        <th style={{ ...styles.cell, textAlign: 'start' }} scope="col">مقدار فعلی</th>
        <th style={{ ...styles.cell, textAlign: 'start' }} scope="col">مقدار جدید</th>
      </tr>
    </thead>
    <tbody>
      {changes.map((change) => (
        <tr key={change.field}>
          {onToggle ? (
            <td style={styles.cell}>
              <input type="checkbox" aria-label={`اعمال ${partyFieldLabel(change.field)}`} disabled={disabled}
                checked={selected?.has(change.field) === true} onChange={() => onToggle(change.field)} />
            </td>
          ) : null}
          <td style={styles.cell}>{partyFieldLabel(change.field)}</td>
          <td style={{ ...styles.cell, color: 'var(--t-font-color-secondary)', overflowWrap: 'anywhere' }}>{change.before ?? '—'}</td>
          <td style={{ ...styles.cell, overflowWrap: 'anywhere' }}>{change.after ?? '—'}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

export type PartyPushCandidateView = { externalPartyId: string; code: string; fullName: string; matchedBy: string[] };
export type PartyOutboundPreviewModel = {
  fingerprint: string;
  mode: 'CREATE' | 'UPDATE';
  partyType: PartyKind;
  connectionId: string;
  externalPartyId: string | null;
  externalCode: string | null;
  fullName: string;
  canExecute: boolean;
  blockedCode: string | null;
  changes: PartyFieldChangeView[];
  preserved: PartyFieldChangeView[];
  unsupportedFields: string[];
  candidates: PartyPushCandidateView[];
  openOperation: { id: string; state: string; errorCode: string | null } | null;
};

export const readPartyOutboundPreview = (value: unknown): PartyOutboundPreviewModel | null => {
  const data = asRecord(value);
  const fingerprint = readString(data?.fingerprint);
  const mode = readString(data?.mode);
  const partyType = readString(data?.partyType);
  if (!/^[a-f0-9]{64}$/.test(fingerprint) || (mode !== 'CREATE' && mode !== 'UPDATE') || (partyType !== 'PERSON' && partyType !== 'COMPANY')) return null;
  const open = asRecord(data?.openOperation);
  return {
    fingerprint, mode, partyType,
    connectionId: readString(data?.connectionId),
    externalPartyId: readString(data?.externalPartyId) || null,
    externalCode: readString(data?.externalCode) || null,
    fullName: readString(data?.fullName),
    canExecute: data?.canExecute === true,
    blockedCode: readString(data?.blockedCode) || null,
    changes: readPartyFieldChanges(data?.changes),
    preserved: readPartyFieldChanges(data?.preserved),
    unsupportedFields: Array.isArray(data?.unsupportedFields) ? data.unsupportedFields.filter((field): field is string => typeof field === 'string') : [],
    candidates: Array.isArray(data?.candidates) ? data.candidates.flatMap((entry) => {
      const row = asRecord(entry);
      const externalPartyId = readString(row?.externalPartyId);
      return externalPartyId === '' ? [] : [{ externalPartyId, code: readString(row?.code), fullName: readString(row?.fullName),
        matchedBy: Array.isArray(row?.matchedBy) ? row.matchedBy.filter((item): item is string => typeof item === 'string') : [] }];
    }) : [],
    openOperation: open && readString(open.id) ? { id: readString(open.id), state: readString(open.state), errorCode: readString(open.errorCode) || null } : null,
  };
};

const MATCHED_BY_LABELS: Record<string, string> = { NATIONAL_CODE: 'کد ملی', MOBILE: 'شماره همراه' };

// The confirmation screen for one CRM-to-accounting push: what is sent, what the vendor
// keeps, what stays in CRM, and — when a create would duplicate — whom to link instead.
export const PartyOutboundPreviewView = ({ preview, busy, canManage, onConfirm, onLinkCandidate }: {
  preview: PartyOutboundPreviewModel;
  busy: boolean;
  canManage: boolean;
  onConfirm: () => void;
  onLinkCandidate: (candidate: PartyPushCandidateView) => void;
}) => (
  <div aria-label="پیش‌نمایش ارسال مشتری" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <strong>{preview.fullName}</strong>
      <Badge tone="info">{PARTY_TYPE_LABELS[preview.partyType]}</Badge>
      <Badge tone={preview.mode === 'CREATE' ? 'success' : 'warning'}>
        {preview.mode === 'CREATE' ? 'ایجاد مشتری در حسابداری' : 'به‌روزرسانی مشتری متصل'}
      </Badge>
      {preview.externalCode ?? preview.externalPartyId ? <span style={styles.meta}>کد حسابداری: {preview.externalCode ?? preview.externalPartyId}</span> : null}
    </div>
    {preview.blockedCode ? (
      <InlineAlert tone={preview.blockedCode === 'ASAN_CUSTOMER_ALREADY_EXISTS' ? 'warning' : 'danger'} title="ارسال انجام نمی‌شود">
        {partyReasonMessage(preview.blockedCode)}
        {preview.openOperation ? ` (وضعیت عملیات قبلی: ${preview.openOperation.state})` : ''}
      </InlineAlert>
    ) : null}
    {preview.changes.length > 0 ? (
      <PartyFieldChangesTable caption="فیلدهای ارسالی" changes={preview.changes} />
    ) : <span style={styles.meta}>هیچ فیلدی در حسابداری تغییر نمی‌کند.</span>}
    {preview.preserved.length > 0 ? (
      <span style={styles.meta}>بدون تغییر در حسابداری می‌ماند: {preview.preserved.map((change) => partyFieldLabel(change.field)).join('، ')}</span>
    ) : null}
    {preview.unsupportedFields.length > 0 ? (
      <span style={styles.meta}>در قرارداد نرم‌افزار حسابداری وجود ندارد و فقط در CRM می‌ماند: {preview.unsupportedFields.map(partyFieldLabel).join('، ')}</span>
    ) : null}
    {preview.candidates.length > 0 ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <strong style={{ fontSize: 'var(--t-font-size-sm)' }}>مشتری موجود در حسابداری</strong>
        {preview.candidates.map((candidate) => (
          <div key={candidate.externalPartyId} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span>{candidate.fullName} — کد {candidate.code}</span>
            <span style={styles.meta}>هم‌خوانی: {candidate.matchedBy.map((item) => MATCHED_BY_LABELS[item] ?? item).join('، ')}</span>
            <SecondaryButton label="اتصال به این مشتری" disabled={busy || !canManage} onClick={() => onLinkCandidate(candidate)} />
          </div>
        ))}
      </div>
    ) : null}
    {preview.canExecute ? (
      <PrimaryButton label="تأیید و ارسال" disabled={busy || !canManage} onClick={onConfirm} />
    ) : null}
  </div>
);

// Links one CRM record to one existing accounting customer through the inbound authority.
// The server re-reads both sides; a conflict comes back as a reason, never as a merge.
export const linkPartyToAccounting = async (input: {
  connectionId: string;
  externalPartyId: string;
  internalPartyId: string;
  partyType: PartyKind;
  updateProfile?: { fields: string[]; reviewedRemoteVersion: string; expectedCustomerUpdatedAt: string | null };
}): Promise<{ ok: true; counts: PartyApplyCounts; results: PartyApplyRowResult[] } | { ok: false; message: string }> => {
  try {
    const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, {
      action: 'apply-parties',
      connectionId: input.connectionId,
      allowRemoteVersionUpdate: false,
      selections: [{
        externalPartyId: input.externalPartyId, internalPartyId: input.internalPartyId, partyType: input.partyType,
        ...(input.updateProfile ? {
          updateProfile: true, profileFields: input.updateProfile.fields, reviewedRemoteVersion: input.updateProfile.reviewedRemoteVersion,
          ...(input.updateProfile.expectedCustomerUpdatedAt ? { expectedCustomerUpdatedAt: input.updateProfile.expectedCustomerUpdatedAt } : {}),
        } : {}),
      }],
    });
    if (!response.ok || response.data.success !== true) {
      return { ok: false, message: toPersianAccountingMessage(response.data.code, readString(response.data.message) || 'ثبت ارتباط مشتری انجام نشد.') };
    }
    const outcome = readPartyApplyOutcome(response.data.outcome);
    if (outcome === null) return { ok: false, message: 'نتیجه قابل تأیید نیست؛ پیش از تکرار، وضعیت را بارگزاری مجدد کنید.' };
    const refused = outcome.results.find((row) => row.status === 'REFUSED');
    if (refused) return { ok: false, message: partyReasonMessage(refused.code) };
    return { ok: true, ...outcome };
  } catch {
    return { ok: false, message: 'پاسخ سرور دریافت نشد؛ پیش از تکرار، وضعیت را بارگزاری مجدد کنید.' };
  }
};

// Preview → confirm → readback receipt for one CRM customer. Only a confirmed readback
// counts as success; an unanswered execute is reported as unknown, never retried here.
export const PartyOutboundFlow = ({ connectionId, selection, canManage, onDone }: {
  connectionId: string;
  selection: { id: string; type: PartyKind };
  canManage: boolean;
  onDone?: () => void;
}) => {
  const [preview, setPreview] = useState<PartyOutboundPreviewModel | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ title: string; text: string } | null>(null);
  const generation = useRef(0);
  useEffect(() => () => { generation.current += 1; }, []);

  const send = async (execute: boolean) => {
    if (!canManage || busy || (execute && preview?.canExecute !== true)) return;
    const current = ++generation.current;
    setBusy(true);
    setError(null);
    setReceipt(null);
    try {
      const response = await callAppRoute(ACCOUNTING_OUTBOUND_ROUTE, {
        action: execute ? 'execute-party-push' : 'preview-party-push',
        connectionId, internalPartyId: selection.id, partyType: selection.type,
        ...(execute && preview ? { expectedFingerprint: preview.fingerprint } : {}),
      });
      if (current !== generation.current) return;
      if (!response.ok || response.data.success !== true) {
        setError(toPersianAccountingMessage(response.data.code, readString(response.data.message) || 'ارسال مشتری انجام نشد.'));
        setPreview(null);
        return;
      }
      if (execute) {
        const outcome = asRecord(response.data.outcome);
        const externalPartyId = readString(outcome?.externalPartyId);
        if (!readString(outcome?.operationId) || externalPartyId === '') {
          setError(`${partyReasonMessage('ACCOUNTING_PARTY_OUTCOME_UNCONFIRMED')} ارسال مجدد انجام ندهید.`);
        } else {
          setReceipt({
            title: response.data.alreadyCompleted === true ? 'این ارسال قبلاً ثبت و تأیید شده است' : 'ثبت مشتری تأیید شد',
            text: `کد حسابداری: ${readString(outcome?.externalCode) || externalPartyId}`,
          });
          onDone?.();
        }
        setPreview(null);
        return;
      }
      const parsed = readPartyOutboundPreview(response.data.preview);
      if (parsed === null) {
        setError('پیش‌نمایش معتبر نیست.');
        setPreview(null);
        return;
      }
      setPreview(parsed);
    } catch {
      if (current === generation.current) {
        setError(execute ? 'نتیجه ارسال نامشخص است؛ ابتدا وضعیت عملیات را بررسی کنید.' : 'ارتباط با سرور برقرار نشد.');
        setPreview(null);
      }
    } finally {
      if (current === generation.current) setBusy(false);
    }
  };

  const linkCandidate = async (candidate: PartyPushCandidateView) => {
    if (!canManage || busy) return;
    if (!await confirmAccountingAction(`این مشتری CRM به مشتری «${candidate.fullName}» با کد ${candidate.code} در حسابداری متصل شود؟ اطلاعات CRM تغییر نمی‌کند.`)) return;
    const current = ++generation.current;
    setBusy(true);
    setError(null);
    try {
      const result = await linkPartyToAccounting({ connectionId, externalPartyId: candidate.externalPartyId, internalPartyId: selection.id, partyType: selection.type });
      if (current !== generation.current) return;
      if (!result.ok) { setError(result.message); return; }
      setPreview(null);
      setReceipt({ title: 'اتصال ثبت شد', text: `${candidate.fullName} — کد ${candidate.code}` });
      onDone?.();
    } finally {
      if (current === generation.current) setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div>
        <PrimaryButton label={busy ? 'در حال بررسی…' : 'پیش‌نمایش ارسال'} disabled={busy || !canManage} onClick={() => void send(false)} />
      </div>
      {preview ? (
        <PartyOutboundPreviewView preview={preview} busy={busy} canManage={canManage}
          onConfirm={() => void send(true)} onLinkCandidate={(candidate) => void linkCandidate(candidate)} />
      ) : null}
      {error ? <InlineAlert tone="danger" title="ارسال مشتری">{error}</InlineAlert> : null}
      {receipt ? <InlineAlert tone="success" title={receipt.title}>{receipt.text}</InlineAlert> : null}
    </div>
  );
};

// Review of the accounting values that differ from the CRM record. Nothing is applied
// until the user picks the fields; linking alone never copies them.
export const PartyProfileReview = ({ changes, canManage, busy, onApply }: {
  changes: PartyFieldChangeView[];
  canManage: boolean;
  busy: boolean;
  onApply: (fields: string[]) => void;
}) => {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  if (changes.length === 0) return <span style={styles.meta}>اطلاعات CRM با حسابداری هم‌خوان است.</span>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <PartyFieldChangesTable caption="تفاوت اطلاعات حسابداری با CRM" changes={changes} selected={selected} disabled={busy || !canManage}
        onToggle={(field) => setSelected((current) => {
          const next = new Set(current);
          if (next.has(field)) next.delete(field); else next.add(field);
          return next;
        })} />
      <div>
        <PrimaryButton label="به‌روزرسانی اطلاعات مجاز" disabled={busy || !canManage || selected.size === 0}
          onClick={() => onApply([...selected])} />
      </div>
    </div>
  );
};