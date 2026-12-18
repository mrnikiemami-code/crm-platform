import { describe, it, expect, vi } from 'vitest';
import { MockAccountingAdapter } from 'src/domain/accounting/adapters/mock/mock-adapter';
import { executePartyPush, previewPartyPush, type PartyPushCommand } from 'src/services/accounting-party-outbound.service';

const command: PartyPushCommand = {
  operationId: '11111111-1111-5111-8111-111111111111', mode: 'CREATE',
  expectedRemoteVersion: null, sourceProfile: null,
  profile: { partyType: 'PERSON', externalPartyId: null, fullName: 'مشتری آزمون', mobile: '09120000001', nationalCode: '0012345678', address: null },
};

describe('customer outbound identity and receipt', () => {
  it('creates only after explicit preview and confirms the unique readback', async () => {
    const adapter = new MockAccountingAdapter({ parties: [] });
    expect(await previewPartyPush(adapter, command)).toMatchObject({ ok: true });
    const created = await executePartyPush(adapter, command, true);
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    expect(created.value.externalPartyId).toMatch(/^\d+$/);
    expect(created.value.remoteVersion).toEqual(expect.any(String));
    expect(await executePartyPush(adapter, command, true)).toMatchObject({ ok: false, refusal: { code: 'ASAN_CUSTOMER_ALREADY_EXISTS' } });
  });
  it('never calls a disabled or live adapter write', async () => {
    const adapter = new MockAccountingAdapter({ parties: [] });
    const create = vi.spyOn(adapter, 'createParty');
    expect(await executePartyPush(adapter, command, false)).toMatchObject({ ok: false });
    Object.defineProperty(adapter, 'isLive', { value: true });
    expect(await executePartyPush(adapter, command, true)).toMatchObject({ ok: false });
    expect(create).not.toHaveBeenCalled();
  });
  it('refuses stale versions and permits the exact linked mock update', async () => {
    const adapter = new MockAccountingAdapter({ parties: [] });
    const created = await executePartyPush(adapter, command, true);
    if (!created.ok) throw new Error('fixture create failed');
    const update: PartyPushCommand = { ...command, mode: 'UPDATE', expectedRemoteVersion: created.value.remoteVersion,
      profile: { ...command.profile, fullName: 'نام جدید', externalPartyId: created.value.externalPartyId } };
    expect(await previewPartyPush(adapter, { ...update, expectedRemoteVersion: 'stale' })).toMatchObject({ ok: false, refusal: { code: 'CONFLICT_REMOTE_CHANGED' } });
    expect(await executePartyPush(adapter, update, true)).toMatchObject({ ok: true, value: { externalPartyId: created.value.externalPartyId } });
  });
  it('offers the existing vendor customer for linking instead of creating a duplicate', async () => {
    const adapter = new MockAccountingAdapter({ parties: [] });
    const created = await executePartyPush(adapter, command, true);
    if (!created.ok) throw new Error('fixture create failed');
    const second = { ...command, operationId: '22222222-2222-5222-8222-222222222222' };
    const preview = await previewPartyPush(adapter, second);
    expect(preview).toMatchObject({ ok: true, value: { blockedCode: 'ASAN_CUSTOMER_ALREADY_EXISTS',
      candidates: [{ externalPartyId: created.value.externalPartyId, matchedBy: ['NATIONAL_CODE', 'MOBILE'] }] } });
    const create = vi.spyOn(adapter, 'createParty');
    expect(await executePartyPush(adapter, second, true)).toMatchObject({ ok: false, refusal: { code: 'ASAN_CUSTOMER_ALREADY_EXISTS' } });
    expect(create).not.toHaveBeenCalled();
  });
  it('reports flags-off before any vendor call', async () => {
    const adapter = new MockAccountingAdapter({ parties: [] });
    const list = vi.spyOn(adapter, 'listParties');
    expect(await executePartyPush(adapter, command, false)).toMatchObject({ ok: false, refusal: { code: 'OUTBOUND_DISABLED' } });
    expect(list).not.toHaveBeenCalled();
  });
  it('previews a full-replacement update field by field and keeps vendor-only values', async () => {
    const adapter = new MockAccountingAdapter({ parties: [{ externalPartyId: '501', code: '501', fullName: 'نام قبلی', mobile: '09120000001',
      nationalCode: '0012345678', remoteVersion: 'v1', postalCode: '1111111111', accountGroup: '7', email: 'vendor@example.test' }] });
    const update: PartyPushCommand = { ...command, mode: 'UPDATE', expectedRemoteVersion: 'v1',
      profile: { ...command.profile, externalPartyId: '501', fullName: 'نام تازه', postalCode: null, email: 'crm@example.test', registrationNumber: '999' } };
    const preview = await previewPartyPush(adapter, update);
    expect(preview).toMatchObject({ ok: true, value: { blockedCode: null,
      changes: [{ field: 'fullName', before: 'نام قبلی', after: 'نام تازه' }],
      preserved: expect.arrayContaining([{ field: 'postalCode', before: '1111111111', after: '1111111111' }, { field: 'accountGroup', before: '7', after: '7' }]) } });
    const done = await executePartyPush(adapter, update, true);
    expect(done).toMatchObject({ ok: true, value: { externalPartyId: '501' } });
    const [stored] = (await adapter.listParties()).ok ? ((await adapter.listParties()) as { value: Record<string, unknown>[] }).value : [];
    // Writable values are replaced or carried over; email and registration number are
    // outside the documented customer contract and never reach the vendor.
    expect(stored).toMatchObject({ fullName: 'نام تازه', postalCode: '1111111111', accountGroup: '7', email: 'vendor@example.test' });
    expect(stored.registrationNumber).toBeUndefined();
  });
  it('names the conflict that blocks an update', async () => {
    const adapter = new MockAccountingAdapter({ parties: [
      { externalPartyId: '501', code: '501', fullName: 'الف', mobile: '09120000001', nationalCode: '0012345678', remoteVersion: 'v1' },
      { externalPartyId: '502', code: '502', fullName: 'ب', mobile: null, nationalCode: '0012345678', remoteVersion: 'v1' },
    ] });
    const update: PartyPushCommand = { ...command, mode: 'UPDATE', expectedRemoteVersion: 'v1', profile: { ...command.profile, externalPartyId: '501' } };
    expect(await previewPartyPush(adapter, update)).toMatchObject({ ok: false, refusal: { code: 'NATIONAL_CODE_CONFLICT' } });
    expect(await previewPartyPush(adapter, { ...update, profile: { ...update.profile, externalPartyId: '999' } })).toMatchObject({ ok: false, refusal: { code: 'TARGET_NOT_LINKED' } });
  });
  it('assigns a positive integer identity when the caller supplies none', async () => {
    const adapter = new MockAccountingAdapter({ parties: [] });
    const created = await adapter.createParty({ ...command.profile, externalPartyId: null });
    expect(created).toMatchObject({ ok: true, value: { externalPartyId: '101', code: '101', remoteVersion: 'mock-party-101-v1' } });
  });
});
