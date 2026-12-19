// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountingCatalogSection } from 'src/components/accounting/accounting-catalog-section';
import { loadDraftPriceTransferContext } from 'src/components/accounting/accounting-draft-price-transfer';

const { route, confirm, snackbar } = vi.hoisted(() => ({
  route: vi.fn(), confirm: vi.fn(), snackbar: vi.fn(),
}));
vi.mock('src/components/quotation-api', () => ({
  ACCOUNTING_IMPORT_ROUTE: '/quotation/accounting-import',
  QUOTATION_UNITS_ROUTE: '/quotation/units',
  callAppRoute: route,
}));
vi.mock('src/components/accounting/confirm-accounting-action', () => ({ confirmAccountingAction: confirm }));
vi.mock('twenty-sdk/front-component', () => ({ enqueueSnackbar: snackbar }));
vi.mock('src/components/accounting/accounting-draft-price-transfer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('src/components/accounting/accounting-draft-price-transfer')>();
  return {
    ...actual,
    loadDraftPriceTransferContext: vi.fn(async () => ({
      mappingRevision: 'revision', adapterVersion: '1', datasetBindingId: 'fixture',
      commercialCurrencyCode: 'IRR',
      destinations: [{
        mappingId: 'mapping-1', sourceKind: 'SellPrice', sourcePosition: null,
        priceListId: 'list-1', priceListName: 'فهرست تست', priceListCode: 'TEST',
        versions: [{ id: 'draft-1', name: 'نسخه ۱', state: 'DRAFT', updatedAt: '2026-12-16T00:00:00.000Z' }],
        selectedVersionId: null, unavailableReason: null,
      }],
    })),
  };
});


const unit = 'unit-master-id';
const row = (id: string, assigned: string | null) => ({
  externalItemId: id, code: id, name: 'Item ' + id,
  decision: 'LINK_SUGGESTED', remoteVersion: 'v1',
  suggestedInternalItemId: 'crm-' + id, suggestedInternalItemName: 'CRM ' + id,
  suggestedUnitRecordId: assigned, vendorUnitName: 'عدد',
  priceMicros: '1000000', warnings: [],
});
const rows = [row('one', unit), row('two', unit), row('blocked', null)];
const reply = (data: Record<string, unknown>) => ({ ok: true, status: 200, data: { success: true, ...data } });
const writes = () => route.mock.calls.filter(([, body]) => body.action === 'apply-items');
const chooseInfoAndReceive = async () => {
  const dialog = await screen.findByRole('dialog', { name: 'دریافت کالا از حسابداری' });
  fireEvent.click(within(dialog).getByRole('radio', { name: /دریافت کالا بدون قیمت/ }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'تأیید و دریافت' }));
};
const renderReady = async () => {
  render(<AccountingCatalogSection connectionId="mock-connection" canManage moneyUnitLabel="ریال" />);
  const transfer = await screen.findByRole('button', { name: 'دریافت همه از حسابداری' });
  await waitFor(() => expect((transfer as HTMLButtonElement).disabled).toBe(false));
  return transfer;
};

beforeEach(() => {
  route.mockReset(); confirm.mockReset(); snackbar.mockReset();
  snackbar.mockResolvedValue(undefined);
  route.mockImplementation(async (_path, body) => {
    if (body.action === 'list') return reply({ units: [{ recordId: unit, name: 'عدد', accountingCode: '001', isActive: true }] });
    if (body.action === 'preview-items-page') return reply({ page: {
      rows, hasNextPage: false, pageSize: 100, totalKnown: rows.length,
      snapshot: { snapshotId: 'mock', syncStatus: 'COMPLETE' }, summary: { unlinked: 3 },
    } });
    if (body.action === 'apply-items') return reply({ outcome: { createdLinks: 2, updatedLinks: 0, refused: [] } });
    throw new Error('Unexpected action: ' + body.action);
  });
});
afterEach(cleanup);

describe('catalog bulk transfer', () => {
  it('holds a single operation through confirmation and writes catalog-only without prices', async () => {
    const transfer = await renderReady();
    fireEvent.click(transfer);
    fireEvent.click(transfer);
    const dialog = await screen.findByRole('dialog', { name: 'دریافت کالا از حسابداری' });
    expect(writes()).toHaveLength(0);
    expect(within(dialog).getByRole('radio', { name: /دریافت کالا با فهرست قیمت/ })).toBeTruthy();
    await chooseInfoAndReceive();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0][1]).toMatchObject({ connectionId: 'mock-connection', applyPrices: false, selections: [
      { externalItemId: 'one', internalItemId: 'crm-one', expectedRemoteVersion: 'v1', unitRecordId: unit },
      { externalItemId: 'two', internalItemId: 'crm-two', expectedRemoteVersion: 'v1', unitRecordId: unit },
    ] });
    await waitFor(() => expect((screen.getByRole('button', { name: 'دریافت همه از حسابداری' }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('cancellation does not write and releases the operation', async () => {
    confirm.mockResolvedValue(false);
    fireEvent.click(await renderReady());
    const dialog = await screen.findByRole('dialog', { name: 'دریافت کالا از حسابداری' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'انصراف' }));
    await waitFor(() => expect((screen.getByRole('button', { name: 'دریافت همه از حسابداری' }) as HTMLButtonElement).disabled).toBe(false));
    expect(writes()).toHaveLength(0);
  });

  it('does not advertise a malformed successful response as a completed transfer', async () => {
    confirm.mockResolvedValue(true);
    const original = route.getMockImplementation()!;
    route.mockImplementation(async (path, body) => body.action === 'apply-items' ? reply({}) : original(path, body));
    fireEvent.click(await renderReady());
    await chooseInfoAndReceive();
    await screen.findByText('نتیجه انتقال قابل تأیید نیست؛ قبل از تکرار، فهرست را بارگذاری مجدد کنید.');
    expect(writes()).toHaveLength(1);
    expect(snackbar.mock.calls.some(([arg]) => arg.variant === 'success')).toBe(false);
  });

  it('keeps a visible conflict refusal after the automatic preview refresh', async () => {
    confirm.mockResolvedValue(true);
    const original = route.getMockImplementation()!;
    route.mockImplementation(async (path, body) => body.action === 'apply-items'
      ? reply({ success: false, code: 'ACCOUNTING_LINK_CONFLICT' })
      : original(path, body));
    fireEvent.click(await renderReady());
    await chooseInfoAndReceive();
    const message = 'تعارض اتصال فعال کالا؛ ارتباط کالا با حسابداری را بررسی کنید.';
    await waitFor(() => expect(route.mock.calls.filter(([, body]) => body.action === 'preview-items-page' && body.refresh === true)).toHaveLength(2));
    await waitFor(() => expect((screen.getByRole('button', { name: 'دریافت همه از حسابداری' }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByText(message)).toBeTruthy();
    expect(snackbar.mock.calls.some(([arg]) => arg.variant === 'success')).toBe(false);
  });
});

describe('bounded price transfer preview', () => {
  it('previews 26 items as 25 + 1, cancels without writes, and permits a fresh confirmation', async () => {
    const many = Array.from({ length: 26 }, (_, index) => row('bulk-' + index, unit));
    const original = route.getMockImplementation()!;
    route.mockImplementation(async (path, body) => {
      if (body.action === 'preview-items-page') return reply({ page: {
        rows: many, hasNextPage: false, pageSize: 100, totalKnown: many.length,
        snapshot: { snapshotId: 'mock', syncStatus: 'COMPLETE' }, summary: { unlinked: many.length },
      } });
      if (body.action === 'preview-price-transfer') return reply({ preview: {
        selectedItems: body.selections.length, newItems: 0, existingLinkedItems: body.selections.length,
        itemIdentities: body.selections.map((selection: { externalItemId: string; internalItemId: string }) => ({externalItemId: selection.externalItemId,itemId:selection.internalItemId})),
        additions: body.selections.map((selection: { internalItemId: string }) => ({itemId:selection.internalItemId,versionId:'draft-1',unitPriceExact:'100.000000'})), updates: [], missingAmounts: [], refused: [],
        wrotePrices: false, wroteCatalog: false,
      } });
      return original(path, body);
    });
    confirm.mockResolvedValue(false);
    fireEvent.click(await renderReady());
    const modeDialog = await screen.findByRole('dialog', {name:'دریافت کالا از حسابداری'});
    const listMode=within(modeDialog).getByRole('radio',{name:/دریافت کالا با فهرست قیمت/});
    await waitFor(()=>expect((listMode as HTMLInputElement).disabled).toBe(false));
    fireEvent.click(listMode);
    await waitFor(()=>expect((within(modeDialog).getByRole('button',{name:'ادامه'}) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(modeDialog).getByRole('button', {name:'ادامه'}));
    const dialog = await screen.findByRole('dialog', { name: 'دریافت اطلاعات و قیمت کالاها' });
    const submit = within(dialog).getByRole('button', { name: 'پیش‌نمایش انتقال' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole('combobox'));
    fireEvent.click(await within(dialog).findByRole('option',{name:/نسخه ۱/}));
    fireEvent.click(submit);
    let review = await screen.findByRole('dialog', {name:'بررسی تغییرات قیمت'});
    const previews = () => route.mock.calls.filter(([, body]) => body.action === 'preview-price-transfer');
    expect(previews().map(([, body]) => body.selections.length)).toEqual([25, 1]);
    for(const [,body] of previews()){expect(body.draftPriceTransferRequest.targets).toHaveLength(1);expect(body.draftPriceTransferRequest.baseMappingId).toBeUndefined();expect(body.draftPriceTransferRequest.directBasePrice).toBeUndefined();}
    expect(writes()).toHaveLength(0);
    expect(within(review).getByRole('table',{name:'تغییرات قیمت'})).toBeTruthy();
    fireEvent.click(within(review).getByRole('button',{name:'بازگشت'}));
    const draft = await screen.findByRole('dialog',{name:'دریافت اطلاعات و قیمت کالاها'});
    fireEvent.click(within(draft).getByRole('button',{name:'پیش‌نمایش انتقال'}));
    review = await screen.findByRole('dialog',{name:'بررسی تغییرات قیمت'});
    expect(previews().map(([, body]) => body.selections.length)).toEqual([25, 1, 25, 1]);
    fireEvent.click(within(review).getByRole('button',{name:'انصراف'}));
    expect(writes()).toHaveLength(0);
  });
});

describe('base-only receive without a CRM price list', () => {
  it('reviews base price without requiring a draft and sends only reviewed prior values', async () => {
    vi.mocked(loadDraftPriceTransferContext).mockResolvedValueOnce({
      mappingRevision:'revision', adapterVersion:'1', datasetBindingId:'fixture', commercialCurrencyCode:'IRR',
      destinations:[],baseMapping:{mappingId:'base-1',sourceKind:'SellPrice',sourcePosition:null},
    });
    const original = route.getMockImplementation()!;
    route.mockImplementation(async (path,body)=>{
      if (body.action==='preview-price-transfer') return reply({preview:{
        selectedItems:2,newItems:0,existingLinkedItems:2,
        itemIdentities:body.selections.map((selection:{externalItemId:string;internalItemId:string})=>({itemId:selection.internalItemId,externalItemId:selection.externalItemId})),
        additions:[],updates:[],missingAmounts:[{itemId:'crm-two',sourceKind:'SellPrice'}],refused:[],
        baseExpectations:[{itemId:'crm-one',amount:null,currencyCode:null}],
        baseChanges:[{itemId:'crm-one',from:null,to:'12345.000000'}],
        wrotePrices:false,wroteCatalog:false,
      }});
      if (body.action==='apply-items') return reply({outcome:{createdLinks:2,updatedLinks:0,createdPrices:0,updatedBasePrices:1,refused:[],draftVersionReceipts:[]}});
      return original(path,body);
    });
    fireEvent.click(await renderReady());
    const mode = await screen.findByRole('dialog',{name:'دریافت کالا از حسابداری'});
    const baseMode=within(mode).getByRole('radio',{name:/دریافت کالا با قیمت/});
    await waitFor(()=>expect((baseMode as HTMLInputElement).disabled).toBe(false));
    fireEvent.click(baseMode);
    await waitFor(()=>expect((within(mode).getByRole('button',{name:'ادامه'}) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(mode).getByRole('button',{name:'ادامه'}));
    const options = await screen.findByRole('dialog',{name:'دریافت اطلاعات و قیمت کالاها'});
    expect(within(options).queryByRole('combobox')).toBeNull();
    expect(within(options).getByText('قیمت پایه کالا')).toBeTruthy();
    fireEvent.click(within(options).getByRole('button',{name:'پیش‌نمایش انتقال'}));
    const review=await screen.findByRole('dialog',{name:'بررسی تغییرات قیمت'});
    expect(within(review).getByText('۱۲٬۳۴۵')).toBeTruthy();
    expect(within(review).getByText(/قیمت در حسابداری موجود نیست/)).toBeTruthy();
    expect(writes()).toHaveLength(0);
    fireEvent.click(within(review).getByRole('button',{name:'تأیید و دریافت'}));
    await waitFor(()=>expect(writes()).toHaveLength(1));
    expect(writes()[0][1].draftPriceTransferRequest).toMatchObject({baseMappingId:'base-1',targets:[],skipMissing:true,baseExpectations:[{itemId:'crm-one',amount:null,currencyCode:null}]});
  });
});

it('keeps unit actions in the trailing actions column and the unit column to the unit name', async()=>{
  const original=route.getMockImplementation()!;
  const created={...row('new',null),decision:'CREATE',suggestedInternalItemId:null,suggestedInternalItemName:null};
  route.mockImplementation(async(path,body)=>body.action==='preview-items-page'
    ? reply({page:{rows:[...rows,created],hasNextPage:false,pageSize:100,totalKnown:rows.length+1,snapshot:{snapshotId:'mock',syncStatus:'COMPLETE'},summary:{unlinked:4}}})
    : original(path,body));
  await renderReady();
  const table=screen.getByRole('table',{name:'کالاهای نرم‌افزار حسابداری'});
  const headers=within(table).getAllByRole('columnheader').map(header=>header.textContent);
  expect(headers.at(-1)).toBe('عملیات');
  const newRow=within(table).getAllByRole('row').find(entry=>within(entry).queryByText('Item new')!==null)!;
  const cells=within(newRow).getAllByRole('cell');
  expect(cells[headers.indexOf('واحد')].textContent).toBe('عدد');
  expect(within(cells.at(-1)!).getByRole('button',{name:'تعیین واحد'})).toBeTruthy();
  const linkedRow=within(table).getAllByRole('row').find(entry=>within(entry).queryByText('Item one')!==null)!;
  expect(within(linkedRow).getAllByRole('cell').at(-1)!.textContent).toBe('—');

  fireEvent.click(within(cells.at(-1)!).getByRole('button',{name:'تعیین واحد'}));
  const dialog=await screen.findByRole('dialog',{name:'Item new'});
  fireEvent.focus(within(dialog).getByRole('combobox'));
  fireEvent.click(within(dialog).getByRole('option',{name:/عدد/}));
  fireEvent.click(within(dialog).getByRole('button',{name:'کالا'}));
  fireEvent.click(within(dialog).getByRole('button',{name:'انجام شد'}));
  expect(screen.queryByRole('dialog',{name:'Item new'})).toBeNull();
  expect(within(within(newRow).getAllByRole('cell').at(-1)!).getByRole('button',{name:'ویرایش واحد'})).toBeTruthy();
  expect(writes()).toHaveLength(0);
});

it('receives catalog when no price mapping exists without requiring another configuration step', async()=>{
  vi.mocked(loadDraftPriceTransferContext).mockResolvedValueOnce({mappingRevision:'revision',adapterVersion:'1',datasetBindingId:'fixture',commercialCurrencyCode:'IRR',destinations:[]});
  fireEvent.click(await renderReady());
  const dialog=await screen.findByRole('dialog',{name:'دریافت کالا از حسابداری'});
  await within(dialog).findByText(/فهرست قیمت قابل دریافت تنظیم نشده است/);
  expect(within(dialog).getAllByRole('radio')).toHaveLength(3);
  expect((within(dialog).getByRole('radio',{name:/دریافت کالا با قیمت/}) as HTMLInputElement).disabled).toBe(false);
  expect((within(dialog).getByRole('radio',{name:/دریافت کالا بدون قیمت/}) as HTMLInputElement).checked).toBe(true);
  expect((within(dialog).getByRole('radio',{name:/دریافت کالا با فهرست قیمت/}) as HTMLInputElement).disabled).toBe(true);
  expect(writes()).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole('button',{name:'تأیید و دریافت'}));
  await waitFor(()=>expect(writes()).toHaveLength(1));
  expect(writes()[0][1].applyPrices).toBe(false);
});

it('allows explicit main-price-only receive when no mapping or price list is configured',async()=>{
  vi.mocked(loadDraftPriceTransferContext).mockResolvedValueOnce({mappingRevision:'revision',adapterVersion:'1',datasetBindingId:'fixture',commercialCurrencyCode:'IRR',destinations:[]});
  const original=route.getMockImplementation()!;
  route.mockImplementation(async(path,body)=>{
    if(body.action==='preview-price-transfer')return reply({preview:{
      selectedItems:2,newItems:0,existingLinkedItems:2,
      itemIdentities:body.selections.map((selection:{externalItemId:string;internalItemId:string})=>({itemId:selection.internalItemId,externalItemId:selection.externalItemId})),
      additions:[],updates:[],missingAmounts:[{itemId:'crm-two',sourceKind:'SellPrice'}],refused:[],
      baseExpectations:[{itemId:'crm-one',amount:null,currencyCode:null}],baseChanges:[{itemId:'crm-one',from:null,to:'12345.000000'}],
      wrotePrices:false,wroteCatalog:false,
    }});
    if(body.action==='apply-items')return reply({outcome:{createdLinks:2,updatedLinks:0,createdPrices:0,updatedBasePrices:1,refused:[],draftVersionReceipts:[]}});
    return original(path,body);
  });
  fireEvent.click(await renderReady());
  const mode=await screen.findByRole('dialog',{name:'دریافت کالا از حسابداری'});
  const radio=within(mode).getByRole('radio',{name:/دریافت کالا با قیمت/});
  await waitFor(()=>expect((radio as HTMLInputElement).disabled).toBe(false));
  fireEvent.click(radio);
  fireEvent.click(within(mode).getByRole('button',{name:'ادامه'}));
  const options=await screen.findByRole('dialog',{name:'دریافت اطلاعات و قیمت کالاها'});
  expect(within(options).queryByRole('combobox')).toBeNull();
  expect(within(options).getByText(/قیمت فروش اصلی حسابداری/)).toBeTruthy();
  fireEvent.click(within(options).getByRole('button',{name:'پیش‌نمایش انتقال'}));
  const review=await screen.findByRole('dialog',{name:'بررسی تغییرات قیمت'});
  expect(writes()).toHaveLength(0);
  fireEvent.click(within(review).getByRole('button',{name:'تأیید و دریافت'}));
  await waitFor(()=>expect(writes()).toHaveLength(1));
  expect(writes()[0][1].draftPriceTransferRequest).toMatchObject({directBasePrice:true,targets:[],skipMissing:true,baseExpectations:[{itemId:'crm-one',amount:null,currencyCode:null}]});
});
