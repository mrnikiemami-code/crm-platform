import {
  normalizeSalesRepresentativeCode,
  parseSalesRepresentativeEntries,
  readSalesRepresentativeDirectory,
  salesRepresentativeDirectoryRevision,
} from 'src/modules/quotation/utils/sales-representative-directory.util';

const firstId = '11111111-1111-4111-8111-111111111111';
const secondId = '22222222-2222-4222-8222-222222222222';

describe('sales representative directory', () => {
  it('normalizes Persian digits and rejects codes outside the accounting range', () => {
    expect(normalizeSalesRepresentativeCode('۱۲۳')).toBe('123');
    expect(normalizeSalesRepresentativeCode(42)).toBe('42');
    expect(normalizeSalesRepresentativeCode('0')).toBeNull();
    expect(normalizeSalesRepresentativeCode('2147483648')).toBeNull();
    expect(normalizeSalesRepresentativeCode('12a')).toBeNull();
  });

  it('refuses a duplicate accounting code within one directory', () => {
    const outcome = parseSalesRepresentativeEntries([
      { id: firstId, name: 'علی', code: '10', isActive: true },
      { id: secondId, name: 'رضا', code: '۱۰', isActive: true },
    ]);

    expect(outcome).toMatchObject({ ok: false, code: 'SALES_REP_CODE_DUPLICATE' });
  });

  it('refuses a missing name', () => {
    expect(
      parseSalesRepresentativeEntries([
        { id: firstId, name: '  ', code: '10', isActive: true },
      ]),
    ).toMatchObject({ ok: false, code: 'SALES_REP_NAME_REQUIRED' });
  });

  it('reads an absent directory as empty and a stored one with its connection', () => {
    expect(readSalesRepresentativeDirectory({})).toMatchObject({
      ok: true,
      value: { entries: [] },
    });

    const outcome = readSalesRepresentativeDirectory({
      salesRepresentatives: {
        connectionId: secondId,
        entries: [{ id: firstId, name: 'علی  احمدی', code: '7', isActive: false }],
        updatedAt: null,
      },
    });

    expect(outcome).toMatchObject({
      ok: true,
      value: {
        connectionId: secondId,
        entries: [{ id: firstId, name: 'علی احمدی', code: '7', isActive: false }],
      },
    });
  });

  it('keeps the revision stable when the stored keys come back reordered', () => {
    const saved = {
      salesRepresentatives: {
        connectionId: secondId,
        entries: [{ id: firstId, name: 'علی', code: '7', isActive: true }],
        updatedAt: null,
      },
      salesRepresentativeRevision: 'r1',
    };
    const reloaded = {
      salesRepresentativeRevision: 'r1',
      salesRepresentatives: {
        updatedAt: null,
        entries: [{ id: firstId, code: '7', name: 'علی', isActive: true }],
        connectionId: secondId,
      },
    };

    expect(salesRepresentativeDirectoryRevision(reloaded)).toBe(
      salesRepresentativeDirectoryRevision(saved),
    );
    expect(
      salesRepresentativeDirectoryRevision({
        ...reloaded,
        salesRepresentativeRevision: 'r2',
      }),
    ).not.toBe(salesRepresentativeDirectoryRevision(saved));
  });
});
