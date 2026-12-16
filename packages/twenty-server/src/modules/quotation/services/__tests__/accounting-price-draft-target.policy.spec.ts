import { parseDraftPriceTransferRequest, resolveDraftPriceTargets } from 'src/modules/quotation/services/accounting-price-draft-target.policy';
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

  it('does not substitute the default list for a BASE mapping', () => {
    const baseSettings = { ...settings, priceTierMappings: { ...settings.priceTierMappings,
      entries: [{ ...settings.priceTierMappings.entries[0], destinationKind: 'BASE', priceListId: null }] } };
    expect(resolveDraftPriceTargets({ ...request, expectedMappingRevision: priceTierMappingRevision(baseSettings) },
      { ...connection, financialSettings: baseSettings }, lists, versions)).toEqual({ ok: false, code: 'PRICE_TIER_DESTINATION_CHANGED' });
  });
});
