import {
  collectObservedTierAmounts,
  hasInvalidTierSampleAmount,
  hasObservedTierSampleInput,
  isPriceTierMappingBindingStale,
  mergeFinancialSettingsWithPriceTierMapping,
  parsePriceTierMappingDocument,
  readConnectionCommercialCurrency,
  readPriceTierMappingFromFinancialSettings,
} from 'src/modules/quotation/utils/price-tier-mapping.util';

describe('price-tier-mapping.util', () => {
  it('parses valid mappings and refuses destination conflicts', () => {
    const ok = parsePriceTierMappingDocument({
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
          sourceKind: 'SalesPrice',
          sourcePosition: 1,
          destinationKind: 'PRICE_LIST',
          priceListId: '33333333-3333-4333-8333-333333333333',
        },
      ],
    });

    expect(ok.ok).toBe(true);

    const conflict = parsePriceTierMappingDocument({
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
          sourceKind: 'SalesPrice',
          sourcePosition: 1,
          destinationKind: 'BASE',
          priceListId: null,
        },
      ],
    });

    expect(conflict.ok).toBe(false);
  });

  it('preserves zero versus missing and merges financial settings without dropping mappings', () => {
    const observed = collectObservedTierAmounts({
      sellPriceUnits: [0],
      salesPriceUnits: [100],
      priceUnitsByPosition: ['0', undefined as unknown as string],
    });

    expect(observed[0].isExplicitZero).toBe(true);
    expect(observed[0].isMissing).toBe(false);
    expect(observed[2].isExplicitZero).toBe(true);
    expect(observed[3].isMissing).toBe(true);

    const merged = mergeFinancialSettingsWithPriceTierMapping(
      { baseCurrency: 'IRR', mockProfile: 'SIMPLE' },
      {
        baseCurrency: 'IRR',
        priceTierMappings: { entries: [], datasetBindingId: null },
      },
    );

    expect(
      readPriceTierMappingFromFinancialSettings(merged),
    ).toMatchObject({ entries: [] });
  });

  it('treats every decimal spelling of zero as an explicit zero', () => {
    const zeros = ['0', '0.000000', '0.00', '0.0', '00', '000.000', '+0', '-0'];
    const observed = collectObservedTierAmounts({
      sellPriceUnits: [-0],
      salesPriceUnits: zeros,
      priceUnitsByPosition: [' 0.00 ', '', '1250.500000'],
    });

    expect(observed.slice(0, 1 + zeros.length + 1)).toEqual(
      Array.from({ length: 1 + zeros.length + 1 }, () =>
        expect.objectContaining({ isExplicitZero: true, isMissing: false }),
      ),
    );
    expect(observed[observed.length - 2]).toMatchObject({
      isExplicitZero: false,
      isMissing: true,
    });
    expect(observed[observed.length - 1]).toMatchObject({
      amountUnitsText: '1250.500000',
      isExplicitZero: false,
      isMissing: false,
    });
  });

  it('refuses malformed sample amounts but accepts decimals and missing slots', () => {
    expect(
      hasInvalidTierSampleAmount({
        sellPriceUnits: [0],
        salesPriceUnits: ['0.00', null, '', '1250.5'],
        priceUnitsByPosition: [' 7 '],
      }),
    ).toBe(false);

    for (const malformed of ['abc', '1,250', '0x0', '1e3', 'NaN', '.5']) {
      expect(
        hasInvalidTierSampleAmount({ salesPriceUnits: ['1', malformed] }),
      ).toBe(true);
    }

    expect(
      hasInvalidTierSampleAmount({
        sellPriceUnits: [{} as unknown as string],
      }),
    ).toBe(true);
  });

  it('detects missing sample observation and stale binding metadata', () => {
    expect(hasObservedTierSampleInput(undefined)).toBe(false);
    expect(hasObservedTierSampleInput({})).toBe(false);
    expect(hasObservedTierSampleInput({ sellPriceUnits: [1] })).toBe(true);

    expect(readConnectionCommercialCurrency({ baseCurrency: 'IRR' })).toBe('IRR');
    expect(readConnectionCommercialCurrency({})).toBeNull();

    const document = parsePriceTierMappingDocument({
      adapterVersion: 'v1',
      datasetBindingId: 'dataset-a',
      entries: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'BASE',
          priceListId: null,
        },
      ],
    });

    expect(document.ok).toBe(true);
    if (document.ok) {
      expect(
        isPriceTierMappingBindingStale(document.value, {
          adapterVersion: 'v1',
          datasetBindingId: 'dataset-a',
        }),
      ).toBe(false);
      expect(
        isPriceTierMappingBindingStale(document.value, {
          adapterVersion: 'v2',
          datasetBindingId: 'dataset-a',
        }),
      ).toBe(true);
    }
  });
});
