import { useEffect, useRef, useState } from 'react';
import { useFrontComponentExecutionContext, useRecordId, useLocale } from 'twenty-sdk/front-component';
import { MoneyAmountInput } from 'src/components/money-amount-input';
import { QuotationDateField } from 'src/components/quotation-date-field';
import { runDestructiveConfirm } from 'src/components/shared/run-destructive-confirm';
import { formatAsciiCompactForPeopleInput, completeDecimalFieldText } from 'src/domain/money/money-input-text';
import { loadPriceMembers, loadPriceCandidates, savePriceMember, removePriceMember, type Candidate, type Member, type PricePage } from 'src/data/price-list-membership-api';
import { useObjectNameSingular } from 'src/utils/use-object-name-singular';

const css = `
.plm { display: flex; flex-direction: column; gap: 12px; font: inherit; color: var(--t-color-gray12); }
.plm-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.plm input,.plm button { font: inherit; border: 1px solid var(--t-color-gray6); border-radius: 6px; padding: 7px 10px; background: var(--t-color-gray1); color: var(--t-color-gray12); }
.plm button { cursor:pointer; } .plm button:disabled { opacity: .5; cursor: default; }
.plm .plm-primary { background: var(--t-color-blue9); color: white; }
.plm .plm-danger { color: var(--t-color-red11); }
.plm .plm-box { border:1px solid var(--t-color-gray5); border-radius:8px; padding:12px; display:flex; flex-direction:column; gap:8px; }
.plm .plm-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; border-bottom:1px solid var(--t-color-gray4); padding:8px 0; }
.plm .plm-name { flex:1 1 160px; min-width:0; overflow-wrap:anywhere; }
.plm .plm-fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:8px; }
.plm label { display:flex; flex-direction:column; gap:5px; min-width:0; }
.plm .plm-error { color:var(--t-color-red11); }
`;
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'عملیات انجام نشد.';
type Editor = { item: Candidate; priceId: string | null; version?: string; amount: string; from: string; to: string };
const dateText = (value: string | null, locale: string) => value ? new Intl.DateTimeFormat(locale.startsWith('fa') ? 'fa-IR-u-ca-persian' : locale, { dateStyle: 'short', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z')) : '—';
const exactText = (value: string) => formatAsciiCompactForPeopleInput(value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''));

const Pager = ({ page, total, busy, change }: { page: number; total: number; busy: boolean; change: (page: number) => void }) => {
  const count = Math.max(1, Math.ceil(total / 20));
  return <div className="plm-bar">
    <button type="button" disabled={busy || page <= 1} onClick={() => change(page - 1)}>قبلی</button>
    <span>{page.toLocaleString('fa-IR')} / {count.toLocaleString('fa-IR')} · {total.toLocaleString('fa-IR')} رکورد</span>
    <button type="button" disabled={busy || page >= count} onClick={() => change(page + 1)}>بعدی</button>
  </div>;
};

const PriceListMembersPanel = ({ listId }: { listId: string }) => {
  const locale = useLocale();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [members, setMembers] = useState<PricePage<Member> | null>(null);
  const [memberLoading, setMemberLoading] = useState(true);
  const [memberError, setMemberError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [candidatePage, setCandidatePage] = useState(1);
  const [candidates, setCandidates] = useState<PricePage<Candidate> | null>(null);
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [candidateError, setCandidateError] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState('');
  const latch = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  useEffect(() => {
    let live = true;
    setMemberLoading(true); setMemberError(''); setMembers(null);
    void loadPriceMembers(listId, page).then(result => { if (live) setMembers(result); })
      .catch(error => { if (live) setMemberError(errorMessage(error)); })
      .finally(() => { if (live) setMemberLoading(false); });
    return () => { live = false; };
  }, [listId, page, revision]);

  useEffect(() => {
    if (!pickerOpen) return;
    let live = true;
    setCandidateLoading(true); setCandidateError(''); setCandidates(null);
    void loadPriceCandidates(listId, candidatePage, search).then(result => { if (live) setCandidates(result); })
      .catch(error => { if (live) setCandidateError(errorMessage(error)); })
      .finally(() => { if (live) setCandidateLoading(false); });
    return () => { live = false; };
  }, [listId, pickerOpen, candidatePage, search, revision]);

  const refresh = () => { setRevision(value => value + 1); };
  const run = async (work: () => Promise<void>) => {
    if (latch.current) return;
    latch.current = true; setSaving(true); setMutationError('');
    try { await work(); } catch (error) { if (mounted.current) setMutationError(errorMessage(error)); }
    finally { latch.current = false; if (mounted.current) setSaving(false); }
  };
  const save = () => {
    if (!editor) return;
    const amount = completeDecimalFieldText(editor.amount, 'money');
    if (!amount.ok) { setMutationError('مبلغ معتبر را وارد کنید.'); return; }
    void run(async () => {
      await savePriceMember({ priceListId: listId, priceId: editor.priceId, expectedVersion: editor.version, itemId: editor.item.id, unitPriceExact: amount.value, validFrom: editor.from || null, validTo: editor.to || null });
      if (mounted.current) { setEditor(null); refresh(); }
    });
  };
  const remove = (row: Member) => void run(async () => {
    await runDestructiveConfirm({ title: 'حذف قیمت از فهرست', subtitle: 'فقط این قیمت حذف منطقی می‌شود؛ کالا و سایر قیمت‌ها باقی می‌مانند.', confirmButtonText: 'حذف قیمت' }, async () => {
      await removePriceMember(listId, row.id, row.version);
      if (mounted.current) { setEditor(null); refresh(); }
    });
  });
  const canAdd = !!members?.list.isActive && !!members.list.code;
  return <div className="plm" dir="rtl">
    <style>{css}</style>
    <div className="plm-bar"><strong className="plm-name">{members?.list.name ?? 'مدیریت قیمت‌ها'} {members?.list.currencyCode ?? ''}</strong>
      <button type="button" disabled={saving || memberLoading} onClick={refresh}>بارگذاری مجدد</button>
      <button className="plm-primary" type="button" disabled={saving || !canAdd} onClick={() => { setPickerOpen(value => !value); setEditor(null); setMutationError(''); }}>افزودن کالا / خدمت</button>
    </div>
    {members && !canAdd && <div role="status">برای افزودن قیمت، فهرست باید فعال و دارای کد باشد.</div>}
    {mutationError && <div className="plm-error" role="alert">{mutationError}</div>}
    {pickerOpen && <div className="plm-box">
      <div className="plm-bar"><input aria-label="جستجوی کالا یا کد" placeholder="نام یا کد کالا" maxLength={100} value={searchInput} onChange={event => setSearchInput(event.target.value)} />
        <button type="button" disabled={saving || candidateLoading} onClick={() => { setSearch(searchInput.trim()); setCandidatePage(1); }}>جستجو</button>
        <button type="button" onClick={() => setPickerOpen(false)}>بستن</button></div>
      {candidateLoading && <span role="status">در حال جستجو…</span>}
      {candidateError && <div className="plm-error" role="alert">{candidateError}</div>}
      {candidates?.rows.length === 0 && <span>کالایی پیدا نشد.</span>}
      {candidates?.rows.map(item => <div className="plm-row" key={item.id}><span className="plm-name">{item.name} · {item.sku ?? '—'} · {item.kind === 'SERVICE' ? 'خدمت' : 'کالا'}</span>
        <button type="button" disabled={saving || !canAdd} onClick={() => { setEditor({ item, priceId: null, amount: '', from: '', to: '' }); setPickerOpen(false); setMutationError(''); }}>انتخاب</button></div>)}
      {candidates && <Pager page={candidates.page} total={candidates.total} busy={saving || candidateLoading} change={setCandidatePage} />}
    </div>}
    {editor && <div className="plm-box">
      <strong>{editor.priceId ? 'ویرایش قیمت' : 'قیمت جدید'} — {editor.item.name}</strong>
      <div className="plm-fields">
        <label>مبلغ ({members?.list.currencyCode})<MoneyAmountInput aria-label="مبلغ قیمت" value={editor.amount} onValueChange={amount => setEditor(value => value ? { ...value, amount } : value)} /></label>
        <label>معتبر از<QuotationDateField label="معتبر از" value={editor.from} disabled={saving} onValueChange={from => setEditor(value => value ? { ...value, from } : value)} /></label>
        <label>معتبر تا<QuotationDateField label="معتبر تا" value={editor.to} disabled={saving} onValueChange={to => setEditor(value => value ? { ...value, to } : value)} /></label>
      </div>
      <div className="plm-bar"><button className="plm-primary" type="button" disabled={saving || !canAdd} onClick={save}>ذخیره قیمت</button>
        <button type="button" disabled={saving} onClick={() => setEditor(null)}>انصراف</button></div>
    </div>}
    <div className="plm-box">
      {memberLoading && <span role="status">در حال بارگذاری قیمت‌ها…</span>}
      {memberError && <span role="alert" className="plm-error">{memberError}</span>}
      {members?.rows.length === 0 && <span>هنوز قیمتی برای این فهرست ثبت نشده است.</span>}
      {members?.rows.map(row => <div className="plm-row" key={row.id}>
        <span className="plm-name">{row.item?.name ?? 'کالای غیرقابل مشاهده'} · {row.item?.sku ?? '—'}</span>
        <strong dir="ltr">{exactText(row.unitPriceExact)} {members.list.currencyCode}</strong>
        <span>{dateText(row.validFrom, locale)} تا {dateText(row.validTo, locale)}</span>
        <button type="button" disabled={saving || !canAdd || !row.item} onClick={() => { if (row.item) { setPickerOpen(false); setMutationError(''); setEditor({ item: row.item, priceId: row.id, version: row.version, amount: exactText(row.unitPriceExact), from: row.validFrom ?? '', to: row.validTo ?? '' }); } }}>ویرایش</button>
        <button className="plm-danger" type="button" disabled={saving} onClick={() => remove(row)}>حذف</button>
      </div>)}
      {members && <Pager page={members.page} total={members.total} busy={saving || memberLoading} change={setPage} />}
    </div>
  </div>;
};

export const PriceListMembers = () => {
  const recordId = useRecordId();
  const object = useObjectNameSingular();
  const selectedIds = useFrontComponentExecutionContext(context => {
    const ids = (context as { selectedRecordIds?: string[] | null } | null)?.selectedRecordIds;
    return Array.isArray(ids) ? ids : [];
  });
  const listId = recordId || (selectedIds.length === 1 ? selectedIds[0] : null);
  return listId && object === 'priceList'
    ? <PriceListMembersPanel key={listId} listId={listId} />
    : <div dir="rtl">ابتدا یک فهرست قیمت را انتخاب کنید.</div>;
};
