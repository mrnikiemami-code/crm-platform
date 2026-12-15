import { describe, expect, it } from 'vitest';

import { planPriceListPublication, publicationNeedsConfirmation, toExactMoney } from 'src/domain/catalog/price-list-version-plan';

const published = { id: '11111111-1111-4111-8111-111111111111', versionNumber: 1, effectiveFrom: '2026-12-01', effectiveTo: null };

describe('price list publication plan', () => {
  it('closes one open prior only when the start is today or later', () => {
    const plan = planPriceListPublication({ today: '2026-12-15', effectiveFrom: '2026-12-15', effectiveTo: null, published: [published] });
    expect(plan).toMatchObject({ ok: true, closeVersionId: published.id, closeEffectiveTo: '2026-12-14' });
    expect(publicationNeedsConfirmation(plan)).toBe(true);
  });

  it('refuses a second overlap and reports a gap that needs confirmation', () => {
    expect(planPriceListPublication({
      today: '2026-12-15', effectiveFrom: '2026-12-15', effectiveTo: null,
      published: [{ ...published, effectiveTo: '2026-12-20' }],
    })).toMatchObject({ ok: false, code: 'PRICE_VERSION_OVERLAP' });
    const gap = planPriceListPublication({
      today: '2026-12-15', effectiveFrom: '2026-12-20', effectiveTo: null,
      published: [{ ...published, effectiveTo: '2026-12-16' }],
    });
    expect(gap).toMatchObject({ ok: true, closeVersionId: null, gapBefore: true });
    expect(publicationNeedsConfirmation(gap)).toBe(true);
  });

  it('keeps zero distinct from an empty amount', () => {
    expect(toExactMoney('')).toBeNull();
    expect(toExactMoney('۰')).toBe('0.000000');
    expect(toExactMoney('۱۲٫۳۴')).toBe('12.340000');
  });
});
