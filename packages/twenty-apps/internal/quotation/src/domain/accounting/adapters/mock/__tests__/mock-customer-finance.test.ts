import { describe, expect, it } from 'vitest';

import { MockAccountingAdapter } from 'src/domain/accounting/adapters/mock/mock-adapter';

describe('mock read-only customer finance fixtures', () => {
  const adapter = new MockAccountingAdapter();

  it('reports a deterministic summary and an explicit unavailable-credit customer', async () => {
    expect(await adapter.readCustomerFinance('105')).toEqual({ ok: true, value: {
      customerExternalId: '105',
      remain: { reportedText: '13125000', representation: 'JSON_NUMBER' },
      bookCredit: { reportedText: '105000000', representation: 'JSON_NUMBER' },
      chequeCredit: { reportedText: '42000000', representation: 'JSON_NUMBER' },
      settlementDays: 30,
    } });
    expect(await adapter.readCustomerFinance('106')).toMatchObject({ ok: true,
      value: { bookCredit: null, chequeCredit: null, settlementDays: null } });
  });

  it('refuses unknown, duplicated and non-numeric customer codes', async () => {
    const results = await Promise.all(['999', '101', 'UAT-1', ''].map(code => adapter.readCustomerFinance(code)));
    expect(results.map(result => result.ok)).toEqual([false, false, false, false]);
  });

  it('bounds ledger rows to the requested range and proformas to the requested count', async () => {
    const ledger = await adapter.readCustomerLedger('105', '2026-11-01', '2026-11-28');
    expect(ledger.ok && ledger.value.map(row => row.shownDate)).toEqual(['2026-11-01', '2026-11-11', '2026-11-21']);
    expect(await adapter.readCustomerLedger('105', '2026-11-28', '2026-11-01')).toMatchObject({ ok: false });
    const proformas = await adapter.listCustomerProformas('105', 2);
    expect(proformas.ok && proformas.value.map(row => [row.customerExternalId, row.externalDocumentId])).toEqual([['105', '10501'], ['105', '10502']]);
    expect(await adapter.listCustomerProformas('105', 101)).toMatchObject({ ok: false });
  });
});
