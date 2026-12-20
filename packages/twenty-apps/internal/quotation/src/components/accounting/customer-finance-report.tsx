import { useEffect, useRef, useState } from 'react';
import { ACCOUNTING_OUTBOUND_ROUTE, callAccountingConnectionNestAction, callAppRoute } from 'src/components/quotation-api';
import { InlineAlert, PrimaryButton } from 'src/components/accounting/accounting-business-ui';
import { asRecord, readString, sharedStyles as styles } from 'src/components/accounting/accounting-shared';
import { QuotationDateField } from 'src/components/quotation-date-field';
import { NativeSettingsTable, NativeSettingsHead, NativeSettingsBody, NativeSettingsRow, NativeSettingsHeader, NativeSettingsCell } from 'src/components/shared/native-settings-table';
import type { ComboboxLoader } from 'src/components/shared/searchable-combobox';

type Report = 'SUMMARY' | 'CARDEX' | 'PROFORMAS';
export type FinanceCustomerSelection = { id: string; label: string; type: 'PERSON' | 'COMPANY' };

const REPORTS: { id: Report; label: string }[] = [
  { id: 'SUMMARY', label: 'مانده و اعتبار' },
  { id: 'CARDEX', label: 'گردش حساب' },
  { id: 'PROFORMAS', label: 'پیش‌فاکتورهای حسابداری' },
];
// CRM-side guard on one request; it is not a limit of the accounting software.
const MAX_PROFORMA_COUNT = 100;
const MAX_CARDEX_DAYS = 93;
const FAILURE_MESSAGES: Record<string, string> = {
  FORBIDDEN: 'برای مشاهده گزارش مالی این مشتری مجوز ندارید.',
  ACCOUNTING_PARTY_IDENTITY_CONFLICT: 'این مشتری به حسابداری متصل نیست. ابتدا آن را از بخش انتقال مشتریان متصل کنید.',
  ASAN_TRANSPORT_UNAVAILABLE: 'اتصال حسابداری برای دریافت گزارش آماده نیست.',
  ASAN_INCOMPLETE_DATASET: 'پاسخ حسابداری کامل نبود؛ دوباره تلاش کنید.',
  ACCOUNTING_RUNTIME_UNAVAILABLE: 'سرویس حسابداری در دسترس نیست؛ بعداً دوباره تلاش کنید.',
  INVALID_INPUT: 'بازه تاریخ یا تعداد واردشده معتبر نیست.',
};
const persianDigits = (s: string) => s.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const shown = (v: unknown) => typeof v === 'string' && v !== '' ? persianDigits(v) : '—';
const amount = (v: unknown) => shown(asRecord(v)?.reportedText);
const unitLabel = (unit: unknown) => unit === 'RIAL' ? 'ریال' : unit === 'TOMAN' ? 'تومان' : null;
const rowsOf = (v: unknown) => Array.isArray(v) ? v.map(asRecord).filter((row): row is Record<string, unknown> => row !== null) : [];
const displayTime = (value: unknown) => {
  const time = new Date(readString(value));
  return Number.isFinite(time.getTime()) ? time.toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' }) : '—';
};
const isoDay = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);
const compactCell = { ...styles.cell, padding: '4px 8px', fontSize: 12 };

export const loadLinkedFinanceCustomers = (connectionId: string): ComboboxLoader => async (search, offset) => {
  const response = await callAccountingConnectionNestAction({ action: 'linked-customers-page', connectionId, search, offset, limit: 50 });
  const data = asRecord(response.data);
  if (!response.ok || data?.success !== true || !Array.isArray(data.items)) throw new Error('خواندن مشتریان متصل ممکن نشد.');
  return {
    options: data.items.flatMap(raw => {
      const row = asRecord(raw);
      const id = readString(row?.id);
      const type = readString(row?.partyType);
      const code = readString(row?.code);
      // The option id carries the party type; ids alone are not unique across people and companies.
      return id && (type === 'PERSON' || type === 'COMPANY')
        ? [{ id: type + ':' + id, label: readString(row?.label) || id, ...(code ? { detail: 'کد حسابداری ' + persianDigits(code) } : {}) }]
        : [];
    }),
    nextOffset: typeof data.nextOffset === 'number' ? data.nextOffset : null,
  };
};

export const parseFinanceOption = (option: { id: string; label: string }): FinanceCustomerSelection | null => {
  const [type, id] = option.id.split(':');
  return (type === 'PERSON' || type === 'COMPANY') && id ? { id, label: option.label, type } : null;
};

export const CustomerFinanceReport = ({ connectionId, selection, canManage }: {
  connectionId: string; selection: { id: string; type: 'PERSON' | 'COMPANY' }; canManage: boolean;
}) => {
  const [report, setReport] = useState<Report>('SUMMARY');
  const [from, setFrom] = useState(() => isoDay(-30));
  const [to, setTo] = useState(() => isoDay(0));
  const [count, setCount] = useState('20');
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const start = Date.parse(from + 'T00:00:00.000Z');
  const end = Date.parse(to + 'T00:00:00.000Z');
  const validDates = Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end >= start && end - start < MAX_CARDEX_DAYS * 86400000;
  const validCount = /^\d+$/.test(count) && Number(count) >= 1 && Number(count) <= MAX_PROFORMA_COUNT;
  const reset = () => { generation.current += 1; setData(null); setError(null); setBusy(false); };

  const load = async (kind: Report) => {
    if (!canManage || (kind === 'CARDEX' && !validDates) || (kind === 'PROFORMAS' && !validCount)) return;
    const current = ++generation.current;
    setBusy(true); setData(null); setError(null);
    try {
      const response = await callAppRoute(ACCOUNTING_OUTBOUND_ROUTE, {
        action: 'customer-finance', connectionId, internalPartyId: selection.id, partyType: selection.type, report: kind,
        ...(kind === 'CARDEX' ? { from, to } : {}), ...(kind === 'PROFORMAS' ? { count: Number(count) } : {}),
      });
      if (current !== generation.current) return;
      const observation = asRecord(response.data.observation);
      if (!response.ok || response.data.success !== true || !observation || observation.report !== kind ||
          observation.connectionId !== connectionId || observation.certified !== false) {
        setError(FAILURE_MESSAGES[readString(response.data.code)] ?? 'گزارش دریافت نشد؛ دوباره تلاش کنید.');
        return;
      }
      setData(observation);
    } catch { if (current === generation.current) setError('ارتباط با سرور برقرار نشد.'); }
    finally { if (current === generation.current) setBusy(false); }
  };

  // Balance and credit load as soon as a customer is chosen; the other reports need input first.
  useEffect(() => {
    void load('SUMMARY');
    return () => { generation.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const moneyUnit = data ? unitLabel(data.moneyUnit) : null;
  return <section dir="rtl" aria-label="گزارش مالی مشتری" style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
    <div role="tablist" aria-label="نوع گزارش" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {REPORTS.map(item => <button type="button" role="tab" key={item.id} aria-selected={item.id === report}
        style={{ ...styles.button, ...(item.id === report ? styles.buttonPrimary : {}) }}
        onClick={() => { if (item.id === report) return; reset(); setReport(item.id); if (item.id === 'SUMMARY') void load('SUMMARY'); }}>{item.label}</button>)}
    </div>
    {report !== 'SUMMARY' && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
      {report === 'CARDEX' && <>
        <label style={{ ...styles.label, minWidth: 160 }}>از تاریخ<QuotationDateField label="از تاریخ" value={from} disabled={busy} onValueChange={value => { reset(); setFrom(value); }} /></label>
        <label style={{ ...styles.label, minWidth: 160 }}>تا تاریخ<QuotationDateField label="تا تاریخ" value={to} disabled={busy} onValueChange={value => { reset(); setTo(value); }} /></label>
      </>}
      {report === 'PROFORMAS' && <label style={{ ...styles.label, width: 140 }}>تعداد آخرین پیش‌فاکتورها<input type="number" min={1} max={MAX_PROFORMA_COUNT} step={1} style={styles.input} value={count} onChange={event => { reset(); setCount(event.target.value); }} /></label>}
      <PrimaryButton label={busy ? 'در حال دریافت…' : 'نمایش گزارش'} disabled={!canManage || busy || (report === 'CARDEX' && !validDates) || (report === 'PROFORMAS' && !validCount)} onClick={() => void load(report)} />
    </div>}
    {report === 'CARDEX' && !validDates && <span style={styles.meta}>بازه گردش حساب باید حداکثر {persianDigits(String(MAX_CARDEX_DAYS))} روز باشد و تاریخ پایان پس از تاریخ شروع باشد.</span>}
    {report === 'PROFORMAS' && !validCount && <span style={styles.meta}>در هر درخواست از CRM حداکثر {persianDigits(String(MAX_PROFORMA_COUNT))} پیش‌فاکتور نمایش داده می‌شود.</span>}
    {busy && report === 'SUMMARY' && <span role="status" style={styles.meta}>در حال دریافت مانده و اعتبار…</span>}
    {error && <InlineAlert tone="danger" title="دریافت گزارش">{error}</InlineAlert>}
    {data && <>
      <div style={styles.meta}>{moneyUnit ? 'مبالغ به ' + moneyUnit + ' · ' : ''}زمان دریافت: {displayTime(data.observedAt)}</div>
      {report === 'SUMMARY' && <NativeSettingsTable columns="minmax(140px, 220px) minmax(120px, 1fr)" aria-label="مانده و اعتبار" style={{ ...styles.table, maxWidth: 520 }}>
        <NativeSettingsBody>{[
          ['مانده حساب', amount(data.remain)],
          ['اعتبار دفتری', amount(data.bookCredit)],
          ['اعتبار چک', amount(data.chequeCredit)],
          ['مهلت تسویه (روز)', typeof data.settlementDays === 'number' ? shown(String(data.settlementDays)) : '—'],
        ].map(([label, value]) => <NativeSettingsRow key={label}><NativeSettingsCell style={{ ...compactCell, fontWeight: 600 }}>{label}</NativeSettingsCell><NativeSettingsCell style={{ ...compactCell, direction: 'ltr', textAlign: 'right' }}>{value}</NativeSettingsCell></NativeSettingsRow>)}</NativeSettingsBody>
      </NativeSettingsTable>}
      {report === 'CARDEX' && (rowsOf(data.rows).length === 0 ? <span style={styles.meta}>در این بازه گردشی ثبت نشده است.</span> :
        <div className="acct-table-scroll">
          <NativeSettingsTable columns="92px minmax(160px, 2fr) 100px 110px 110px 110px" aria-label="گردش حساب" style={{ ...styles.table, minWidth: 690 }}>
            <NativeSettingsHead><NativeSettingsRow>{['تاریخ', 'شرح', 'نوع سند', 'بدهکار', 'بستانکار', 'مانده'].map(label => <NativeSettingsHeader key={label} style={compactCell}>{label}</NativeSettingsHeader>)}</NativeSettingsRow></NativeSettingsHead>
            <NativeSettingsBody>{rowsOf(data.rows).map((row, i) => <NativeSettingsRow key={i}>{['shownDate', 'description', 'documentType', 'debitText', 'creditText', 'balanceText'].map(field => <NativeSettingsCell key={field} style={compactCell}>{shown(row[field])}</NativeSettingsCell>)}</NativeSettingsRow>)}</NativeSettingsBody>
          </NativeSettingsTable>
        </div>)}
      {report === 'PROFORMAS' && (rowsOf(data.rows).length === 0 ? <span style={styles.meta}>پیش‌فاکتوری برای این مشتری یافت نشد.</span> :
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>{rowsOf(data.rows).map(row => <details key={readString(row.externalDocumentId)}>
          <summary style={{ cursor: 'pointer', fontSize: 13 }}>پیش‌فاکتور {shown(row.externalDocumentId)}{readString(row.description) ? ' — ' + shown(row.description) : ''}</summary>
          <div className="acct-table-scroll"><NativeSettingsTable columns="repeat(4, minmax(90px, 1fr))" aria-label={'اقلام پیش‌فاکتور ' + readString(row.externalDocumentId)} style={{ ...styles.table, minWidth: 380 }}>
            <NativeSettingsHead><NativeSettingsRow>{['کد کالا', 'تعداد', 'قیمت', 'کد انبار'].map(label => <NativeSettingsHeader key={label} style={compactCell}>{label}</NativeSettingsHeader>)}</NativeSettingsRow></NativeSettingsHead>
            <NativeSettingsBody>{rowsOf(row.rows).map((detail, i) => <NativeSettingsRow key={i}>{['externalItemId', 'quantity', 'observedPrice', 'storageId'].map(field => <NativeSettingsCell key={field} style={compactCell}>{shown(typeof detail[field] === 'number' ? String(detail[field]) : detail[field])}</NativeSettingsCell>)}</NativeSettingsRow>)}</NativeSettingsBody>
          </NativeSettingsTable></div>
        </details>)}</div>)}
    </>}
  </section>;
};
