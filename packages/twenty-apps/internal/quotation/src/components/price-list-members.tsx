import { useEffect, useRef, useState } from 'react';
import { useFrontComponentExecutionContext, useRecordId, useLocale, msg, useTranslate } from 'twenty-sdk/front-component';
import { MoneyAmountInput } from 'src/components/money-amount-input';
import { QuotationDateField } from 'src/components/quotation-date-field';
import { runDestructiveConfirm } from 'src/components/shared/run-destructive-confirm';
import { priceListAmountText, priceListDateText, priceListDirection } from 'src/domain/catalog/price-list-presentation';
import { formatAsciiCompactForPeopleInput, completeDecimalFieldText } from 'src/domain/money/money-input-text';
import { loadPriceMembers, loadPriceCandidates, savePriceMember, removePriceMember, type Candidate, type Member, type PricePage } from 'src/data/price-list-membership-api';
import { useObjectNameSingular } from 'src/utils/use-object-name-singular';

const css = `
.plm { display:flex; flex-direction:column; gap:12px; font:inherit; color:var(--t-color-gray12); text-align:start; inline-size:100%; min-inline-size:0; max-inline-size:100%; padding:12px; container-type:inline-size; }
.plm *, .plm *::before, .plm *::after { box-sizing:border-box; }
.plm .plm-code,.plm .plm-number,.plm .plm-date { unicode-bidi:isolate; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
.plm .plm-code { direction:ltr; }
.plm .plm-search { flex:1 1 150px; min-inline-size:0; max-inline-size:100%; text-align:start; }
.plm .plm-actions { display:flex; align-items:center; justify-content:flex-end; gap:6px; flex-wrap:wrap; }
.plm .plm-primary { margin-inline-start:auto; }
.plm .plm-toolbar { align-items:center; }
.plm .plm-title { flex:1 1 100%; min-inline-size:0; max-inline-size:100%; overflow-wrap:anywhere; }
.plm .plm-bar > *, .plm .plm-box > * { min-inline-size:0; max-inline-size:100%; }
.plm button { white-space:normal; overflow-wrap:anywhere; }
@container (max-width: 350px) {
  .plm .plm-toolbar button { flex:1 1 120px; margin-inline-start:0; }
  .plm .plm-row.plm-member { grid-template-columns:minmax(0,1fr); }
  .plm .plm-pager { gap:4px; }
}
 .plm .plm-row.plm-member { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); align-items:center; gap:8px; }
.plm .plm-row.plm-member .plm-name { grid-column:1/-1; }
.plm .plm-row.plm-member .plm-actions { grid-column:1/-1; }
@container (min-width: 680px) {
  .plm .plm-row.plm-member { grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr) auto; }
  .plm .plm-row.plm-member .plm-name,.plm .plm-row.plm-member .plm-actions { grid-column:auto; }
}
.plm :is(button,input):focus-visible { outline:2px solid var(--t-color-blue9); outline-offset:2px; }
.plm .plm-pager { justify-content:space-between; }
.plm .plm-money { min-inline-size:0; display:flex; flex-wrap:wrap; align-items:baseline; gap:4px; }
.plm .plm-date-range { min-inline-size:0; display:flex; flex-wrap:wrap; gap:4px; }
.plm .plm-label { display:block; overflow-wrap:anywhere; }
.plm-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.plm input,.plm button { font: inherit; border: 1px solid var(--t-color-gray6); border-radius: 6px; padding: 7px 10px; background: var(--t-color-gray1); color: var(--t-color-gray12); }
.plm button { cursor:pointer; } .plm button:disabled { opacity: .5; cursor: default; }
.plm .plm-primary { background: var(--t-color-blue9); color: white; }
.plm .plm-danger { color: var(--t-color-red11); }
.plm .plm-box { border:1px solid var(--t-color-gray5); border-radius:8px; padding:12px; display:flex; flex-direction:column; gap:8px; }
.plm .plm-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; border-bottom:1px solid var(--t-color-gray4); padding-block:8px; padding-inline:0; }
.plm .plm-name { flex:1 1 160px; min-width:0; overflow-wrap:anywhere; }
.plm .plm-fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr)); gap:8px; }
.plm label { display:flex; flex-direction:column; gap:5px; min-inline-size:0; }
.plm label input { inline-size:100%; min-inline-size:0; }
.plm .plm-error { color:var(--t-color-red11); }
`;
const MESSAGES = {
  pagination: msg("صفحه‌بندی قیمت‌ها"),
  previous: msg("قبلی"),
  next: msg("بعدی"),
  records: msg("رکورد"),
  manage: msg("مدیریت قیمت‌ها"),
  refresh: msg("بارگذاری مجدد"),
  add: msg("افزودن کالا / خدمت"),
  inactive: msg("برای افزودن قیمت، فهرست باید فعال و دارای کد باشد."),
  searchLabel: msg("جستجوی کالا یا کد"),
  searchPlaceholder: msg("نام یا کد کالا"),
  search: msg("جستجو"),
  close: msg("بستن"),
  searching: msg("در حال جستجو…"),
  noCandidate: msg("کالایی پیدا نشد."),
  service: msg("خدمت"),
  product: msg("کالا"),
  select: msg("انتخاب"),
  editPrice: msg("ویرایش قیمت"),
  newPrice: msg("قیمت جدید"),
  amount: msg("مبلغ"),
  amountLabel: msg("مبلغ قیمت"),
  from: msg("معتبر از"),
  to: msg("معتبر تا"),
  save: msg("ذخیره قیمت"),
  cancel: msg("انصراف"),
  loading: msg("در حال بارگذاری قیمت‌ها…"),
  empty: msg("هنوز قیمتی برای این فهرست ثبت نشده است."),
  hidden: msg("کالای غیرقابل مشاهده"),
  until: msg("تا"),
  edit: msg("ویرایش"),
  remove: msg("حذف"),
  missing: msg("ابتدا یک فهرست قیمت را انتخاب کنید."),
  amountInvalid: msg("مبلغ معتبر را وارد کنید."),
  confirmTitle: msg("حذف قیمت از فهرست"),
  confirmBody: msg("فقط این قیمت حذف منطقی می‌شود؛ کالا و سایر قیمت‌ها باقی می‌مانند."),
  confirmButton: msg("حذف قیمت"),
};
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'عملیات انجام نشد.';
type Editor = { item: Candidate; priceId: string | null; version?: string; amount: string; from: string; to: string };
const exactText = (value: string) => formatAsciiCompactForPeopleInput(value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''));

const Pager = ({ page, total, busy, change, locale }: { page: number; total: number; busy: boolean; change: (page: number) => void; locale: string }) => {
  const { t } = useTranslate();
  const count = Math.max(1, Math.ceil(total / 20));
  return <div className="plm-bar plm-pager" role="navigation" aria-label={t(MESSAGES.pagination)}>
    <button type="button" disabled={busy || page <= 1} onClick={() => change(page - 1)}>{t(MESSAGES.previous)}</button>
    <span><span className="plm-number" dir="ltr">{page.toLocaleString(locale)} / {count.toLocaleString(locale)}</span> · {total.toLocaleString(locale)} {t(MESSAGES.records)}</span>
    <button type="button" disabled={busy || page >= count} onClick={() => change(page + 1)}>{t(MESSAGES.next)}</button>
  </div>;
};

const PriceListMembersPanel = ({ listId }: { listId: string }) => {
  const locale = useLocale();
  const { t } = useTranslate();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [members, setMembers] = useState<PricePage<Member> | null>(null);
  const [memberLoading, setMemberLoading] = useState(true);
  const [memberError, setMemberError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [candidatePage, setCandidatePage] = useState(1);
  const [searchRevision, setSearchRevision] = useState(0);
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
    void loadPriceMembers(listId, page).then(result => { if (live) { setMembers(result); if (result.page !== page) setPage(result.page); } })
      .catch(error => { if (live) setMemberError(errorMessage(error)); })
      .finally(() => { if (live) setMemberLoading(false); });
    return () => { live = false; };
  }, [listId, page, revision]);

  useEffect(() => {
    if (!pickerOpen) return;
    let live = true;
    setCandidateLoading(true); setCandidateError(''); setCandidates(null);
    void loadPriceCandidates(listId, candidatePage, search).then(result => { if (live) { setCandidates(result); if (result.page !== candidatePage) setCandidatePage(result.page); } })
      .catch(error => { if (live) setCandidateError(errorMessage(error)); })
      .finally(() => { if (live) setCandidateLoading(false); });
    return () => { live = false; };
  }, [listId, pickerOpen, candidatePage, search, revision, searchRevision]);

  const submitSearch = () => {
    if (saving || candidateLoading) return;
    setSearch(searchInput.trim());
    setCandidatePage(1);
    setSearchRevision(value => value + 1);
  };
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
    if (!amount.ok) { setMutationError(t(MESSAGES.amountInvalid)); return; }
    void run(async () => {
      await savePriceMember({ priceListId: listId, priceId: editor.priceId, expectedVersion: editor.version, itemId: editor.item.id, unitPriceExact: amount.value, validFrom: editor.from || null, validTo: editor.to || null });
      if (mounted.current) { setEditor(null); refresh(); }
    });
  };
  const remove = (row: Member) => void run(async () => {
    await runDestructiveConfirm({ title: t(MESSAGES.confirmTitle), subtitle: t(MESSAGES.confirmBody), confirmButtonText: t(MESSAGES.confirmButton) }, async () => {
      await removePriceMember(listId, row.id, row.version);
      if (mounted.current) { setEditor(null); refresh(); }
    });
  });
  const canAdd = !!members?.list.isActive && !!members.list.code;
  return <div className="plm" data-testid="price-list-members-panel" dir={priceListDirection(locale)} lang={locale}>
    <style>{css}</style>
    <div className="plm-bar plm-toolbar"><strong className="plm-name plm-title"><span dir="auto">{members?.list.name ?? t(MESSAGES.manage)}</span> <span dir="ltr" className="plm-code">{members?.list.currencyCode ?? ''}</span></strong>
      <button type="button" disabled={saving || memberLoading} onClick={refresh}>{t(MESSAGES.refresh)}</button>
      <button className="plm-primary" type="button" disabled={saving || !canAdd} onClick={() => { setPickerOpen(value => !value); setEditor(null); setMutationError(''); }}>{t(MESSAGES.add)}</button>
    </div>
    {members && !canAdd && <div role="status">{t(MESSAGES.inactive)}</div>}
    {mutationError && <div className="plm-error" role="alert">{mutationError}</div>}
    {pickerOpen && <div className="plm-box" data-testid="price-list-candidate-picker">
      <div className="plm-bar"><input className="plm-search" dir="auto" aria-label={t(MESSAGES.searchLabel)} placeholder={t(MESSAGES.searchPlaceholder)} maxLength={100} value={searchInput} onChange={event => setSearchInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent?.isComposing) submitSearch(); }} />
        <button type="button" disabled={saving || candidateLoading} onClick={submitSearch}>{t(MESSAGES.search)}</button>
        <button type="button" onClick={() => setPickerOpen(false)}>{t(MESSAGES.close)}</button></div>
      {candidateLoading && <span role="status">{t(MESSAGES.searching)}</span>}
      {candidateError && <div className="plm-error" role="alert">{candidateError}</div>}
      {candidates?.rows.length === 0 && <span>{t(MESSAGES.noCandidate)}</span>}
      {candidates?.rows.map(item => <div className="plm-row" key={item.id}><span className="plm-name"><span dir="auto">{item.name}</span> · <span className="plm-code" dir="ltr">{item.sku ?? '—'}</span> · {item.kind === 'SERVICE' ? t(MESSAGES.service) : t(MESSAGES.product)}</span>
        <button type="button" disabled={saving || !canAdd} onClick={() => { setEditor({ item, priceId: null, amount: '', from: '', to: '' }); setPickerOpen(false); setMutationError(''); }}>{t(MESSAGES.select)}</button></div>)}
      {candidates && <Pager page={candidates.page} total={candidates.total} busy={saving || candidateLoading} change={setCandidatePage} locale={locale} />}
    </div>}
    {editor && <div className="plm-box" data-testid="price-list-member-editor">
      <strong>{editor.priceId ? t(MESSAGES.editPrice) : t(MESSAGES.newPrice)} — <span dir="auto">{editor.item.name}</span></strong>
      <div className="plm-fields">
        <label><span>{t(MESSAGES.amount)} (<span className="plm-code" dir="ltr">{members?.list.currencyCode}</span>)</span><MoneyAmountInput aria-label={t(MESSAGES.amountLabel)} value={editor.amount} style={{ textAlign: priceListDirection(locale) === 'rtl' ? 'end' : 'start' }} onValueChange={amount => setEditor(value => value ? { ...value, amount } : value)} /></label>
        <label>{t(MESSAGES.from)}<QuotationDateField label={t(MESSAGES.from)} value={editor.from} disabled={saving} onValueChange={from => setEditor(value => value ? { ...value, from } : value)} /></label>
        <label>{t(MESSAGES.to)}<QuotationDateField label={t(MESSAGES.to)} value={editor.to} disabled={saving} onValueChange={to => setEditor(value => value ? { ...value, to } : value)} /></label>
      </div>
      <div className="plm-bar"><button className="plm-primary" type="button" disabled={saving || !canAdd} onClick={save}>{t(MESSAGES.save)}</button>
        <button type="button" disabled={saving} onClick={() => setEditor(null)}>{t(MESSAGES.cancel)}</button></div>
    </div>}
    <div className="plm-box" data-testid="price-list-member-rows" aria-busy={memberLoading}>
      {memberLoading && <span role="status">{t(MESSAGES.loading)}</span>}
      {memberError && <span role="alert" className="plm-error">{memberError}</span>}
      {members?.rows.length === 0 && <span>{t(MESSAGES.empty)}</span>}
      {members?.rows.map(row => <div className="plm-row plm-member" key={row.id}>
        <span className="plm-name"><span dir="auto">{row.item?.name ?? t(MESSAGES.hidden)}</span> · <span className="plm-code" dir="ltr">{row.item?.sku ?? '—'}</span></span>
        <span className="plm-money"><strong className="plm-number" dir="ltr">{priceListAmountText(row.unitPriceExact, locale)}</strong> <span className="plm-code" dir="ltr">{members.list.currencyCode}</span></span>
        <span className="plm-date-range"><span className="plm-date" dir="ltr">{priceListDateText(row.validFrom, locale)}</span> {t(MESSAGES.until)} <span className="plm-date" dir="ltr">{priceListDateText(row.validTo, locale)}</span></span>
        <div className="plm-actions">
        <button type="button" disabled={saving || !canAdd || !row.item} onClick={() => { if (row.item) { setPickerOpen(false); setMutationError(''); setEditor({ item: row.item, priceId: row.id, version: row.version, amount: exactText(row.unitPriceExact), from: row.validFrom ?? '', to: row.validTo ?? '' }); } }}>{t(MESSAGES.edit)}</button>
        <button className="plm-danger" type="button" disabled={saving} onClick={() => remove(row)}>{t(MESSAGES.remove)}</button>
        </div>
      </div>)}
      {members && <Pager page={members.page} total={members.total} busy={saving || memberLoading} change={setPage} locale={locale} />}
    </div>
  </div>;
};

export const PriceListMembers = () => {
  const locale = useLocale();
  const { t } = useTranslate();
  const recordId = useRecordId();
  const object = useObjectNameSingular();
  const selectedIds = useFrontComponentExecutionContext(context => {
    const ids = (context as { selectedRecordIds?: string[] | null } | null)?.selectedRecordIds;
    return Array.isArray(ids) ? ids : [];
  });
  const listId = recordId || (selectedIds.length === 1 ? selectedIds[0] : null);
  return listId && object === 'priceList'
    ? <PriceListMembersPanel key={listId} listId={listId} />
    : <div dir={priceListDirection(locale)} lang={locale}>{t(MESSAGES.missing)}</div>;
};
