import { describe, expect, it } from 'vitest';

import { buildDraftQuotationPreview } from 'src/domain/quotation/draft-preview';

const baseLine = {
  clientLineId: 'line-1',
  catalogItemId: 'item-1',
  kind: 'PRODUCT' as const,
  name: 'کالا',
  description: null,
  unit: 'عدد',
  quantityText: '1',
  unitPriceText: '100000',
  moneyUnit: 'TOMAN' as const,
  discount: { kind: 'NONE' as const },
};

describe('buildDraftQuotationPreview', () => {
  it('keeps totals for valid lines while flagging incomplete ones', () => {
    const preview = buildDraftQuotationPreview({
      quotationId: null,
      status: 'DRAFT',
      customerType: 'COMPANY',
      personId: null,
      companyId: 'company-1',
      name: 'پیش‌نمایش',
      paymentTerms: null,
      taxPolicy: 'IR_VAT_9',
      documentDiscount: { kind: 'NONE' },
      displayMoneyUnit: 'TOMAN',
      lines: [
        baseLine,
        {
          ...baseLine,
          clientLineId: 'line-2',
          catalogItemId: null,
          name: '',
          unitPriceText: '',
        },
      ],
    });

    expect(preview.linePreviews[0].ok).toBe(true);
    expect(preview.linePreviews[1].ok).toBe(false);
    expect(preview.partialPlan?.ok).toBe(true);
    expect(preview.canSave).toBe(false);
    expect(preview.fullPlan.ok).toBe(false);
  });

  it('allows save only when every line is valid', () => {
    const preview = buildDraftQuotationPreview({
      quotationId: null,
      status: 'DRAFT',
      customerType: 'COMPANY',
      personId: null,
      companyId: 'company-1',
      name: 'کامل',
      paymentTerms: null,
      taxPolicy: 'IR_VAT_9',
      documentDiscount: { kind: 'NONE' },
      displayMoneyUnit: 'TOMAN',
      lines: [baseLine],
    });

    expect(preview.canSave).toBe(true);
    expect(preview.fullPlan.ok).toBe(true);
  });
  it.each([
    { unitPriceText: '-1000' }, { unitPriceText: '1e3' },
    { unitPriceText: '12.3.4' }, { unitPriceText: '1.1234567' },
    { unitPriceText: '1 00' }, { unitPriceText: '1,00' },
    { quantityText: '1,2' }, { quantityText: '1 2' },
    { quantityText: '1.1234567' }, { quantityText: '1e3' },
    { discount: { kind: 'RATE' as const, percentText: '1 2' } },
    { discount: { kind: 'AMOUNT' as const, text: '-100' } },
  ])('blocks persistence of ambiguous figures: %j', (patch) => {
    const preview = buildDraftQuotationPreview({
      quotationId: null, status: 'DRAFT', customerType: 'COMPANY',
      personId: null, companyId: 'company-1', name: 'نمونه',
      paymentTerms: null, taxPolicy: 'IR_VAT_9',
      documentDiscount: { kind: 'NONE' }, displayMoneyUnit: 'TOMAN',
      lines: [{ ...baseLine, ...patch }],
    });
    expect(preview.canSave).toBe(false);
    expect(preview.fullPlan.ok).toBe(false);
    expect(preview.partialPlan).toBeNull();
  });

  it('retains exact amount for 1.5 × 12345678', () => {
    const preview = buildDraftQuotationPreview({
      quotationId: null, status: 'DRAFT', customerType: 'COMPANY',
      personId: null, companyId: 'company-1', name: 'نمونه',
      paymentTerms: null, taxPolicy: 'IR_VAT_9',
      documentDiscount: { kind: 'NONE' }, displayMoneyUnit: 'TOMAN',
      lines: [{ ...baseLine, quantityText: '۱٫۵', unitPriceText: '۱۲٬۳۴۵٬۶۷۸' }],
    });
    expect(preview.canSave).toBe(true);
    if (!preview.fullPlan.ok) throw new Error('expected valid plan');
    expect(preview.fullPlan.value.lines[0].quantityExact).toBe('1.500000');
    expect(preview.fullPlan.value.lines[0].unitPriceExact).toBe('123456780.000000');
  });
});
