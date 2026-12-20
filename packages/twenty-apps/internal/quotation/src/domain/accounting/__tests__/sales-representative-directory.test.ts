import { describe, expect, it } from 'vitest';

import {
  appendImportedRepresentatives,
  buildSalesRepresentativeImportPreview,
  validateRepresentativeDraft,
} from 'src/domain/accounting/sales-representative-directory';

const existing = [
  { id: 'rep-1', name: 'علی احمدی', code: '10', isActive: true },
  { id: 'rep-3', name: 'مریم کریمی', code: '11', isActive: false },
];

describe('sales representative import preview', () => {
  it('detects header columns and classifies every row', () => {
    const preview = buildSalesRepresentativeImportPreview(
      [
        ['کد حسابداری', 'نام مسئول فروش'],
        ['۲۰', 'رضا رضایی'],
        ['10', 'علی احمدی'],
        ['11', 'نام دیگر'],
        ['20', 'تکراری'],
        ['abc', 'کد بد'],
        ['30', ''],
      ],
      existing,
    );

    expect(preview.map((row) => row.status)).toEqual([
      'NEW',
      'EXISTS',
      'CODE_TAKEN',
      'DUPLICATE_IN_FILE',
      'INVALID_CODE',
      'MISSING_NAME',
    ]);
    expect(preview[0]).toMatchObject({ name: 'رضا رضایی', code: '20' });
  });

  it('appends only new rows as active representatives', () => {
    const preview = buildSalesRepresentativeImportPreview(
      [['نام', 'کد'], ['رضا رضایی', '20'], ['علی احمدی', '10']],
      existing,
    );

    expect(appendImportedRepresentatives(existing, preview, () => 'rep-2')).toEqual([
      ...existing,
      { id: 'rep-2', name: 'رضا رضایی', code: '20', isActive: true },
    ]);
  });

  it('rejects a manual entry that reuses another representative code', () => {
    expect(
      validateRepresentativeDraft({ id: null, name: 'جدید', codeText: '10' }, existing),
    ).toEqual({ ok: false, error: 'CODE_DUPLICATE' });
    expect(
      validateRepresentativeDraft({ id: 'rep-1', name: 'علی', codeText: '10' }, existing),
    ).toEqual({ ok: true, name: 'علی', code: '10' });
  });
});
