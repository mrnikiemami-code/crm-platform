import { useEffect, useState } from 'react';
import { useRecordId } from 'twenty-sdk/front-component';
import { ACCOUNTING_IMPORT_ROUTE, callAppRoute } from 'src/components/quotation-api';

type Store = { externalStorageId: string; storeName: string; quantity: number | null; state: string };
type Inventory = { capturedAt: string; state: string; stores: Store[] };
type Source = { connectionId: string; connectionName: string; active: boolean; externalItemId: string; capturedAt: string | null; attributes: Record<string, string | number | null>; cached: Inventory | null };
const labels: Record<string, string> = { OBSERVED: 'دریافت موفق', PARTIAL: 'دریافت ناقص', UNAVAILABLE: 'در دسترس نیست', UNSUPPORTED: 'پشتیبانی نمی‌شود', NOT_APPLICABLE: 'برای خدمت کاربرد ندارد' };
const fields: [string, string][] = [['vendorUnitId', 'شناسه واحد مبدأ'], ['vendorUnitName', 'واحد اصلی'], ['secondaryUnitName', 'واحد فرعی'], ['unitCount', 'ضریب تبدیل'], ['parentId', 'شناسه گروه'], ['unitsPerCarton', 'تعداد در کارتن'], ['primarySize', 'اندازه اصلی'], ['secondarySize', 'اندازه فرعی'], ['taxCode', 'شناسه مالیاتی']];
const format = (value: string | number | null | undefined) => value == null || value === '' ? 'نامشخص' : typeof value === 'number' ? value.toLocaleString('fa-IR') : value;
const time = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('fa-IR') : 'نامشخص';
const freshness = (value: string | null) => value && Number.isFinite(Date.parse(value)) && Date.now() - Date.parse(value) <= 15 * 60_000 ? 'تازه' : 'قدیمی / نامشخص';

export const CatalogAccountingObservation = () => {
  const itemId = useRecordId();
  const [loaded, setLoaded] = useState<{ itemId: string; kind: string; sources: Source[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [live, setLive] = useState<Record<string, { state: string; inventory: Inventory | null }>>({});
  useEffect(() => {
    let cancelled = false;
    setLoaded(null); setError(null); setLive({}); setBusy(null);
    if (!itemId) return;
    void (async () => {
      try {
        const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, { action: 'linked-inventory-sources', itemId });
        if (cancelled) return;
        if (!response.ok || response.data.success !== true || !Array.isArray(response.data.sources)) {
          setError('اطلاعات حسابداری خوانده نشد یا دسترسی کافی ندارید.'); return;
        }
        setLoaded({ itemId, kind: String(response.data.kind), sources: response.data.sources as Source[] });
      } catch { if (!cancelled) setError('ارتباط با سرور برقرار نشد.'); }
    })();
    return () => { cancelled = true; };
  }, [itemId]);

  const refresh = async (source: Source) => {
    if (!itemId || busy) return;
    const requestItem = itemId;
    setBusy(source.connectionId);
    try {
      const response = await callAppRoute(ACCOUNTING_IMPORT_ROUTE, { action: 'read-linked-inventory', itemId, connectionId: source.connectionId });
      const result = response.ok && response.data.success === true && response.data.itemId === requestItem
        ? { state: String(response.data.state), inventory: (response.data.inventory ?? null) as Inventory | null }
        : { state: 'UNAVAILABLE', inventory: null };
      setLive(previous => ({ ...previous, [requestItem + ':' + source.connectionId]: result }));
      if (result.inventory?.state === 'OBSERVED') {
        setLoaded(previous => previous?.itemId === requestItem ? { ...previous, sources: previous.sources.map(entry => entry.connectionId === source.connectionId ? { ...entry, cached: result.inventory } : entry) } : previous);
      }
    } catch { setLive(previous => ({ ...previous, [requestItem + ':' + source.connectionId]: { state: 'UNAVAILABLE', inventory: null } })); }
    finally { setBusy(null); }
  };

  return <section dir="rtl" style={{ padding: 16, display: 'grid', gap: 12 }}>
    <strong>اطلاعات حسابداری کالا</strong>
    <small>فقط خواندنی؛ موجودی و مشخصات مبدأ در نرم‌افزار حسابداری نگهداری می‌شود.</small>
    {error ? <p role="alert">{error}</p> : !loaded || loaded.itemId !== itemId ? <p>در حال بارگذاری…</p> :
      loaded.sources.length === 0 ? <p>این کالا هنوز پیوند حسابداری معتبر ندارد.</p> :
      loaded.sources.map(source => {
        const result = live[itemId + ':' + source.connectionId];
        const inventory = result?.inventory ?? source.cached;
        const cachedOnly = !result?.inventory && !!source.cached;
        return <article key={source.connectionId} style={{ border: '1px solid var(--border-color, #dedede)', borderRadius: 8, padding: 12, display: 'grid', gap: 10 }}>
          <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <strong>{source.connectionName}</strong>
            {loaded.kind === 'PRODUCT' && <button type="button" disabled={!!busy || !source.active} onClick={() => void refresh(source)}>{busy === source.connectionId ? 'در حال دریافت…' : 'دریافت موجودی'}</button>}
          </header>
          <small>شناسه مبدأ: {source.externalItemId} · {source.active ? 'اتصال فعال' : 'اتصال غیرفعال'}</small>
          <small>آخرین مشاهده مشخصات: {time(source.capturedAt)} · {freshness(source.capturedAt)}</small>
          <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 8, margin: 0 }}>
            {fields.map(([key, label]) => <div key={key}><dt style={{ fontSize: 12, opacity: .75 }}>{label}</dt><dd style={{ margin: 0 }}>{format(source.attributes[key])}</dd></div>)}
          </dl>
          {loaded.kind === 'SERVICE' ? <p>موجودی انبار برای خدمت کاربرد ندارد.</p> : <>
            <strong>موجودی به تفکیک انبار</strong>
            <small>{result ? labels[result.state] ?? 'نامشخص' : 'آخرین مشاهده ذخیره‌شده'}{cachedOnly ? ' · آخرین مقدار ثبت‌شده، نه موجودی لحظه‌ای' : ''}</small>
            {inventory ? <><small>زمان دریافت: {time(inventory.capturedAt)} · {freshness(inventory.capturedAt)}</small>
              <table style={{ width: '100%', textAlign: 'right', borderCollapse: 'collapse' }}><thead><tr><th>انبار</th><th>موجودی</th><th>وضعیت</th></tr></thead><tbody>
                {inventory.stores.map(store => <tr key={store.externalStorageId}><td>{store.storeName}</td><td>{format(store.quantity)}</td><td>{store.state === 'OBSERVED' ? 'مشاهده‌شده' : 'نامشخص'}</td></tr>)}
              </tbody></table></> : <p>موجودی تأییدشده موجود نیست.</p>}
          </>}
        </article>;
      })}
  </section>;
};
