import { useCallback, useEffect, useRef, useState } from 'react';
import { enqueueSnackbar } from 'twenty-sdk/front-component';
import { SettingsDialog } from 'src/components/shared/settings-dialog';
import { PrimaryButton, SecondaryButton, InlineAlert } from 'src/components/accounting/accounting-business-ui';
import { accountingPriceLabel, displayAccountingPrice } from 'src/components/accounting/accounting-price-labels';

import { callAccountingConnectionNestAction } from 'src/components/quotation-api';
import { asRecord, readString, sharedStyles as styles } from 'src/components/accounting/accounting-shared';
import {
  DOCUMENTED_SOURCE_TIER_KINDS,
  parsePriceTierMappingDocument,
  hasPriceTierPreviewSample,
  type PriceTierMappingDocument,
  type PriceTierMappingEntry,
  type PriceTierPreviewSample,
} from 'src/domain/catalog/price-tier-mapping-config';
import { toPersianUiMessage } from 'src/domain/quotation/ui-message';

type PriceListOption = {
  id: string;
  name: string;
  code: string | null;
};

type PreviewRow = {
  mappingId: string;
  sourceKind: string;
  sourcePosition: number | null;
  sourceAmountUnitsText: string | null;
  sourceIsExplicitZero: boolean;
  sourceIsMissing: boolean;
  destinationKind: string;
  priceListName: string | null;
  currentCrmAmountUnitsText: string | null;
  proposedAmountUnitsText: string | null;
  validation: string;
  sourceStatus: string;
};

type Props = {
  connectionId: string;
  canManage: boolean;
  previewSample?: PriceTierPreviewSample | null;
};

const newId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return '00000000-0000-4000-8000-' + String(Date.now()).padStart(12, '0').slice(-12);
};

const emptyEntry = (): PriceTierMappingEntry => ({
  id: newId(),
  sourceKind: '',
  sourcePosition: null,
  destinationKind: 'PRICE_LIST',
  priceListId: null,
  label: null,
});

const tierValue = (kind: string, position: number | null) => kind + ':' + (position ?? '');
const tiers = DOCUMENTED_SOURCE_TIER_KINDS.flatMap<{kind: string; position: number | null}>(kind => kind === 'SellPrice' ? [{kind, position: null as number | null}] : Array.from({length: 10}, (_, index) => ({kind, position: index + 1})));

export const AccountingPriceTierMappingSection = ({
  connectionId,
  canManage,
  previewSample = null,
}: Props) => {
  const [open, setOpen] = useState(false);
  const [editingList, setEditingList] = useState<string | null>(null);
  const [listSearch, setListSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [adapterVersion, setAdapterVersion] = useState<string | null>(null);
  const [datasetBindingId, setDatasetBindingId] = useState<string | null>(null);
  const [mappingRevision, setMappingRevision] = useState<string | null>(null);
  const [mappingStale, setMappingStale] = useState(false);
  const [commercialCurrencyCode, setCommercialCurrencyCode] = useState<
    string | null
  >(null);
  const [entries, setEntries] = useState<PriceTierMappingEntry[]>([]);
  const [priceLists, setPriceLists] = useState<PriceListOption[]>([]);
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [previewMeta, setPreviewMeta] = useState<{
    wrotePrices: boolean;
    wroteCatalog: boolean;
    vendorMutations: boolean;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setMappingRevision(null);
    setError(null);

    try {
      const response = await callAccountingConnectionNestAction({
        action: 'price-tier-mappings-get',
        connectionId,
      });
      const data = asRecord(response.data);

      if (!response.ok || data?.success !== true) {
        setError(
          toPersianUiMessage(
            data?.message,
            'خواندن تنظیمات تطبیق قیمت ممکن نشد',
          ),
        );
        return;
      }

      setMappingRevision(typeof data.mappingRevision === 'string' ? data.mappingRevision : null);
      setMappingStale(data.mappingStale === true);
      const mapping = asRecord(data.mapping);
      const listRows = Array.isArray(data.priceLists) ? data.priceLists : [];

      setAdapterVersion(
        typeof data.adapterVersion === 'string' ? data.adapterVersion : null,
      );
      setDatasetBindingId(
        typeof data.datasetBindingId === 'string' ? data.datasetBindingId : null,
      );
      setCommercialCurrencyCode(
        typeof data.commercialCurrencyCode === 'string'
          ? data.commercialCurrencyCode
          : null,
      );
      setPriceLists(
        listRows.flatMap((row) => {
          const record = asRecord(row);
          const id = readString(record?.id);

          return id === ''
            ? []
            : [
                {
                  id,
                  name: readString(record?.name) || id,
                  code:
                    typeof record?.code === 'string' ? record.code : null,
                },
              ];
        }),
      );

      const rawEntries = Array.isArray(mapping?.entries) ? mapping.entries : [];
      setEntries(
        rawEntries.flatMap((row) => {
          const record = asRecord(row);
          const id = readString(record?.id);

          if (id === '') {
            return [];
          }

          const destinationKind =
            readString(record?.destinationKind) === 'PRICE_LIST'
              ? 'PRICE_LIST'
              : 'BASE';
          const sourceKind = readString(record?.sourceKind) || 'SellPrice';
          const positionRaw = record?.sourcePosition;
          const sourcePosition =
            sourceKind === 'SellPrice'
              ? null
              : typeof positionRaw === 'number'
                ? positionRaw
                : Number(positionRaw) || 1;

          return [
            {
              id,
              sourceKind,
              sourcePosition,
              destinationKind,
              priceListId:
                destinationKind === 'PRICE_LIST'
                  ? readString(record?.priceListId) || null
                  : null,
              label:
                typeof record?.label === 'string' && record.label.trim() !== ''
                  ? record.label.trim()
                  : null,
            } satisfies PriceTierMappingEntry,
          ];
        }),
      );
    } catch {
      setError('خواندن نگاشت ممکن نشد. اتصال را بررسی و دوباره تلاش کنید.');
    } finally {
      setLoading(false);
    }
  }, [connectionId]);

  useEffect(() => {
    if (open) void load();
  }, [load, open]);

  const mappingDocument = (): PriceTierMappingDocument => ({
    datasetBindingId,
    adapterVersion,
    entries,
    updatedAt: null,
  });

  const runPreview = async () => {
    setError(null);
    setPreviewRows([]);
    setPreviewMeta(null);

    if (!hasPriceTierPreviewSample(previewSample)) {
      setError(
        toPersianUiMessage(
          null,
          'برای پیش‌نمایش، یک کالا با مشاهدهٔ سطح قیمت از فهرست انتخاب کنید',
        ),
      );
      return;
    }

    const response = await callAccountingConnectionNestAction({
      action: 'price-tier-mappings-preview',
      connectionId,
      mapping: mappingDocument(),
      sampleItem: {
        ...previewSample,
        currencyCode: commercialCurrencyCode,
      },
    }).catch(() => null);
    if (response === null) {
      setError('پیش‌نمایش نگاشت ممکن نشد. دوباره تلاش کنید.');
      return;
    }
    const data = asRecord(response.data);

    if (!response.ok || data?.success !== true) {
      setError(
        toPersianUiMessage(
          data?.message,
          'پیش‌نمایش نگاشت ممکن نشد',
        ),
      );
      return;
    }

    setPreviewMeta({
      wrotePrices: data.wrotePrices === true,
      wroteCatalog: data.wroteCatalog === true,
      vendorMutations: data.vendorMutations === true,
    });
    setPreviewRows(
      Array.isArray(data.rows)
        ? data.rows.flatMap((row) => {
            const record = asRecord(row);

            return record === null
              ? []
              : [
                  {
                    mappingId: readString(record.mappingId),
                    sourceKind: readString(record.sourceKind),
                    sourcePosition:
                      typeof record.sourcePosition === 'number'
                        ? record.sourcePosition
                        : null,
                    sourceAmountUnitsText:
                      typeof record.sourceAmountUnitsText === 'string'
                        ? record.sourceAmountUnitsText
                        : null,
                    sourceIsExplicitZero: record.sourceIsExplicitZero === true,
                    sourceIsMissing: record.sourceIsMissing === true,
                    destinationKind: readString(record.destinationKind),
                    priceListName:
                      typeof record.priceListName === 'string'
                        ? record.priceListName
                        : null,
                    currentCrmAmountUnitsText:
                      typeof record.currentCrmAmountUnitsText === 'string'
                        ? record.currentCrmAmountUnitsText
                        : null,
                    proposedAmountUnitsText:
                      typeof record.proposedAmountUnitsText === 'string'
                        ? record.proposedAmountUnitsText
                        : null,
                    validation: readString(record.validation) || 'OK',
                    sourceStatus: readString(record.sourceStatus) || 'documented',
                  },
                ];
          })
        : [],
    );
  };

  const save = async () => {
    if (!canManage || !mappingRevision || savingRef.current) {
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);

    try {
      const response = await callAccountingConnectionNestAction({
        action: 'price-tier-mappings-save',
        connectionId,
        expectedAdapterVersion: adapterVersion ?? '',
        expectedDatasetBindingId: datasetBindingId ?? '',
        expectedMappingRevision: mappingRevision,
        mapping: mappingDocument(),
      });
      const data = asRecord(response.data);

      if (!response.ok || data?.success !== true) {
        setError(
          toPersianUiMessage(
            data?.message,
            'ذخیره نگاشت ممکن نشد',
          ),
        );
        return;
      }

      if (data.wrotePrices === true) {
        setError('ذخیره نگاشت نباید قیمت‌ها را بنویسد');
        return;
      }

      enqueueSnackbar({
        message: 'تنظیمات تطبیق قیمت ذخیره شد؛ قیمت کالاها تغییر نکرد.',
        variant: 'success',
      });
      setPreviewRows([]);
      setPreviewMeta(null);
      setOpen(false);
      setEditingList(null);
      setListSearch('');
    } catch {
      setError('نتیجه ذخیره نگاشت تأیید نشد. پیش از تلاش مجدد، نگاشت را دوباره بارگذاری کنید.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const updateEntry = (id: string, patch: Partial<PriceTierMappingEntry>) => {
    setEntries(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row));
    setPreviewRows([]);
    setPreviewMeta(null);
  };
  const hasInvalidEntries = entries.some(entry =>
    !tiers.some(tier => tier.kind === entry.sourceKind && tier.position === entry.sourcePosition) ||
    (entry.destinationKind === 'PRICE_LIST' && !priceLists.some(list => list.id === entry.priceListId)));
  const parsed = parsePriceTierMappingDocument(mappingDocument());
  const close = () => {
    if (savingRef.current) return;
    setOpen(false);
    setEditingList(null);
    setListSearch('');
    setPreviewRows([]);
    setPreviewMeta(null);
  };
  const search = listSearch.trim().toLocaleLowerCase();
  const matchingLists = priceLists.filter(list => (list.name + ' ' + (list.code ?? '')).toLocaleLowerCase().includes(search));
  const gridColumns = 'minmax(0,1fr) 24px minmax(0,1.2fr) 66px';
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <strong style={{fontSize: 'var(--t-font-size-lg)'}}>کالاها و خدمات حسابداری</strong>
        <SecondaryButton label="تنظیمات تطبیق قیمت" onClick={() => setOpen(true)} />
      </div>
      {open && <SettingsDialog
        title="تطبیق قیمت‌های فروش"
        size="xl"
        testId="accounting-price-mapping-dialog"
        busy={saving}
        onClose={close}
        footer={<>
          {canManage && <PrimaryButton label={saving ? 'در حال ذخیره…' : 'ذخیره تنظیمات'} disabled={loading || saving || !mappingRevision || !adapterVersion || !commercialCurrencyCode || hasInvalidEntries || !parsed.ok} onClick={() => void save()} />}
          <SecondaryButton label={canManage ? 'انصراف' : 'بستن'} disabled={saving} onClick={close} />
        </>}
      >
        <p style={{...styles.meta, margin: 0, lineHeight: 1.8}}>مشخص کنید هر قیمت در حسابداری با کدام فهرست قیمت در CRM ارتباط دارد. ذخیره تنظیمات هیچ قیمتی را تغییر نمی‌دهد.</p>
        {commercialCurrencyCode && <span style={styles.meta}>ارز قیمت‌ها: {commercialCurrencyCode === 'IRR' ? 'ریال' : commercialCurrencyCode}</span>}
        {loading ? <p role="status" style={styles.meta}>در حال خواندن تنظیمات…</p> : <>
          {mappingStale && <InlineAlert title="تنظیمات نیازمند بررسی است">تنظیمات قبلی با اتصال فعلی سازگار نیست. تطبیق‌ها را بررسی و دوباره ذخیره کنید.</InlineAlert>}
          {!datasetBindingId && <p style={{...styles.meta, margin:0}}>این تنظیمات فقط برای اتصال فعلی معتبر است.</p>}
          {error && <div role="alert"><InlineAlert tone="danger">{error}</InlineAlert></div>}
          <div style={{display:'grid', gap:0}}>
            <div style={{display:'grid', gridTemplateColumns:gridColumns, gap:8, padding:'8px 0', borderBottom:'1px solid var(--t-border-color-medium)', fontWeight:600}}>
              <span>قیمت در حسابداری</span><span/><span>فهرست قیمت در CRM</span><span>عملیات</span>
            </div>
            {entries.map((entry, index) => {
              const chosen = priceLists.find(list => list.id === entry.priceListId);
              const isLegacyBase = entry.destinationKind === 'BASE';
              const currentKey = tierValue(entry.sourceKind, entry.sourcePosition);
              const known = tiers.some(tier => tierValue(tier.kind,tier.position) === currentKey);
              return <div key={entry.id} style={{display:'grid', gridTemplateColumns:gridColumns, gap:8, alignItems:'start', padding:'8px 0', borderBottom:'1px solid var(--t-border-color-light)'}}>
                <select aria-label={`قیمت حسابداری ردیف ${index+1}`} style={{...styles.input,width:'100%',minWidth:0,height:36}} value={known ? currentKey : ''} disabled={!canManage || saving} onChange={event => {
                  const tier = tiers.find(row => tierValue(row.kind,row.position) === event.target.value);
                  if (tier) updateEntry(entry.id,{sourceKind:tier.kind,sourcePosition:tier.position});
                }}>
                  <option value="" disabled>{entry.sourceKind ? 'قیمت شناسایی‌نشده' : 'انتخاب قیمت'}</option>
                  {tiers.map(tier => <option key={tierValue(tier.kind,tier.position)} value={tierValue(tier.kind,tier.position)} disabled={entries.some(other => other.id !== entry.id && tierValue(other.sourceKind,other.sourcePosition) === tierValue(tier.kind,tier.position))}>{accountingPriceLabel(tier.kind,tier.position)}</option>)}
                </select>
                <span aria-hidden="true" style={{textAlign:'center',lineHeight:'36px',color:'var(--t-font-color-secondary)'}}>↔</span>
                <div style={{display:'grid',gap:4,minWidth:0}}>
                  <button type="button" style={{...styles.button,textAlign:'start',minHeight:36,width:'100%',overflowWrap:'anywhere'}} aria-expanded={editingList === entry.id} disabled={!canManage || saving} onClick={() => {setEditingList(editingList === entry.id ? null : entry.id);setListSearch('');}}>
                    {isLegacyBase ? 'قیمت پایه کالا (تنظیم قبلی)' : chosen ? chosen.name : entry.priceListId ? 'فهرست نامعتبر یا غیرفعال' : 'انتخاب فهرست قیمت…'}
                  </button>
                  {isLegacyBase && <span style={styles.meta}>انتقال به قیمت پایه پشتیبانی نمی‌شود. برای انتقال، فهرست قیمت انتخاب کنید.</span>}
                  {editingList === entry.id && <div style={{display:'grid',gap:4,border:'1px solid var(--t-border-color-medium)',borderRadius:6,padding:6}}>
                    <input type="search" aria-label="جست‌وجوی فهرست قیمت" placeholder="نام یا کد فهرست قیمت" value={listSearch} onChange={event => setListSearch(event.target.value)} style={{...styles.input,width:'100%',boxSizing:'border-box'}} />
                    <div style={{maxHeight:200,overflowY:'auto',display:'grid',gap:2}}>
                      {matchingLists.slice(0,10).map(list => <button type="button" key={list.id} disabled={entries.some(other => other.id !== entry.id && other.destinationKind === 'PRICE_LIST' && other.priceListId === list.id)} style={{...styles.button,textAlign:'start',overflowWrap:'anywhere'}} onClick={() => {updateEntry(entry.id,{destinationKind:'PRICE_LIST',priceListId:list.id});setEditingList(null);setListSearch('');}}>{list.name}{list.code ? <span style={styles.meta}> · <bdi>{list.code}</bdi></span> : null}</button>)}
                      {matchingLists.length===0 && <span style={styles.meta}>فهرستی یافت نشد.</span>}
                    </div>
                    {matchingLists.length>10 && <span style={styles.meta}>برای یافتن فهرست‌های دیگر، جست‌وجو را دقیق‌تر کنید.</span>}
                  </div>}
                </div>
                {canManage && <SecondaryButton label="حذف" disabled={saving} onClick={() => {setEntries(rows => rows.filter(row=>row.id!==entry.id));setPreviewRows([]);setPreviewMeta(null);setEditingList(null);}} />}
              </div>;
            })}
            {entries.length === 0 && <p style={styles.meta}>هنوز تطبیق قیمتی تعریف نشده است.</p>}
          </div>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8}}>
            {canManage && <SecondaryButton label="+ افزودن تطبیق قیمت" disabled={saving || entries.length >= tiers.length} onClick={() => {setEntries(rows=>[...rows,emptyEntry()]);setPreviewRows([]);setPreviewMeta(null);}} />}
            {hasPriceTierPreviewSample(previewSample) && <SecondaryButton label="بررسی قیمت کالای انتخاب‌شده" disabled={saving || hasInvalidEntries || !parsed.ok} onClick={() => void runPreview()} />}
          </div>
          {!hasPriceTierPreviewSample(previewSample) && <span style={styles.meta}>برای مقایسه نمونه قیمت، یک کالا را در صفحه کالاها انتخاب کنید.</span>}
          {previewMeta && <InlineAlert tone={previewMeta.wrotePrices || previewMeta.wroteCatalog || previewMeta.vendorMutations ? 'danger' : 'info'}>{previewMeta.wrotePrices || previewMeta.wroteCatalog || previewMeta.vendorMutations ? 'نتیجه بررسی غیرمنتظره است.' : 'این بررسی فقط نمایشی است؛ هیچ داده‌ای تغییر نکرده است.'}</InlineAlert>}
          {previewRows.length > 0 && <div style={{overflowX:'auto'}}><table aria-label="مقایسه قیمت‌ها" style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
            <thead><tr>{['قیمت حسابداری','مبلغ حسابداری','فهرست CRM','قیمت فعلی CRM','وضعیت'].map(label=><th key={label} style={{...styles.cell,textAlign:'start'}}>{label}</th>)}</tr></thead>
            <tbody>{previewRows.map(row=><tr key={row.mappingId}>
              <td style={styles.cell}>{accountingPriceLabel(row.sourceKind,row.sourcePosition)}</td>
              <td style={styles.cell}>{row.sourceIsMissing ? 'ناموجود' : displayAccountingPrice(row.sourceAmountUnitsText)}</td>
              <td style={styles.cell}>{row.destinationKind === 'BASE' ? 'قیمت پایه کالا' : row.priceListName ?? 'فهرست نامعتبر'}</td>
              <td style={styles.cell}>{displayAccountingPrice(row.currentCrmAmountUnitsText)}</td>
              <td style={styles.cell}>{row.sourceStatus === 'review-required' ? 'نیازمند بررسی' : row.validation === 'OK' ? 'معتبر' : row.validation === 'MISSING_SOURCE' ? 'مبلغ ناموجود' : 'نیازمند بررسی'}</td>
            </tr>)}</tbody>
          </table></div>}
          <p style={{...styles.meta,margin:0}}>دریافت قیمت در پیش‌نویس فهرست قیمت انجام می‌شود. ارسال قیمت به حسابداری فقط در محدوده امکانات تأییدشده اتصال مجاز است.</p>
        </>}
      </SettingsDialog>}
    </>
  );
};
