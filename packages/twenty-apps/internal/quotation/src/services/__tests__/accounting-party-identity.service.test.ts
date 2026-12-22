import { describe, expect, it } from 'vitest';
import { collectPartyMatchCandidates, crmPartyFields, enrichPartyRows, loadCrmPartyIdentities, resolvePartyIdentity, stableCustomerRecordId, type CrmPartyIdentity } from 'src/services/accounting-party-identity.service';
import { mergeSourcePartyProfile } from 'src/domain/accounting/party-profile';
import { MOCK_PARTY_UAT_100 } from 'src/domain/accounting/adapters/mock/mock-dataset';
import { planPartyImport } from 'src/domain/accounting/import-plan';
import { normalizeNationalCode } from 'src/domain/accounting/party-identity';

const remote = { fullName: 'علی احمدی', nationalCode: '۰۰۱۲۳۴۵۶۷۸', mobile: '09121234567' };
const person: CrmPartyIdentity = {
  id: 'person-1', partyType: 'PERSON', name: 'علی قدیمی', nationalCode: '0012345678',
  mobile: '09120000000',
  phones: { primaryPhoneNumber: '9120000000', primaryPhoneCountryCode: 'IR', primaryPhoneCallingCode: '+98', additionalPhones: [] },
};
describe('accounting CRM identity authority', () => {
  it('lists only this accounting customer’s non-deleted identity matches, strongest first', () => {
    const [row] = planPartyImport({
      remoteParties: [{ ...MOCK_PARTY_UAT_100[0], ...remote, externalPartyId: 'R1', partyType: 'PERSON', legalNationalId: null }],
      links: [], crmParties: [],
    }).rows;
    const mobileOnly = { ...person, id: 'mobile-match', name: 'مشتری دوم', nationalCode: null, mobile: '+989121234567' };
    const unrelated = { ...person, id: 'unrelated', name: 'نام دیگر', nationalCode: null, mobile: '09129999999' };
    const deleted = { ...person, id: 'deleted', deletedAt: '2026-11-26T12:00:00Z' };
    expect(collectPartyMatchCandidates(row, [unrelated, mobileOnly, deleted, person])).toEqual({
      matchCandidates: [
        { id: person.id, label: person.name, partyType: 'PERSON', matchedBy: ['NATIONAL_ID'] },
        { id: mobileOnly.id, label: mobileOnly.name, partyType: 'PERSON', matchedBy: ['MOBILE'] },
      ],
      matchCandidatesTruncated: false,
    });
  });
  it('retains leading zeroes and normalizes Persian and Arabic digits', () => {
    expect(normalizeNationalCode(remote.nationalCode)).toBe('0012345678');
    expect(normalizeNationalCode('٠٠١٢٣٤٥٦٧٨')).toBe('0012345678');
  });
  it('finds the existing customer by national identity and updates only source fields', () => {
    expect(resolvePartyIdentity(remote, [person])).toEqual({ kind: 'MATCH', target: person });
    expect(crmPartyFields(remote, 'PERSON', person)).toMatchObject({
      name: { firstName: 'علی', lastName: 'احمدی' },
      phones: { primaryPhoneNumber: '9121234567', additionalPhones: [{ number: '9120000000', countryCode: 'IR', callingCode: '+98' }] },
    });
  });
  it('creates only when the identity is absent and refuses duplicate or conflicting identities', () => {
    expect(resolvePartyIdentity(remote, [])).toEqual({ kind: 'CREATE', partyType: 'PERSON', nationalCode: '0012345678' });
    expect(resolvePartyIdentity(remote, [person, { ...person, id: 'other' }])).toEqual({ kind: 'CONFLICT', reason: 'NATIONAL_CODE_CONFLICT' });
    expect(resolvePartyIdentity(remote, [{ ...person, nationalCode: '1234567890' }], person.id)).toEqual({ kind: 'CONFLICT', reason: 'NATIONAL_CODE_CONFLICT' });
    expect(resolvePartyIdentity({ ...remote, nationalCode: null }, [])).toEqual({ kind: 'MISSING_IDENTITY', reason: 'PARTY_TYPE_UNKNOWN' });
    expect(resolvePartyIdentity({ ...remote, nationalCode: null, partyType: 'PERSON' as const, fullName: '' }, [])).toEqual({ kind: 'MISSING_IDENTITY', reason: 'IDENTITY_MISSING' });
  });
  it('names the reason of every identity conflict', () => {
    const company: CrmPartyIdentity = { id: 'company-1', partyType: 'COMPANY', name: 'شرکت نمونه', nationalCode: '10101234567', mobile: null, phones: null };
    const legal = { fullName: 'شرکت نمونه', legalNationalId: '10101234567', mobile: null };
    expect(resolvePartyIdentity(legal, [company, { ...company, id: 'company-2' }])).toEqual({ kind: 'CONFLICT', reason: 'LEGAL_ID_CONFLICT' });
    expect(resolvePartyIdentity(legal, [{ ...person, nationalCode: '10101234567' }])).toEqual({ kind: 'CONFLICT', reason: 'PARTY_TYPE_MISMATCH' });
    expect(resolvePartyIdentity({ fullName: 'نام', nationalCode: '0012345678', legalNationalId: '10101234567' }, [])).toEqual({ kind: 'CONFLICT', reason: 'PARTY_TYPE_MISMATCH' });
    expect(resolvePartyIdentity({ fullName: 'نام دیگر', partyType: 'PERSON' as const, mobile: '09120000000' },
      [person, { ...person, id: 'person-2', name: 'سوم' }])).toEqual({ kind: 'CONFLICT', reason: 'AMBIGUOUS_MOBILE' });
    expect(resolvePartyIdentity({ fullName: 'x', partyType: 'PERSON' as const, economicCode: '990099001234' },
      [{ ...person, economicCode: '990099001234' }, { ...person, id: 'p2', economicCode: '990099001234' }])).toEqual({ kind: 'CONFLICT', reason: 'ECONOMIC_CODE_CONFLICT' });
  });
  it('reports CRM field differences without applying them and detects reverse links', async () => {
    const crmPeople = { people: { edges: [{ node: { id: person.id, name: { firstName: 'علی', lastName: 'قدیمی' }, nationalCode: '0012345678', phones: { primaryPhoneNumber: '9120000000' } } }], pageInfo: { hasNextPage: false } },
      companies: { edges: [], pageInfo: { hasNextPage: false } } };
    // The reverse link arrives on the second page, after an unrelated first page.
    const execute = async (query: string) => !query.includes('AccountingPartyReverseLinks') ? crmPeople
      : query.includes('after:')
        ? { accountingPartyLinks: { edges: [{ node: { externalPartyId: 'OTHER', internalPartyId: person.id, partyType: 'PERSON' } }], pageInfo: { hasNextPage: false } } }
        : { accountingPartyLinks: { edges: [{ node: { externalPartyId: 'THIRD', internalPartyId: person.id, partyType: 'COMPANY' } }], pageInfo: { hasNextPage: true, endCursor: 'next' } } };
    const preview = planPartyImport({ remoteParties: [{ ...MOCK_PARTY_UAT_100[0], ...remote, externalPartyId: 'R1', legalNationalId: null, partyType: 'PERSON' }], links: [], crmParties: [] });
    const [row] = await enrichPartyRows(preview.rows, execute, 'conn');
    expect(row).toMatchObject({ decision: 'AMBIGUOUS_CRM_MATCH', conflictCode: 'REVERSE_LINK_CONFLICT', suggestedInternalPartyId: null });
    const unpaged = async (query: string) => query.includes('AccountingPartyReverseLinks') ? { accountingPartyLinks: { edges: [] } } : crmPeople;
    await expect(enrichPartyRows(preview.rows, unpaged, 'conn')).rejects.toThrow('could not be read');
    const [free] = await enrichPartyRows(preview.rows, execute, 'conn', []);
    expect(free).toMatchObject({ decision: 'LINK_SUGGESTED', suggestedInternalPartyId: person.id, suggestedInternalPartyType: 'PERSON', resolvedPartyType: 'PERSON' });
    expect(free.profileChanges).toEqual(expect.arrayContaining([
      { field: 'name', before: 'علی قدیمی', after: 'آزمون مشتری 000001' },
      { field: 'phones', before: '9120000000', after: '9121234567' },
    ]));
  });
  it('distinguishes deleted strong identities, deleted links and truly new customers', () => {
    const deleted = { ...person, deletedAt: '2026-11-26T12:00:00Z' };
    expect(resolvePartyIdentity(remote, [deleted])).toEqual({ kind: 'DELETED_CUSTOMER' });
    expect(resolvePartyIdentity({ ...remote, nationalCode: null }, [deleted], deleted.id)).toEqual({ kind: 'DELETED_CUSTOMER' });
    expect(resolvePartyIdentity(remote, [])).toEqual({ kind: 'CREATE', partyType: 'PERSON', nationalCode: '0012345678' });
    expect(resolvePartyIdentity({ ...remote, nationalCode: null, mobile: null, fullName: deleted.name }, [{ ...deleted, nationalCode: null }])).toEqual({ kind: 'CONFLICT', reason: 'AMBIGUOUS_NAME' });
    expect(resolvePartyIdentity({ ...remote, nationalCode: null, economicCode: '990099001234' }, [{ ...deleted, economicCode: '990099001234' }])).toEqual({ kind: 'DELETED_CUSTOMER' });
  });
  it('requests deleted records explicitly and excludes them from automatic transfer', async () => {
    const queries: string[] = [];
    const execute = async (query: string) => {
      queries.push(query);
      return { people: { edges: [{ node: { id: person.id, name: { firstName: 'علی', lastName: 'قدیمی' }, nationalCode: person.nationalCode, deletedAt: '2026-11-26T12:00:00Z' } }], pageInfo: { hasNextPage: false } },
        companies: { edges: [], pageInfo: { hasNextPage: false } } };
    };
    const identities = await loadCrmPartyIdentities([remote], [], execute);
    expect(queries.every((query) => query.includes('deletedAt: {is: NOT_NULL}') && query.includes('deletedAt: {is: NULL}'))).toBe(true);
    expect(identities).toMatchObject([{ id: person.id, deletedAt: '2026-11-26T12:00:00Z' }]);
    const preview = planPartyImport({ remoteParties: [{ ...MOCK_PARTY_UAT_100[0], ...remote, legalNationalId: null }], links: [], crmParties: [] });
    const rows = await enrichPartyRows(preview.rows, execute, 'test-connection');
    expect(rows).toMatchObject([{ decision: 'AMBIGUOUS_CRM_MATCH', autoEligible: false, warnings: expect.arrayContaining(['CRM_CUSTOMER_DELETED']) }]);
  });
  it('paginates both identity roots independently in the snapshot filter', async () => {
    const queries: string[] = [];
    const execute = async (query: string): Promise<Record<string, unknown>> => {
      queries.push(query);
      if (queries.length === 1) return {
        people: { edges: [{ node: { id: 'p1', name: { firstName: 'علی', lastName: 'قدیمی' } } }], pageInfo: { hasNextPage: true, endCursor: 'p-next' } },
        companies: { edges: [{ node: { id: 'c1', name: 'شرکت' } }], pageInfo: { hasNextPage: true, endCursor: 'c-next' } },
      };
      if (queries.length === 2) return {
        people: { edges: [{ node: { id: 'p2', name: { firstName: 'علی', lastName: 'قدیمی' }, deletedAt: '2026-11-26T12:00:00Z' } }], pageInfo: { hasNextPage: false } },
        companies: { edges: [{ node: { id: 'c2', name: 'شرکت' } }], pageInfo: { hasNextPage: true, endCursor: 'c-last' } },
      };
      return { companies: { edges: [{ node: { id: 'c3', name: 'شرکت' } }], pageInfo: { hasNextPage: false } } };
    };
    const identities = await loadCrmPartyIdentities([remote], [], execute, 'snapshot-filter');
    expect(queries.length).toBe(3);
    expect(queries[1].includes('after: "p-next"') && queries[1].includes('after: "c-next"')).toBe(true);
    expect(queries[2].includes('people(')).toBe(false);
    expect(queries[2].includes('after: "c-last"')).toBe(true);
    expect(identities.map(({ id }) => id).sort()).toEqual(['c1', 'c2', 'c3', 'p1', 'p2']);
    expect(identities.find(({ id }) => id === 'p2')?.deletedAt).toBe('2026-11-26T12:00:00Z');
  });
  it.each([
    ['missing page metadata', { edges: [] }],
    ['an invalid record', { edges: [{ node: null }], pageInfo: { hasNextPage: false } }],
    ['a cursor that does not progress', { edges: [], pageInfo: { hasNextPage: true, endCursor: 'next' } }],
  ])('refuses an identity page with %s in the snapshot filter instead of silently accepting it', async (_case, malformed) => {
    const empty = { edges: [], pageInfo: { hasNextPage: false } };
    await expect(loadCrmPartyIdentities([remote], [], async () => ({ people: malformed, companies: empty }), 'snapshot-filter'))
      .rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });
  it('supports sparse explicit identities, connection-scoped retries, and economic identity', () => {
    const sparse = { fullName: 'مشتری آزمایشی', partyType: 'PERSON' as const, externalPartyId: 'A-001' };
    expect(resolvePartyIdentity(sparse, [])).toEqual({ kind: 'CREATE', partyType: 'PERSON', nationalCode: null });
    expect(resolvePartyIdentity(sparse, [person], person.id, 'PERSON').kind).toBe('MATCH');
    const economic = { ...person, economicCode: '990099001234' };
    expect(resolvePartyIdentity({ ...sparse, economicCode: economic.economicCode }, [economic])).toEqual({ kind: 'MATCH', target: economic });
    expect(stableCustomerRecordId('a', 'A-001')).toBe(stableCustomerRecordId('a', 'A-001'));
    expect(stableCustomerRecordId('a', 'A-001')).not.toBe(stableCustomerRecordId('b', 'A-001'));
  });
  it('preserves missing names, contact data and address components', () => {
    const existing = { ...person, profile: { name: { firstName: 'علی', lastName: 'قدیمی' }, accountingAddress: { addressStreet1: 'خانه', addressCity: 'تهران' } } };
    expect(crmPartyFields({ fullName: '', firstName: 'رضا', city: 'شیراز' }, 'PERSON', existing)).toEqual({
      name: { firstName: 'رضا', lastName: 'قدیمی' }, accountingAddress: { addressStreet1: 'خانه', addressCity: 'شیراز' },
    });
    expect(crmPartyFields({ fullName: '' }, 'PERSON', existing)).toEqual({});
    expect(crmPartyFields({ fullName: 'شرکت نمونه', address: 'نشانی شرکت' }, 'COMPANY', null)).toEqual({ name: 'شرکت نمونه', address: { addressStreet1: 'نشانی شرکت' } });
  });
  it('keeps connection ledger data without overwriting absent values and has an isolated sparse 100-row fixture', () => {
    const previous = mergeSourcePartyProfile({ accountingCode: '0001', subsidiaryLedgerCode: '002' }, null);
    expect(JSON.parse(mergeSourcePartyProfile({ accountingCode: null, detailLedgerCode: '03' }, previous)!)).toEqual({ accountingCode: '0001', subsidiaryLedgerCode: '002', detailLedgerCode: '03' });
    expect(MOCK_PARTY_UAT_100).toHaveLength(100);
    expect(MOCK_PARTY_UAT_100.filter((row) => row.partyType === 'PERSON')).toHaveLength(60);
    expect(MOCK_PARTY_UAT_100.some((row) => !row.nationalCode && !row.legalNationalId && !row.economicCode && !row.mobile)).toBe(true);
    const first = { ...MOCK_PARTY_UAT_100[0], nationalCode: null, legalNationalId: null, economicCode: null };
    const preview = planPartyImport({ remoteParties: [first, { ...first, externalPartyId: 'shared-mobile-other' }], links: [], crmParties: [] });
    expect(preview.rows.every((row) => row.decision === 'AMBIGUOUS_CRM_MATCH')).toBe(true);
  });
  it('does not auto-attach a legacy record by name alone', () => {
    expect(resolvePartyIdentity(remote, [{ ...person, name: remote.fullName, nationalCode: null, mobile: null }])).toEqual({ kind: 'CONFLICT', reason: 'AMBIGUOUS_NAME' });
    expect(resolvePartyIdentity(remote, [{ ...person, name: remote.fullName, nationalCode: null, mobile: remote.mobile }]).kind).toBe('MATCH');
  });
});
