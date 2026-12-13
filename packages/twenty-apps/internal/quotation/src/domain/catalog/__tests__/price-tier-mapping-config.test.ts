import { describe, expect, it } from 'vitest';

import {
  buildPriceTierPreview,
  collectObservedTierAmounts,
  parsePriceTierMappingDocument,
} from 'src/domain/catalog/price-tier-mapping-config';

describe('price tier mapping config', () => {
  it('rejects duplicate source and duplicate price-list destinations', () => {
    const duplicateSource = parsePriceTierMappingDocument({
      entries: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'BASE',
          priceListId: null,
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'PRICE_LIST',
          priceListId: '33333333-3333-4333-8333-333333333333',
        },
      ],
    });

    expect(duplicateSource.ok).toBe(false);

    const duplicateList = parsePriceTierMappingDocument({
      entries: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          sourceKind: 'SalesPrice',
          sourcePosition: 1,
          destinationKind: 'PRICE_LIST',
          priceListId: '33333333-3333-4333-8333-333333333333',
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          sourceKind: 'SalesPrice',
          sourcePosition: 2,
          destinationKind: 'PRICE_LIST',
          priceListId: '33333333-3333-4333-8333-333333333333',
        },
      ],
    });

    expect(duplicateList.ok).toBe(false);
  });

  it('preserves explicit zero and missing slots in preview', () => {
    const parsed = parsePriceTierMappingDocument({
      entries: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'BASE',
          priceListId: null,
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          sourceKind: 'SalesPrice10',
          sourcePosition: 4,
          destinationKind: 'PRICE_LIST',
          priceListId: '33333333-3333-4333-8333-333333333333',
        },
        {
          id: '44444444-4444-4444-8444-444444444444',
          sourceKind: 'UnknownTier',
          sourcePosition: 1,
          destinationKind: 'PRICE_LIST',
          priceListId: '55555555-5555-4555-8555-555555555555',
        },
      ],
    });

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }

    const observed = collectObservedTierAmounts({
      sellPriceUnits: [1250000],
      priceUnitsByPosition: ['1250000', '1100000', '980000', '0'],
      currencyCode: 'IRR',
    });
    const rows = buildPriceTierPreview({
      document: parsed.value,
      observed,
      priceLists: [
        { id: '33333333-3333-4333-8333-333333333333', name: 'عمده' },
        { id: '55555555-5555-4555-8555-555555555555', name: 'نماینده' },
      ],
      currentBaseAmountUnitsText: '1000000',
      currentListAmounts: new Map([
        ['33333333-3333-4333-8333-333333333333', '900000'],
      ]),
    });

    expect(rows[0].proposedAmountUnitsText).toBe('1250000');
    expect(rows[1].sourceIsExplicitZero).toBe(true);
    expect(rows[1].proposedAmountUnitsText).toBe('0');
    expect(rows[2].validation).toBe('REVIEW_REQUIRED');
  });
});
