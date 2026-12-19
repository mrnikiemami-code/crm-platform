import { parseDraftPriceTransferRequest, resolveDraftPriceTargets, planDraftPricePatches, planBasePricePatches } from 'src/modules/quotation/services/accounting-price-draft-target.policy';
import { priceTierMappingRevision } from 'src/modules/quotation/utils/price-tier-mapping.util';

const mappingId = '11111111-1111-4111-8111-111111111111';
const priceListId = '22222222-2222-4222-8222-222222222222';
const versionId = '33333333-3333-4333-8333-333333333333';
const otherId = '44444444-4444-4444-8444-444444444444';
const expectedUpdatedAt = '2026-12-16T00:00:00.000Z';
const settings = {
  baseCurrency: 'IRR',
  priceTierMappingRevision: 'fixture-1',
  priceTierMappings: {
    adapterVersion: '1', datasetBindingId: 'dataset', updatedAt: expectedUpdatedAt,
    entries: [{ id: mappingId, sourceKind: 'SellPrice', sourcePosition: null,
      destinationKind: 'PRICE_LIST', priceListId, label: null }],
  },
};
const connection = { isActive: true, adapterId: 'mock', adapterVersion: '1',
  datasetBindingId: 'dataset', financialSettings: settings };
const lists = [{ id: priceListId, code: 'TEST-IRR', isActive: true, currencyCode: 'IRR' }];
const versions = [{ id: versionId, priceListId, state: 'DRAFT', updatedAt: expectedUpdatedAt }];
const target = { mappingId, priceListId, versionId, expectedUpdatedAt };
const request = { expectedMappingRevision: priceTierMappingRevision(settings),
  expectedAdapterVersion: '1', expectedDatasetBindingId: 'dataset', targets: [target] };

describe('T09 explicit draft price destination policy', () => {
  it('binds the selected draft to the server-side tier mapping', () => {
    const parsed = parseDraftPriceTransferRequest(request);
    expect(parsed).toEqual(request);
    expect(resolveDraftPriceTargets(parsed!, connection, lists, versions)).toEqual({
      ok: true, currencyCode: 'IRR', targets: [{ ...target, sourceKind: 'SellPrice', sourcePosition: null }],
    });
  });

  it('rejects implicit, duplicated or malformed targets', () => {
    expect(parseDraftPriceTransferRequest(null)).toBeNull();
    expect(parseDraftPriceTransferRequest({ ...request, targets: [] })).toBeNull();
    expect(parseDraftPriceTransferRequest({ ...request, targets: [target, target] })).toBeNull();
    expect(parseDraftPriceTransferRequest({ ...request, targets: [{ ...target, expectedUpdatedAt: '2026-12-16' }] })).toBeNull();
  });

  it('rejects published, missing, foreign and stale versions', () => {
    expect(resolveDraftPriceTargets(request, connection, lists, [{ ...versions[0], state: 'PUBLISHED' }])).toEqual({ ok: false, code: 'PRICE_VERSION_LOCKED' });
    expect(resolveDraftPriceTargets(request, connection, lists, [])).toEqual({ ok: false, code: 'PRICE_VERSION_NOT_FOUND' });
    expect(resolveDraftPriceTargets(request, connection, lists, [{ ...versions[0], priceListId: otherId }])).toEqual({ ok: false, code: 'PRICE_VERSION_NOT_FOUND' });
    expect(resolveDraftPriceTargets(request, connection, lists, [{ ...versions[0], updatedAt: '2026-12-17T00:00:00.000Z' }])).toEqual({ ok: false, code: 'PRICE_VERSION_STALE' });
  });

  it('rejects changed connection, mapping, list and currency', () => {
    expect(resolveDraftPriceTargets(request, { ...connection, datasetBindingId: 'other' }, lists, versions)).toEqual({ ok: false, code: 'ACCOUNTING_CONNECTION_CHANGED' });
    expect(resolveDraftPriceTargets(request, { ...connection, financialSettings: { ...settings, priceTierMappingRevision: 'fixture-2' } }, lists, versions)).toEqual({ ok: false, code: 'PRICE_TIER_MAPPING_CHANGED' });
    expect(resolveDraftPriceTargets({ ...request, targets: [{ ...target, priceListId: otherId }] }, connection, lists, versions)).toEqual({ ok: false, code: 'PRICE_TIER_DESTINATION_CHANGED' });
    expect(resolveDraftPriceTargets(request, connection, [{ ...lists[0], isActive: false }], versions)).toEqual({ ok: false, code: 'PRICE_LIST_UNAVAILABLE' });
    expect(resolveDraftPriceTargets(request, connection, [{ ...lists[0], currencyCode: 'USD' }], versions)).toEqual({ ok: false, code: 'PRICE_COMMERCIAL_CURRENCY_MISMATCH' });
    expect(resolveDraftPriceTargets(request, { ...connection, adapterId: 'asan' }, lists, versions)).toEqual({ ok: false, code: 'ASAN_LIVE_IMPORT_NOT_APPROVED' });
  });

  it('treats an empty stored dataset binding as the null binding the client confirms', () => {
    const unboundSettings = { ...settings, priceTierMappings: { ...settings.priceTierMappings, datasetBindingId: null } };
    const unboundRequest = { ...request, expectedMappingRevision: priceTierMappingRevision(unboundSettings), expectedDatasetBindingId: null };
    const result = resolveDraftPriceTargets(unboundRequest,
      { ...connection, datasetBindingId: '', financialSettings: unboundSettings }, lists, versions);
    expect(result).toMatchObject({ ok: true, currencyCode: 'IRR' });
    expect(resolveDraftPriceTargets({ ...unboundRequest, expectedDatasetBindingId: 'dataset' },
      { ...connection, datasetBindingId: '', financialSettings: unboundSettings }, lists, versions))
      .toEqual({ ok: false, code: 'ACCOUNTING_CONNECTION_CHANGED' });
  });

  it('does not substitute the default list for a BASE mapping', () => {
    const baseSettings = { ...settings, priceTierMappings: { ...settings.priceTierMappings,
      entries: [{ ...settings.priceTierMappings.entries[0], destinationKind: 'BASE', priceListId: null }] } };
    expect(resolveDraftPriceTargets({ ...request, expectedMappingRevision: priceTierMappingRevision(baseSettings) },
      { ...connection, financialSettings: baseSettings }, lists, versions)).toEqual({ ok: false, code: 'PRICE_TIER_DESTINATION_CHANGED' });
  });
});

describe('T09 exact mapped tier patches', () => {
  const sell = { ...target, sourceKind: 'SellPrice', sourcePosition: null };
  const tier = { sourceKind: 'SellPrice', sourcePosition: null, unitPriceExact: '0', currencyCode: 'IRR' };
  const itemId = '55555555-5555-4555-8555-555555555555';
  const second = { ...sell, mappingId: '66666666-6666-4666-8666-666666666666',
    priceListId: otherId, versionId: '77777777-7777-4777-8777-777777777777',
    sourceKind: 'SalesPrice', sourcePosition: 1 };
  it('plans each mapped tier independently and preserves explicit zero', () => {
    expect(planDraftPricePatches([sell, second], 'IRR', [{ itemId, tiers: [
      tier, { ...tier, sourceKind: 'SalesPrice', sourcePosition: 1, unitPriceExact: '420000.125' },
    ] }])).toEqual({ ok: true, patches: [
      { priceListId, versionId, itemId, unitPriceExact: '0.000000' },
      { priceListId: otherId, versionId: second.versionId, itemId, unitPriceExact: '420000.125000' },
    ] });
  });
  it('refuses the whole plan when a selected tier is missing, invalid or ambiguous', () => {
    expect(planDraftPricePatches([sell, second], 'IRR', [{ itemId, tiers: [tier] }])).toEqual({ ok: false, code: 'PRICE_TIER_AMOUNT_MISSING' });
    expect(planDraftPricePatches([sell], 'IRR', [{ itemId, tiers: [{ ...tier, unitPriceExact: null }] }])).toEqual({ ok: false, code: 'PRICE_TIER_AMOUNT_MISSING' });
    expect(planDraftPricePatches([sell], 'IRR', [{ itemId, tiers: [tier, tier] }])).toEqual({ ok: false, code: 'PRICE_TIER_BINDING_DUPLICATE' });
    expect(planDraftPricePatches([sell], 'IRR', [{ itemId, tiers: [{ ...tier, unitPriceExact: '1e6' }] }])).toEqual({ ok: false, code: 'INVALID_EXACT_AMOUNT' });
    expect(planDraftPricePatches([sell], 'IRR', [{ itemId, tiers: [{ ...tier, currencyCode: 'USD' }] }])).toEqual({ ok: false, code: 'PRICE_COMMERCIAL_CURRENCY_MISMATCH' });
  });
});

describe('independent base price and optional lists', () => {
  const baseSettings = {...settings, priceTierMappings:{...settings.priceTierMappings,
    entries:[{...settings.priceTierMappings.entries[0],destinationKind:'BASE',priceListId:null}]}};
  const baseRequest = {...request,expectedMappingRevision:priceTierMappingRevision(baseSettings),targets:[],baseMappingId:mappingId,skipMissing:true};
  const itemId = '55555555-5555-4555-8555-555555555555';
  const source = {sourceKind:'SellPrice',sourcePosition:null};
  const tier = {...source,currencyCode:'IRR',unitPriceExact:'0.000000'};
  it('allows explicitly mapped base price with no price list and refuses an unrelated mapping', () => {
    expect(parseDraftPriceTransferRequest(baseRequest)).toEqual(baseRequest);
    expect(resolveDraftPriceTargets(baseRequest,{...connection,financialSettings:baseSettings},[],[])).toEqual({ok:true,targets:[],currencyCode:'IRR',base:source});
    expect(resolveDraftPriceTargets({...baseRequest,baseMappingId:otherId},{...connection,financialSettings:baseSettings},[],[])).toEqual({ok:false,code:'PRICE_TIER_DESTINATION_CHANGED'});
  });
  it('keeps missing prices unchanged, preserves explicit zero, and refuses invalid amounts', () => {
    expect(planBasePricePatches(source,'IRR',[{itemId,tiers:[]}],true)).toEqual({ok:true,patches:[]});
    expect(planBasePricePatches(source,'IRR',[{itemId,tiers:[tier]}],true)).toEqual({ok:true,patches:[{itemId,unitPriceExact:'0.000000'}]});
    expect(planBasePricePatches(source,'IRR',[{itemId,tiers:[{...tier,unitPriceExact:null,invalid:true}]}],true)).toEqual({ok:false,code:'INVALID_EXACT_AMOUNT'});
    expect(planBasePricePatches(source,'IRR',[{itemId,tiers:[{...tier,currencyCode:'USD'}]}],true)).toEqual({ok:false,code:'PRICE_COMMERCIAL_CURRENCY_MISMATCH'});
  });
  it('skips absent supplemental prices only when explicitly requested', () => {
    const targetTier = {...target,sourceKind:'SalesPrice',sourcePosition:1};
    expect(planDraftPricePatches([targetTier],'IRR',[{itemId,tiers:[tier]}],true)).toEqual({ok:true,patches:[]});
    expect(planDraftPricePatches([targetTier],'IRR',[{itemId,tiers:[tier]}])).toEqual({ok:false,code:'PRICE_TIER_AMOUNT_MISSING'});
  });
  it('rejects an expired list even when a draft id is supplied', () => {
    expect(resolveDraftPriceTargets(request,connection,[{...lists[0],validTo:'2000-01-01'}],versions)).toEqual({ok:false,code:'PRICE_LIST_UNAVAILABLE'});
  });
});

describe('explicit main price without a list or base mapping',()=>{
  const emptySettings={...settings,priceTierMappings:{...settings.priceTierMappings,entries:[]}};
  const direct={...request,expectedMappingRevision:priceTierMappingRevision(emptySettings),targets:[],directBasePrice:true as const,skipMissing:true};
  it('resolves the documented main selling price without a list',()=>{
    expect(parseDraftPriceTransferRequest(direct)).toEqual(direct);
    expect(resolveDraftPriceTargets(direct,{...connection,financialSettings:emptySettings},[],[])).toEqual({ok:true,targets:[],currencyCode:'IRR',base:{sourceKind:'SellPrice',sourcePosition:null}});
    expect(resolveDraftPriceTargets({...direct,expectedMappingRevision:request.expectedMappingRevision},connection,lists,versions)).toEqual({ok:true,targets:[],currencyCode:'IRR',base:{sourceKind:'SellPrice',sourcePosition:null}});
  });
  it('refuses a direct request combined with a list or an explicit base mapping',()=>{
    expect(parseDraftPriceTransferRequest({...direct,targets:[target]})).toBeNull();
    expect(parseDraftPriceTransferRequest({...direct,baseMappingId:mappingId})).toBeNull();
    const baseSettings={...settings,priceTierMappings:{...settings.priceTierMappings,entries:[{...settings.priceTierMappings.entries[0],destinationKind:'BASE',priceListId:null}]}};
    expect(resolveDraftPriceTargets({...direct,expectedMappingRevision:priceTierMappingRevision(baseSettings)},{...connection,financialSettings:baseSettings},[],[])).toEqual({ok:false,code:'PRICE_TIER_DESTINATION_CHANGED'});
  });
  it('does not weaken preview or revision checks',()=>{
    expect(parseDraftPriceTransferRequest({...direct,baseExpectations:[{itemId:otherId,amount:null,currencyCode:null}]})).not.toBeNull();
    expect(resolveDraftPriceTargets(direct,connection,[],[])).toEqual({ok:false,code:'PRICE_TIER_MAPPING_CHANGED'});
  });
});
