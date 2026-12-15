import { completeDecimalFieldText } from 'src/domain/money/money-input-text';

export type PublishedPriceInterval = {
  id: string;
  versionNumber: number;
  effectiveFrom: string | null;
  effectiveTo: string | null;
};

export type PricePublicationPlan =
  | { ok: false; code: 'PRICE_VERSION_DATE_INVALID' | 'PRICE_VERSION_RANGE_INVALID' | 'PRICE_VERSION_START_BEFORE_TODAY' | 'PRICE_VERSION_OVERLAP' }
  | {
    ok: true;
    effectiveFrom: string;
    effectiveTo: string | null;
    closeVersionId: string | null;
    closeEffectiveTo: string | null;
    gapBefore: boolean;
    gapAfter: boolean;
    notes: string[];
  };

const isoDay = (value: unknown): string | null => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) {
    throw new Error('PRICE_VALIDITY_DATE_INVALID');
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error('PRICE_VALIDITY_DATE_INVALID');
  }
  return value;
};

export const shiftIsoDay = (iso: string, delta: number): string => {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
};

const overlaps = (version: PublishedPriceInterval, start: string, end: string | null): boolean =>
  (version.effectiveFrom === null || end === null || version.effectiveFrom <= end)
  && (version.effectiveTo === null || version.effectiveTo >= start);

// Same inclusive-day rules as the server. The dialog shows the plan; publish still rechecks it.
export const planPriceListPublication = (input: {
  today: string;
  effectiveFrom: unknown;
  effectiveTo: unknown;
  published: readonly PublishedPriceInterval[];
}): PricePublicationPlan => {
  let today: string;
  let effectiveFrom: string | null;
  let effectiveTo: string | null;
  try {
    today = isoDay(input.today) ?? '';
    if (!today) return { ok: false, code: 'PRICE_VERSION_DATE_INVALID' };
    effectiveFrom = isoDay(input.effectiveFrom);
    effectiveTo = isoDay(input.effectiveTo);
    if (effectiveFrom !== null && effectiveTo !== null && effectiveFrom > effectiveTo) {
      return { ok: false, code: 'PRICE_VERSION_RANGE_INVALID' };
    }
  } catch {
    return { ok: false, code: 'PRICE_VERSION_DATE_INVALID' };
  }
  if (effectiveFrom === null || effectiveFrom < today) return { ok: false, code: 'PRICE_VERSION_START_BEFORE_TODAY' };
  const published = [...input.published].sort((left, right) => {
    if (left.effectiveFrom === right.effectiveFrom) return left.versionNumber - right.versionNumber;
    if (left.effectiveFrom === null) return -1;
    if (right.effectiveFrom === null) return 1;
    return left.effectiveFrom < right.effectiveFrom ? -1 : 1;
  });
  const overlapping = published.filter((version) => overlaps(version, effectiveFrom, effectiveTo));
  const prior = published.filter((version) => version.effectiveFrom === null || version.effectiveFrom < effectiveFrom).at(-1) ?? null;
  const canClose = overlapping.length === 1
    && prior !== null
    && overlapping[0]?.id === prior.id
    && prior.effectiveTo === null
    && (prior.effectiveFrom === null || prior.effectiveFrom <= today);
  if (overlapping.length > 0 && !canClose) return { ok: false, code: 'PRICE_VERSION_OVERLAP' };
  const closeEffectiveTo = canClose && prior ? shiftIsoDay(effectiveFrom, -1) : null;
  const gapBefore = !canClose && prior !== null && prior.effectiveTo !== null && prior.effectiveTo < shiftIsoDay(effectiveFrom, -1);
  const next = effectiveTo === null ? undefined : published.find((version) => version.effectiveFrom !== null && version.effectiveFrom > effectiveTo);
  const gapAfter = effectiveTo !== null && (next === undefined || next.effectiveFrom! > shiftIsoDay(effectiveTo, 1));
  const notes: string[] = [];
  if (canClose && closeEffectiveTo) notes.push(`اعتبار نسخه قبلی تا ${closeEffectiveTo} پایان می‌یابد.`);
  if (gapBefore) notes.push('بین نسخه قبلی و نسخه جدید فاصله بدون قیمت معتبر وجود دارد.');
  if (gapAfter) notes.push('پس از پایان این نسخه، تا شروع نسخه بعدی قیمت معتبر وجود نخواهد داشت.');
  return { ok: true, effectiveFrom, effectiveTo, closeVersionId: canClose && prior ? prior.id : null, closeEffectiveTo, gapBefore, gapAfter, notes };
};

export const publicationNeedsConfirmation = (plan: PricePublicationPlan): boolean =>
  plan.ok && (plan.closeVersionId !== null || plan.gapBefore || plan.gapAfter);

// Empty stays empty. Zero is a real six-decimal amount.
export const toExactMoney = (display: string): string | null => {
  if (display.trim() === '') return null;
  const parsed = completeDecimalFieldText(display, 'money');
  if (!parsed.ok) return null;
  const [whole = '', fraction = ''] = parsed.value.split('.');
  if (fraction.length > 6 || whole.length > 20) return null;
  const normalizedWhole = whole.replace(/^0+(?=\d)/, '') || '0';
  return `${normalizedWhole}.${fraction.padEnd(6, '0')}`;
};
