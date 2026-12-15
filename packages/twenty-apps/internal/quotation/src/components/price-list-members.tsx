import { useEffect, useRef, useState } from 'react';
import { msg, useLocale, useRecordId, useTranslate } from 'twenty-sdk/front-component';

import { MoneyAmountInput } from 'src/components/money-amount-input';
import { QuotationDateField } from 'src/components/quotation-date-field';
import { confirmDestructiveAction } from 'src/components/shared/confirm-destructive-action';
import { loadPriceCandidates, type Candidate } from 'src/data/price-list-membership-api';
import {
  createPriceListVersion,
  loadPriceListWorkspace,
  publishPriceListVersion,
  savePriceListVersion,
  type PriceListVersion,
  type PriceListWorkspace,
  type PriceWorkspaceRow,
} from 'src/data/price-list-version-api';
import {
  priceListDirection,
  priceVersionPeriodText,
  priceVersionVisual,
} from 'src/domain/catalog/price-list-presentation';
import { planPriceListPublication, toExactMoney } from 'src/domain/catalog/price-list-version-plan';
import { formatAsciiCompactForPeopleInput } from 'src/domain/money/money-input-text';
import { useObjectNameSingular } from 'src/utils/use-object-name-singular';

const css = `
.plw{display:flex;flex-direction:column;gap:12px;color:#20242b;font:14px Tahoma,Arial,sans-serif;line-height:1.75;text-align:start;inline-size:100%;min-inline-size:0;padding:12px;container-type:inline-size}
.plw *,.plw *::before,.plw *::after{box-sizing:border-box}
.plw button,.plw input,.plw select{font:inherit}
.plw button{cursor:pointer;border:1px solid #d5d9df;background:#fff;color:#252a34;border-radius:7px;padding:8px 13px}
.plw button:disabled{opacity:.42;cursor:not-allowed}
.plw button.primary{background:#242932;color:#fff;border-color:#242932}
.plw button.danger{color:#a52c36}
.plw .panel{background:#fff;border:1px solid #e0e3e8;border-radius:12px;padding:16px}
.plw .head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap}
.plw h1{margin:0;font-size:20px;line-height:1.4}
.plw .muted{color:#686e78;font-size:13px}
.plw .code{unicode-bidi:isolate;direction:ltr}
.plw .pill{border-radius:999px;padding:2px 10px;font-size:12px;background:#f1f2f4;color:#3c4250}
.plw .pill.current{background:#e6f1e9;color:#295d3e}
.plw .pill.scheduled{background:#e9edf7;color:#395483}
.plw .versionbar{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-top:16px;padding:12px;background:#f8f9fb;border:1px solid #e8eaee;border-radius:8px}
.plw .versionmeta{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.plw select{border:1px solid #d4d8df;background:#fff;border-radius:6px;padding:8px;color:#20242b;max-width:100%}
.plw .metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px}
.plw .metric{border:1px solid #e8eaee;border-radius:8px;padding:10px}
.plw .metric b{display:block;font-size:18px}
.plw .toolbar,.plw .footer{display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}
.plw table{width:100%;border-collapse:collapse;margin-top:8px}
.plw th,.plw td{border-bottom:1px solid #eceff3;padding:8px;text-align:start;vertical-align:middle}
.plw .amount{min-inline-size:140px}
.plw .readonly input{background:#f5f6f8;color:#555d69}
.plw .status{min-height:1.4em}
.plw .error{color:#a52c36}
.plw .backdrop{position:fixed;inset:0;background:rgba(20,24,31,.35);display:flex;align-items:center;justify-content:center;padding:16px;z-index:20}
.plw .dialog{background:#fff;border-radius:12px;width:min(640px,100%);max-height:min(80vh,720px);overflow:auto;padding:16px;display:flex;flex-direction:column;gap:10px}
.plw .choice{display:flex;align-items:center;gap:10px;padding:9px 0;cursor:pointer;text-align:right}
.plw .choice input[type=radio],.plw .choice input[type=checkbox]{flex:0 0 17px;width:17px;height:17px;margin:0;padding:0;accent-color:#252a34;cursor:pointer}
.plw .choice input:focus{outline:none}
.plw .choice input:focus-visible{outline:2px solid #537bc0;outline-offset:3px}
.plw .dategrid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.plw .notice{padding:10px 12px;background:#f5f6f8;border-radius:7px;font-size:13px}
.plw :is(button,input,select):focus-visible{outline:2px solid #537bc0;outline-offset:2px}
@media(max-width:600px){.plw .metrics,.plw .dategrid{grid-template-columns:1fr}.plw .versionbar,.plw .versionmeta{align-items:stretch}.plw .versionmeta{width:100%}}
`;

const MESSAGES = {
  missing: msg('ابتدا یک فهرست قیمت را انتخاب کنید.'),
  loading: msg('در حال بارگذاری قیمت‌ها…'),
  code: msg('کد'),
  versionLabel: msg('نسخه قیمت‌ها'),
  history: msg('تاریخچه نسخه‌ها'),
  newVersion: msg('＋ نسخه جدید'),
  draftFirst: msg('ابتدا پیش‌نویس موجود را تکمیل کنید.'),
  draftDates: msg('تاریخ اعتبار هنگام انتشار تعیین می‌شود'),
  items: msg('کالا و خدمت'),
  priced: msg('قیمت‌گذاری شده'),
  incomplete: msg('نیازمند تکمیل'),
  add: msg('＋ افزودن کالاها و خدمات'),
  bulk: msg('تعیین قیمت گروهی'),
  removeSelected: msg('حذف انتخاب‌شده‌ها'),
  table: msg('قیمت کالاها و خدمات'),
  selectPage: msg('انتخاب همه ردیف‌های این صفحه'),
  item: msg('کالا/خدمت'),
  unitPrice: msg('قیمت واحد'),
  empty: msg('هنوز کالا یا خدمتی اضافه نشده است.'),
  rowCount: msg('ردیف در فهرست قیمت'),
  save: msg('ذخیره قیمت‌ها'),
  publish: msg('انتشار نسخه'),
  saveFirst: msg('ابتدا قیمت‌ها را ذخیره کنید.'),
  completeFirst: msg('ابتدا همه قیمت‌ها را تکمیل کنید.'),
  saved: msg('قیمت‌ها ذخیره شد.'),
  published: msg('نسخه منتشر شد.'),
  created: msg('پیش‌نویس جدید ایجاد شد.'),
  added: msg('کالاها و خدمات به پیش‌نویس اضافه شدند.'),
  removed: msg('ردیف‌های انتخاب‌شده از پیش‌نویس حذف شدند.'),
  kept: msg('تغییرات ذخیره‌نشده در این پیش‌نویس باقی مانده‌اند.'),
  amountRequired: msg('صفر با مبلغ خالی متفاوت است.'),
  pickerTitle: msg('افزودن کالاها و خدمات'),
  search: msg('جستجوی نام یا کد'),
  selectEligible: msg('انتخاب همه موارد مجاز این صفحه'),
  already: msg('در فهرست موجود است'),
  addCount: msg('افزودن موارد انتخاب‌شده'),
  bulkTitle: msg('تعیین قیمت گروهی'),
  sharedPrice: msg('قیمت واحد مشترک'),
  overwrite: msg('جایگزینی قیمت‌های قبلی انتخاب‌شده'),
  zeroValid: msg('صفر معتبر است.'),
  applyBulk: msg('اعمال روی انتخاب‌شده‌ها'),
  removeTitle: msg('حذف از فهرست قیمت'),
  removeBody: msg('کالا یا خدمت از کاتالوگ حذف نمی‌شود.'),
  removeButton: msg('حذف ردیف‌ها'),
  historyTitle: msg('تاریخچه نسخه‌ها'),
  identity: msg('هویت فهرست و ارتباط آن با مشتریان در همه نسخه‌ها ثابت است.'),
  view: msg('مشاهده'),
  basis: msg('تاریخ مبنا'),
  newTitle: msg('ایجاد نسخه جدید'),
  copy: msg('کپی کالاها و قیمت‌های نسخه انتخاب‌شده'),
  emptyStart: msg('شروع با فهرست خالی'),
  publishedNote: msg('این نسخه فقط قابل مشاهده است. برای افزودن، تغییر یا حذف قیمت، نسخه جدید بسازید.'),
  draftNote: msg('نسخه جدید پیش‌نویس است و تا زمان انتشار بر قیمت فروش اثر نمی‌گذارد.'),
  createDraft: msg('ایجاد پیش‌نویس'),
  publishTitle: msg('انتشار نسخه'),
  start: msg('شروع اعتبار'),
  end: msg('پایان اعتبار'),
  endOptional: msg('اختیاری'),
  confirmChange: msg('تغییر بازه اعتبار / فاصله زمانی را تأیید می‌کنم.'),
  confirmPublish: msg('تأیید و انتشار'),
  cancel: msg('انصراف'),
  close: msg('بستن'),
  previous: msg('قبلی'),
  next: msg('بعدی'),
  status: msg('وضعیت'),
  draft: msg('پیش‌نویس'),
  active: msg('فعال'),
  scheduled: msg('زمان‌بندی‌شده'),
  ended: msg('پایان‌یافته'),
  noCandidate: msg('کالایی پیدا نشد.'),
  product: msg('کالا'),
  service: msg('خدمت'),
};

const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'عملیات انجام نشد.';
const displayAmount = (exact: string) => formatAsciiCompactForPeopleInput(exact.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, ''));
const visualLabel = (visual: ReturnType<typeof priceVersionVisual>, labels: { draft: string; active: string; scheduled: string; ended: string }) =>
  visual === 'draft' ? labels.draft : visual === 'scheduled' ? labels.scheduled : visual === 'ended' ? labels.ended : labels.active;

type DraftRow = {
  key: string;
  id: string;
  itemId: string;
  item: PriceWorkspaceRow['item'];
  amountText: string;
  savedExact: string | null;
};

const toDraft = (row: PriceWorkspaceRow): DraftRow => ({
  key: row.id,
  id: row.id,
  itemId: row.itemId,
  item: row.item,
  amountText: displayAmount(row.unitPriceExact),
  savedExact: row.unitPriceExact,
});

const rowName = (row: DraftRow) => row.item?.name ?? row.itemId;

const PriceListWorkspacePanel = ({ listId }: { listId: string }) => {
  const locale = useLocale();
  const { t } = useTranslate();
  const stash = useRef(new Map<string, DraftRow[]>());
  const [workspace, setWorkspace] = useState<PriceListWorkspace | null>(null);
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [dirty, setDirty] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<'picker' | 'bulk' | 'history' | 'create' | 'publish' | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [candidatePage, setCandidatePage] = useState(1);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [candidateTotal, setCandidateTotal] = useState(0);
  const [picked, setPicked] = useState<Candidate[]>([]);
  const [bulkAmount, setBulkAmount] = useState('');
  const [overwrite, setOverwrite] = useState(false);
  const [copyMode, setCopyMode] = useState<'copy' | 'empty'>('copy');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [effectiveTo, setEffectiveTo] = useState('');
  const [confirmTransition, setConfirmTransition] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyWorkspace = (next: PriceListWorkspace, kept?: DraftRow[]) => {
    setWorkspace(next);
    setRows(kept ?? next.rows.map(toDraft));
    setDirty(Boolean(kept));
    setPage(1);
    setSelected([]);
  };

  const load = async (versionId?: string | null, kept?: DraftRow[]) => {
    setLoading(true);
    setError('');
    try {
      const next = await loadPriceListWorkspace(listId, versionId);
      applyWorkspace(next, kept);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
    // The workspace is loaded for the record the host selected.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listId]);

  useEffect(() => {
    if (dialog !== 'picker') return;
    let cancelled = false;
    void loadPriceCandidates(listId, candidatePage, search).then((result) => {
      if (cancelled) return;
      setCandidates(result.rows);
      setCandidateTotal(result.total);
    }).catch((caught: unknown) => { if (!cancelled) setError(errorMessage(caught)); });
    return () => { cancelled = true; };
  }, [dialog, listId, candidatePage, search]);

  if (loading && !workspace) return <section className="plw" data-testid="price-list-members-panel"><style>{css}</style><p>{t(MESSAGES.loading)}</p></section>;
  if (!workspace) return <section className="plw" data-testid="price-list-members-panel"><style>{css}</style><p className="error" role="alert">{error || t(MESSAGES.missing)}</p></section>;

  const current = workspace.versions.find((version) => version.id === workspace.currentVersionId) ?? workspace.versions[0];
  if (!current) return <section className="plw" data-testid="price-list-members-panel"><style>{css}</style><p className="error" role="alert">{error}</p></section>;
  const direction = priceListDirection(locale);
  const labels = { draft: t(MESSAGES.draft), active: t(MESSAGES.active), scheduled: t(MESSAGES.scheduled), ended: t(MESSAGES.ended) };
  const visual = priceVersionVisual(current, workspace.today);
  const draftOpen = workspace.versions.some((version) => version.state === 'DRAFT');
  const pageCount = Math.max(1, Math.ceil(rows.length / workspace.pageSize));
  const safePage = Math.min(page, pageCount);
  const pageRows = rows.slice((safePage - 1) * workspace.pageSize, safePage * workspace.pageSize);
  const priced = rows.filter((row) => toExactMoney(row.amountText) !== null).length;
  const missing = rows.length - priced;
  const editable = workspace.editable && !busy;
  const selectedRows = rows.filter((row) => selected.includes(row.key));
  const selectedHaveAmounts = selectedRows.some((row) => row.amountText.trim() !== '');
  const presentIds = new Set(rows.map((row) => row.itemId));
  const published = workspace.versions.filter((version) => version.state === 'PUBLISHED');
  const plan = planPriceListPublication({ today: workspace.today, effectiveFrom, effectiveTo: effectiveTo || null, published });
  const planError = plan.ok ? '' : plan.code === 'PRICE_VERSION_OVERLAP'
    ? 'بازه اعتبار با نسخه منتشرشده دیگری تداخل دارد.'
    : plan.code === 'PRICE_VERSION_RANGE_INVALID'
      ? 'تاریخ پایان نباید قبل از شروع باشد.'
      : plan.code === 'PRICE_VERSION_START_BEFORE_TODAY'
        ? 'تاریخ شروع نباید قبل از امروز باشد.'
        : effectiveFrom || effectiveTo ? 'تاریخ را کامل و معتبر وارد کنید.' : '';

  const remember = (versionId: string) => { if (dirty) stash.current.set(versionId, rows); };
  const showVersion = (versionId: string) => {
    remember(current.id);
    const kept = stash.current.get(versionId);
    setDialog(null);
    if (kept) {
      setWorkspace({ ...workspace, currentVersionId: versionId });
      setRows(kept);
      setDirty(true);
      setPage(1);
      setMessage(t(MESSAGES.kept));
      return;
    }
    void load(versionId);
  };
  const changeAmount = (key: string, amountText: string) => {
    setRows((currentRows) => currentRows.map((row) => row.key === key ? { ...row, amountText } : row));
    setDirty(true);
    setMessage('');
  };
  const save = async () => {
    const payload = [];
    for (const row of rows) {
      const unitPriceExact = toExactMoney(row.amountText);
      if (unitPriceExact === null) {
        setError(`قیمت ${rowName(row)} را وارد کنید. ${t(MESSAGES.amountRequired)}`);
        return;
      }
      payload.push({ itemId: row.itemId, unitPriceExact });
    }
    setBusy(true);
    setError('');
    try {
      await savePriceListVersion({ priceListId: listId, versionId: current.id, expectedUpdatedAt: current.updatedAt, rows: payload });
      stash.current.delete(current.id);
      setMessage(t(MESSAGES.saved));
      setDirty(false);
      await load(current.id);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };
  const publish = async () => {
    if (!plan.ok) return;
    setBusy(true);
    setError('');
    try {
      await publishPriceListVersion({
        priceListId: listId,
        versionId: current.id,
        effectiveFrom: plan.effectiveFrom,
        effectiveTo: plan.effectiveTo,
        confirmTransition: plan.notes.length > 0 ? confirmTransition : false,
      });
      stash.current.delete(current.id);
      setDialog(null);
      setMessage(t(MESSAGES.published));
      await load(current.id);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };
  const createVersion = async () => {
    setBusy(true);
    setError('');
    try {
      const next = await createPriceListVersion({ priceListId: listId, copyFromVersionId: copyMode === 'copy' ? current.id : null, mode: copyMode });
      stash.current.delete(next.currentVersionId);
      applyWorkspace(next);
      setDialog(null);
      setMessage(t(MESSAGES.created));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };
  const addPicked = () => {
    const additions = picked.filter((item) => !presentIds.has(item.id));
    if (!additions.length) return;
    setRows((currentRows) => [...currentRows, ...additions.map((item) => ({
      key: `new-${item.id}`,
      id: `new-${item.id}`,
      itemId: item.id,
      item,
      amountText: '',
      savedExact: null,
    }))]);
    setDirty(true);
    setPicked([]);
    setDialog(null);
    setMessage(t(MESSAGES.added));
  };
  const applyBulk = () => {
    const exactAmount = toExactMoney(bulkAmount);
    if (exactAmount === null) {
      setError(t(MESSAGES.amountRequired));
      return;
    }
    const display = displayAmount(exactAmount);
    const count = rows.filter((row) => selected.includes(row.key) && (overwrite || row.amountText.trim() === '')).length;
    setRows((currentRows) => currentRows.map((row) => selected.includes(row.key) && (overwrite || row.amountText.trim() === '') ? { ...row, amountText: display } : row));
    setDirty(true);
    setDialog(null);
    setBulkAmount('');
    setOverwrite(false);
    setMessage(`قیمت ${count.toLocaleString(locale)} ردیف در پیش‌نویس تغییر کرد.`);
  };
  const removeSelected = async () => {
    const result = await confirmDestructiveAction({ title: t(MESSAGES.removeTitle), subtitle: t(MESSAGES.removeBody), confirmButtonText: t(MESSAGES.removeButton) });
    if (result !== 'confirm') return;
    setRows((currentRows) => currentRows.filter((row) => !selected.includes(row.key)));
    setSelected([]);
    setDirty(true);
    setMessage(t(MESSAGES.removed));
  };
  const eligible = candidates.filter((item) => !presentIds.has(item.id));
  const candidatePages = Math.max(1, Math.ceil(candidateTotal / 20));

  return (
    <section className="plw" dir={direction} data-testid="price-list-members-panel">
      <style>{css}</style>
      <div className="panel">
        <header className="head">
          <div>
            <h1>{workspace.list.name}</h1>
            <p className="muted">{t(MESSAGES.code)}: <span className="code">{workspace.list.code}</span> · {workspace.list.currencyName}</p>
          </div>
          <span className={`pill ${visual === 'current' ? 'current' : ''} ${visual === 'scheduled' ? 'scheduled' : ''}`}>{visualLabel(visual, labels)}</span>
        </header>
        <div className="versionbar">
          <div className="versionmeta">
            <label htmlFor="price-version">{t(MESSAGES.versionLabel)}</label>
            <select id="price-version" aria-label={t(MESSAGES.versionLabel)} value={current.id} onChange={(event) => showVersion(event.target.value)}>
              {workspace.versions.map((version) => <option key={version.id} value={version.id}>{version.name} · {visualLabel(priceVersionVisual(version, workspace.today), labels)}</option>)}
            </select>
            <span className="muted">{current.state === 'DRAFT' && current.effectiveFrom === null ? t(MESSAGES.draftDates) : priceVersionPeriodText(current, locale)}</span>
          </div>
          <div className="toolbar">
            <button type="button" onClick={() => setDialog('history')}>{t(MESSAGES.history)}</button>
            <button type="button" className="primary" disabled={draftOpen || busy} title={draftOpen ? t(MESSAGES.draftFirst) : undefined} onClick={() => { setCopyMode('copy'); setDialog('create'); }}>{t(MESSAGES.newVersion)}</button>
          </div>
        </div>
        <div className="metrics">
          <div className="metric"><span>{t(MESSAGES.items)}</span><b>{rows.length.toLocaleString(locale)}</b></div>
          <div className="metric"><span>{t(MESSAGES.priced)}</span><b>{priced.toLocaleString(locale)}</b></div>
          <div className="metric"><span>{t(MESSAGES.incomplete)}</span><b>{missing.toLocaleString(locale)}</b></div>
        </div>
        {!editable ? <p className="notice">{t(MESSAGES.publishedNote)}</p> : null}
        {editable ? <div className="toolbar">
          <button type="button" className="primary" onClick={() => { setPicked([]); setDialog('picker'); }}>{t(MESSAGES.add)}</button>
          <button type="button" disabled={!selected.length} onClick={() => { setBulkAmount(''); setOverwrite(false); setDialog('bulk'); }}>{t(MESSAGES.bulk)}</button>
          <button type="button" className="danger" disabled={!selected.length} onClick={() => void removeSelected()}>{t(MESSAGES.removeSelected)}</button>
        </div> : null}
        <table aria-label={t(MESSAGES.table)} data-testid="price-list-member-rows">
          <thead>
            <tr>
              <th>{editable ? <input type="checkbox" aria-label={t(MESSAGES.selectPage)} checked={pageRows.length > 0 && pageRows.every((row) => selected.includes(row.key))} onChange={(event) => {
                const keys = pageRows.map((row) => row.key);
                setSelected((currentKeys) => event.target.checked ? [...new Set([...currentKeys, ...keys])] : currentKeys.filter((key) => !keys.includes(key)));
              }} /> : null}</th>
              <th>{t(MESSAGES.item)}</th>
              <th>{t(MESSAGES.unitPrice)} ({workspace.list.currencyName})</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? <tr><td colSpan={3}>{t(MESSAGES.empty)}</td></tr> : pageRows.map((row) => (
              <tr key={row.key} className="plm-member" data-testid="price-list-member-row">
                <td>{editable ? <input type="checkbox" aria-label={rowName(row)} checked={selected.includes(row.key)} onChange={(event) => setSelected((currentKeys) => event.target.checked ? [...currentKeys, row.key] : currentKeys.filter((key) => key !== row.key))} /> : null}</td>
                <td>{rowName(row)}{row.item?.sku ? <span className="muted code"> {row.item.sku}</span> : null}</td>
                <td className={editable ? 'amount' : 'amount readonly'}><MoneyAmountInput aria-label={`${t(MESSAGES.unitPrice)} ${rowName(row)}`} value={row.amountText} readOnly={!editable} onValueChange={(value) => changeAmount(row.key, value)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="footer">
          <span>{rows.length.toLocaleString(locale)} {t(MESSAGES.rowCount)}</span>
          <div className="toolbar">
            {pageCount > 1 ? <>
              <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>{t(MESSAGES.previous)}</button>
              <span className="code">{safePage.toLocaleString(locale)} / {pageCount.toLocaleString(locale)}</span>
              <button type="button" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}>{t(MESSAGES.next)}</button>
            </> : null}
            {editable ? <>
              <button type="button" className="primary" disabled={!dirty || busy} onClick={() => void save()}>{t(MESSAGES.save)}</button>
              <button type="button" disabled={dirty || missing > 0 || rows.length === 0 || busy} title={dirty ? t(MESSAGES.saveFirst) : missing > 0 ? t(MESSAGES.completeFirst) : undefined} onClick={() => { setEffectiveFrom(''); setEffectiveTo(''); setConfirmTransition(false); setDialog('publish'); }}>{t(MESSAGES.publish)}</button>
            </> : null}
          </div>
        </div>
        <p className="status" role="status">{message}</p>
        {error ? <p className="error" role="alert">{error}</p> : null}
      </div>
      {dialog ? <div className="backdrop"><div className="dialog" role="dialog" aria-modal="true">
        {dialog === 'picker' ? <div data-testid="price-list-candidate-picker">
          <h2>{t(MESSAGES.pickerTitle)}</h2>
          <input aria-label={t(MESSAGES.search)} placeholder={t(MESSAGES.search)} value={searchInput} onChange={(event) => {
            const value = event.target.value;
            setSearchInput(value);
            if (searchTimer.current) clearTimeout(searchTimer.current);
            searchTimer.current = setTimeout(() => { setSearch(value); setCandidatePage(1); }, 250);
          }} />
          <label className="choice"><input type="checkbox" aria-label={t(MESSAGES.selectEligible)} checked={eligible.length > 0 && eligible.every((item) => picked.some((chosen) => chosen.id === item.id))} onChange={(event) => {
            setPicked((currentItems) => event.target.checked
              ? [...currentItems, ...eligible.filter((item) => !currentItems.some((chosen) => chosen.id === item.id))]
              : currentItems.filter((item) => !eligible.some((candidate) => candidate.id === item.id)));
          }} />{t(MESSAGES.selectEligible)}</label>
          {candidates.length === 0 ? <p>{t(MESSAGES.noCandidate)}</p> : candidates.map((item) => (
            <label className="choice" key={item.id}><input type="checkbox" disabled={presentIds.has(item.id)} checked={picked.some((chosen) => chosen.id === item.id)} onChange={(event) => setPicked((currentItems) => event.target.checked ? [...currentItems, item] : currentItems.filter((chosen) => chosen.id !== item.id))} />{item.name} <span className="code">{item.sku}</span> <span className="muted">{item.kind === 'SERVICE' ? t(MESSAGES.service) : t(MESSAGES.product)}{presentIds.has(item.id) ? ` · ${t(MESSAGES.already)}` : ''}</span></label>
          ))}
          <div className="toolbar"><span>{candidateTotal.toLocaleString(locale)} · {candidatePage.toLocaleString(locale)} / {candidatePages.toLocaleString(locale)}</span><button type="button" disabled={candidatePage <= 1} onClick={() => setCandidatePage(candidatePage - 1)}>{t(MESSAGES.previous)}</button><button type="button" disabled={candidatePage >= candidatePages} onClick={() => setCandidatePage(candidatePage + 1)}>{t(MESSAGES.next)}</button></div>
          <div className="toolbar"><button type="button" onClick={() => setDialog(null)}>{t(MESSAGES.cancel)}</button><button type="button" className="primary" disabled={!picked.length} onClick={addPicked}>{t(MESSAGES.addCount)}</button></div>
        </div> : null}
        {dialog === 'bulk' ? <>
          <h2>{t(MESSAGES.bulkTitle)}</h2>
          <label>{t(MESSAGES.sharedPrice)}<MoneyAmountInput aria-label={t(MESSAGES.sharedPrice)} value={bulkAmount} onValueChange={setBulkAmount} /></label>
          <p className="muted">{t(MESSAGES.zeroValid)}</p>
          {selectedHaveAmounts ? <label className="choice"><input type="checkbox" checked={overwrite} onChange={(event) => setOverwrite(event.target.checked)} />{t(MESSAGES.overwrite)}</label> : null}
          <div className="toolbar"><button type="button" onClick={() => setDialog(null)}>{t(MESSAGES.cancel)}</button><button type="button" className="primary" onClick={applyBulk}>{t(MESSAGES.applyBulk)}</button></div>
        </> : null}
        {dialog === 'history' ? <>
          <h2>{t(MESSAGES.historyTitle)}</h2>
          <p>{t(MESSAGES.identity)} <span className="code">{workspace.list.code}</span></p>
          <table>
            <thead><tr><th>{t(MESSAGES.versionLabel)}</th><th>{t(MESSAGES.status)}</th><th>{t(MESSAGES.start)}</th><th></th></tr></thead>
            <tbody>{workspace.versions.map((version: PriceListVersion) => <tr key={version.id}><td>{version.name}</td><td>{visualLabel(priceVersionVisual(version, workspace.today), labels)}</td><td>{priceVersionPeriodText(version, locale)}</td><td><button type="button" onClick={() => showVersion(version.id)}>{t(MESSAGES.view)}</button></td></tr>)}</tbody>
          </table>
          <p className="muted">{t(MESSAGES.basis)}: {workspace.today}</p>
          <button type="button" onClick={() => setDialog(null)}>{t(MESSAGES.close)}</button>
        </> : null}
        {dialog === 'create' ? <>
          <h2>{t(MESSAGES.newTitle)}</h2>
          <label className="choice"><input type="radio" name="price-version-mode" checked={copyMode === 'copy'} onChange={() => setCopyMode('copy')} />{t(MESSAGES.copy)}</label>
          <label className="choice"><input type="radio" name="price-version-mode" checked={copyMode === 'empty'} onChange={() => setCopyMode('empty')} />{t(MESSAGES.emptyStart)}</label>
          <p className="muted">{t(MESSAGES.draftNote)}</p>
          <div className="toolbar"><button type="button" onClick={() => setDialog(null)}>{t(MESSAGES.cancel)}</button><button type="button" className="primary" disabled={busy} onClick={() => void createVersion()}>{t(MESSAGES.createDraft)}</button></div>
        </> : null}
        {dialog === 'publish' ? <>
          <h2>{t(MESSAGES.publishTitle)}</h2>
          <div className="dategrid">
            <QuotationDateField label={t(MESSAGES.start)} value={effectiveFrom} disabled={busy} onValueChange={(value) => { setEffectiveFrom(value); setConfirmTransition(false); }} />
            <QuotationDateField label={`${t(MESSAGES.end)} (${t(MESSAGES.endOptional)})`} value={effectiveTo} disabled={busy} onValueChange={(value) => { setEffectiveTo(value); setConfirmTransition(false); }} />
          </div>
          {plan.ok && plan.notes.length ? <div className="notice">{plan.notes.join(' ')}<label className="choice"><input type="checkbox" checked={confirmTransition} onChange={(event) => setConfirmTransition(event.target.checked)} />{t(MESSAGES.confirmChange)}</label></div> : null}
          {planError ? <p className="error">{planError}</p> : null}
          <div className="toolbar"><button type="button" onClick={() => setDialog(null)}>{t(MESSAGES.cancel)}</button><button type="button" className="primary" disabled={!plan.ok || (plan.ok && plan.notes.length > 0 && !confirmTransition) || busy} onClick={() => void publish()}>{t(MESSAGES.confirmPublish)}</button></div>
        </> : null}
      </div></div> : null}
    </section>
  );
};

export const PriceListMembers = () => {
  const listId = useRecordId();
  const objectName = useObjectNameSingular();
  const { t } = useTranslate();
  if (!listId || (objectName !== null && objectName !== 'priceList')) return <p>{t(MESSAGES.missing)}</p>;
  return <PriceListWorkspacePanel listId={listId} />;
};
