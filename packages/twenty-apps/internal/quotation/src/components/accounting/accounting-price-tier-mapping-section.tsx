import { useCallback, useEffect, useRef, useState } from 'react';
import { enqueueSnackbar } from 'twenty-sdk/front-component';

import { callAccountingConnectionNestAction } from 'src/components/quotation-api';
import { asRecord, readString, sharedStyles as styles } from 'src/components/accounting/accounting-shared';
import {
  DOCUMENTED_SOURCE_TIER_KINDS,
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
  sourceKind: 'SellPrice',
  sourcePosition: null,
  destinationKind: 'BASE',
  priceListId: null,
  label: null,
});

const sourceLabel = (kind: string, position: number | null): string =>
  position === null ? kind : `${kind}[${String(position)}]`;

export const AccountingPriceTierMappingSection = ({
  connectionId,
  canManage,
  previewSample = null,
}: Props) => {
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
            readString(data?.message) ||
              readString(data?.code) ||
              'خواندن نگاشت سطوح قیمت ممکن نشد',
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
    void load();
  }, [load]);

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
          readString(data?.message) ||
            readString(data?.code) ||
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
            readString(data?.message) ||
              readString(data?.code) ||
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
        message: 'نگاشت سطوح قیمت ذخیره شد (بدون تغییر قیمت‌های CRM)',
        variant: 'success',
      });
      setPreviewRows([]);
      setPreviewMeta(null);
      await load();
    } catch {
      setError('نتیجه ذخیره نگاشت تأیید نشد. پیش از تلاش مجدد، نگاشت را دوباره بارگذاری کنید.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (loading) {
    return <p style={styles.muted}>در حال خواندن نگاشت سطوح قیمت…</p>;
  }

  return (
    <section style={{ marginTop: 24 }}>
      <h3 style={{ margin: '0 0 8px' }}>نگاشت سطوح قیمت آسان</h3>
      <p style={styles.muted}>
        نگاشت صریح SellPrice / SalesPrice / SalesPrice10 به قیمت پایه یا فهرست قیمت.
        ذخیرهٔ نگاشت قیمت‌های موجود CRM را تغییر نمی‌دهد. انتقال واقعی کالا در T09 است.
      </p>
      {mappingStale ? (
        <p role="alert">نگاشت قبلی با مجموعه داده یا نسخه فعلی سازگار نیست. نگاشت را دوباره تعریف و ذخیره کنید.</p>
      ) : null}
      {datasetBindingId ? (
        <p style={styles.muted}>مجموعه داده: {datasetBindingId}</p>
      ) : (
        <p style={styles.muted}>
          هویت مجموعه داده هنوز تأیید نشده؛ نگاشت به اتصال فعلی محدود می‌ماند.
        </p>
      )}
      {commercialCurrencyCode ? (
        <p style={styles.muted}>ارز عملیاتی اتصال: {commercialCurrencyCode}</p>
      ) : null}
      {!hasPriceTierPreviewSample(previewSample) ? (
        <p style={styles.muted}>
          برای پیش‌نمایش، دقیقاً یک کالا با مشاهدهٔ قیمت از فهرست کالا انتخاب کنید.
        </p>
      ) : null}
      {error ? (
        <p role="alert" style={{ color: 'var(--t-color-text-danger, #b42318)' }}>
          {error}
        </p>
      ) : null}

      <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
        {entries.map((entry, index) => (
          <div
            key={entry.id}
            style={{
              border: '1px solid var(--t-color-border-primary, #d0d5dd)',
              borderRadius: 8,
              padding: 12,
              display: 'grid',
              gap: 8,
            }}
          >
            <label>
              سطح مبدأ
              <select
                disabled={!canManage || saving}
                value={entry.sourceKind}
                onChange={(event) => {
                  const sourceKind = event.target.value;
                  setEntries((rows) =>
                    rows.map((row, rowIndex) =>
                      rowIndex === index
                        ? {
                            ...row,
                            sourceKind,
                            sourcePosition:
                              sourceKind === 'SellPrice' ? null : row.sourcePosition ?? 1,
                          }
                        : row,
                    ),
                  );
                }}
              >
                {DOCUMENTED_SOURCE_TIER_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
                <option value="UnknownTier">UnknownTier (review-required)</option>
              </select>
            </label>
            {entry.sourceKind !== 'SellPrice' ? (
              <label>
                موقعیت (۱ تا ۱۰)
                <input
                  type="number"
                  min={1}
                  max={10}
                  disabled={!canManage || saving}
                  value={entry.sourcePosition ?? 1}
                  onChange={(event) => {
                    const sourcePosition = Number(event.target.value);
                    setEntries((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index
                          ? {
                              ...row,
                              sourcePosition: Number.isInteger(sourcePosition)
                                ? sourcePosition
                                : 1,
                            }
                          : row,
                      ),
                    );
                  }}
                />
              </label>
            ) : null}
            <label>
              مقصد
              <select
                disabled={!canManage || saving}
                value={entry.destinationKind}
                onChange={(event) => {
                  const destinationKind =
                    event.target.value === 'PRICE_LIST' ? 'PRICE_LIST' : 'BASE';
                  setEntries((rows) =>
                    rows.map((row, rowIndex) =>
                      rowIndex === index
                        ? {
                            ...row,
                            destinationKind,
                            priceListId:
                              destinationKind === 'BASE' ? null : row.priceListId,
                          }
                        : row,
                    ),
                  );
                }}
              >
                <option value="BASE">قیمت پایه کالا</option>
                <option value="PRICE_LIST">فهرست قیمت موجود</option>
              </select>
            </label>
            {entry.destinationKind === 'PRICE_LIST' ? (
              <label>
                فهرست قیمت
                <select
                  disabled={!canManage || saving}
                  value={entry.priceListId ?? ''}
                  onChange={(event) => {
                    const priceListId = event.target.value;
                    setEntries((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index
                          ? {
                              ...row,
                              priceListId: priceListId === '' ? null : priceListId,
                            }
                          : row,
                      ),
                    );
                  }}
                >
                  <option value="">انتخاب فهرست…</option>
                  {priceLists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.name}
                      {list.code ? ` (${list.code})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {canManage ? (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  setEntries((rows) => rows.filter((_, rowIndex) => rowIndex !== index))
                }
              >
                حذف ردیف
              </button>
            ) : null}
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        {canManage ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => setEntries((rows) => [...rows, emptyEntry()])}
          >
            افزودن نگاشت
          </button>
        ) : null}
        <button type="button" disabled={saving} onClick={() => void runPreview()}>
          پیش‌نمایش قیمت‌ها (بدون ذخیره قیمت)
        </button>
        {canManage ? (
          <button type="button" disabled={saving || !mappingRevision || !adapterVersion || !commercialCurrencyCode} onClick={() => void save()}>
            ذخیره نگاشت
          </button>
        ) : null}
      </div>

      {previewMeta ? (
        <p style={styles.muted}>
          نتیجه پیش‌نمایش — wrotePrices={String(previewMeta.wrotePrices)}،
          wroteCatalog={String(previewMeta.wroteCatalog)}، vendorMutations=
          {String(previewMeta.vendorMutations)}
        </p>
      ) : null}

      {previewRows.length > 0 ? (
        <table
          style={{ width: '100%', marginTop: 12, borderCollapse: 'collapse' }}
          aria-label="پیش‌نمایش نگاشت سطوح قیمت"
        >
          <thead>
            <tr>
              <th>مبدأ</th>
              <th>مبلغ مبدأ</th>
              <th>مقصد</th>
              <th>مقدار فعلی CRM</th>
              <th>پیشنهاد</th>
              <th>وضعیت</th>
            </tr>
          </thead>
          <tbody>
            {previewRows.map((row) => (
              <tr key={row.mappingId}>
                <td>{sourceLabel(row.sourceKind, row.sourcePosition)}</td>
                <td>
                  {row.sourceIsMissing
                    ? 'ناموجود'
                    : row.sourceIsExplicitZero
                      ? '۰ (صریح)'
                      : (row.sourceAmountUnitsText ?? '—')}
                </td>
                <td>
                  {row.destinationKind === 'BASE'
                    ? 'قیمت پایه'
                    : (row.priceListName ?? 'فهرست')}
                </td>
                <td>{row.currentCrmAmountUnitsText ?? '—'}</td>
                <td>{row.proposedAmountUnitsText ?? '—'}</td>
                <td>
                  {row.sourceStatus === 'review-required'
                    ? 'نیاز به بررسی'
                    : row.validation}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
};
