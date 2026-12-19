import { Equal, FindOperator, IsNull, Or } from 'typeorm';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { AccountingItemApplyService, parseAccountingItemPlan, parseAccountingItemSelections } from 'src/modules/quotation/services/accounting-item-apply.service';
import { priceTierMappingRevision } from 'src/modules/quotation/utils/price-tier-mapping.util';

const authContext = {
  type: 'user',
  workspace: { id: 'ws-1' },
  workspaceMember: { name: { firstName: 'Pilot', lastName: 'User' } },
  workspaceMemberId: 'wm-1',
} as WorkspaceAuthContext;
const selection = { externalItemId: '100', expectedRemoteVersion: 'v1', unitRecordId: 'unit-1', kind: 'PRODUCT' as const };
const selections = [selection];
const row = { externalItemId: '100', remoteVersion: 'v1', action: 'CREATE_CATALOG_ITEM',
  internalItemId: null, expectedLinkId: null, expectedLinkVersion: null, code: '100', name: 'کالا',
  secondaryName: null, priceMicros: '100.000000', unitRecordId: 'unit-1', kind: 'PRODUCT',
  vendorUnitId: '004', vendorUnitName: 'عدد', observation: { version: '1', serial: 'abc' } };
const plan = { connectionId: 'c-1', applyPrices: true, rows: [row], refused: [] };
const mappingId = '11111111-1111-4111-8111-111111111111';
const priceListId = '22222222-2222-4222-8222-222222222222';
const versionId = '33333333-3333-4333-8333-333333333333';
const financialSettings = {
  baseCurrency: 'IRR',
  priceTierMappingRevision: 'fixture-1',
  priceTierMappings: {
    adapterVersion: '1', datasetBindingId: 'dataset', updatedAt: '2026-12-16T00:00:00.000Z',
    entries: [{ id: mappingId, sourceKind: 'SellPrice', sourcePosition: null,
      destinationKind: 'PRICE_LIST', priceListId, label: null }],
  },
};
const setup = (linkFails = false, withDraftPricing = false, settingsOverride: unknown = financialSettings) => {
  const insert = jest.fn(async (data: { id: string }) => ({ identifiers: [{ id: data.id }] }));
  const priceInsert = jest.fn(async (data: { id: string }) => {
    return { identifiers: [{ id: data.id }] };
  });
  const priceUpdate = jest.fn(async () => ({ affected: 1 }));
  const baseUpdate = jest.fn(async (_criteria: unknown, _fields: unknown) => ({affected:1}));
  const priceFind = jest.fn(async () => []);
  const priceFindOne = jest.fn(async () => null);
  const versionUpdate = jest.fn(async () => ({ affected: 1 }));
  const linkInsert = jest.fn(async (data: { id: string }) => {
    if (linkFails) throw new Error('fixture link failure');
    return { identifiers: [{ id: data.id }] };
  });
  const linkFind = jest.fn(async (_options: unknown): Promise<unknown[]> => []);
  const linkFindOne = jest.fn(async (_options: unknown): Promise<unknown | null> => null);
  const itemFindOne = jest.fn(async (_options: unknown): Promise<{id:string;sku:string;isActive:boolean;unitRecordId:string;deletedAt:string|null;basePriceExact?:string|null;basePriceCurrencyCode?:string|null}> => ({ id: 'item-1', sku: '100', isActive: true, unitRecordId: 'unit-1', deletedAt: null, basePriceExact:'', basePriceCurrencyCode:'IRR' }));
  const linkUpdate = jest.fn(async (_criteria: unknown, _fields: unknown) => ({ affected: 1 }));
  const repositories: Record<string, unknown> = {
    accountingConnection: { findOne: jest.fn(async () => ({
      id: 'c-1', isActive: true, adapterId: 'mock',
      ...(withDraftPricing ? {
        adapterVersion: '1', datasetBindingId: 'dataset', financialSettings: settingsOverride,
      } : {}),
    })) },
    catalogItem: { find: jest.fn(async () => []), findOne: itemFindOne, insert, update:baseUpdate },
    accountingItemLink: { find: linkFind, findOne: linkFindOne, insert: linkInsert, update: linkUpdate },
    quotationUnit: { findOne: jest.fn(async () => ({ id: 'unit-1', name: 'عدد', isActive: true })) },
    priceList: { find: jest.fn(async () => [{ id: priceListId, code: 'TEST-IRR', currencyCode: 'IRR', isActive: true }]) },
    priceListVersion: {
      find: jest.fn(async () => [{ id: versionId, priceListId, state: 'DRAFT', updatedAt: '2026-12-16T00:00:00.000Z' }]),
      update: versionUpdate,
    },
    quotationCurrency: { find: jest.fn(async () => [{ id: 'currency-irr' }]) },
    price: { find: priceFind, findOne: priceFindOne, insert: priceInsert, update: priceUpdate },
  };
  const scope = { workspaceId: 'ws-1', executeRawQuery: jest.fn(async () => []), getRepository: jest.fn((name: string) => repositories[name]) };
  const transaction = jest.fn(async (work: (scope: unknown) => Promise<unknown>) => work(scope));
  const orm = { executeInWorkspaceContext: jest.fn(async (work: () => Promise<unknown>) => work()), runInWorkspaceTransaction: transaction };
  const applyAccountingDraftPatchesInScope = jest.fn(async ({ patches }: {
    patches: { versionId: string; priceListId: string; itemId: string; unitPriceExact: string }[];
  }) => {
    for (const patch of patches) {
      await priceInsert({
        id: 'price-1',
        priceListId: patch.priceListId,
        priceListVersionId: patch.versionId,
        unitPriceExact: patch.unitPriceExact,
        validFrom: null,
        validTo: null,
      } as never);
      await versionUpdate();
    }
    return {
      createdPrices: patches.length,
      updatedPrices: 0,
      receipts: patches.map((patch) => ({
        versionId: patch.versionId,
        expectedUpdatedAt: '2026-12-16T00:00:01.000Z',
      })),
    };
  });
  const service = new AccountingItemApplyService(
    orm as never,
    {
      resolveSettingsAuthority: jest.fn(async () => 'SETTINGS_ROLE'),
      resolveRoleId: jest.fn(async () => 'role-1'),
    } as never,
    { applyAccountingDraftPatchesInScope } as never,
  );
  return {
    service,
    transaction,
    insert,
    priceInsert,
    priceUpdate,
    baseUpdate,
    priceFind,
    linkInsert,
    linkFind,
    linkFindOne,
    itemFindOne,
    linkUpdate,
    versionUpdate,
    scope,
    applyAccountingDraftPatchesInScope,
  };
};
const input = { connectionId: 'c-1', selections, applyPrices: false, allowUpdate: false, plan: { ...plan, applyPrices: false }, authContext };

describe('Goal 040 atomic item apply source boundary', () => {
  it('rejects duplicate selections, stale versions and unconfirmed kind', () => {
    expect(parseAccountingItemSelections([selection, selection])).toBeNull();
    expect(parseAccountingItemPlan(plan, 'c-1', [{ ...selection, expectedRemoteVersion: 'stale' }], true, false)).toBeNull();
    expect(parseAccountingItemPlan(plan, 'c-1', [{ ...selection, kind: 'SERVICE' }], true, false)).toBeNull();
  });

  it('refuses legacy price imports before any transaction or write', async () => {
    const { service, transaction, insert, priceInsert, linkInsert } = setup();
    expect(await service.apply({ ...input, applyPrices: true, plan })).toMatchObject({ success: false, code: 'PRICE_VERSION_TARGET_REQUIRED' });
    expect(transaction).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(priceInsert).not.toHaveBeenCalled();
    expect(linkInsert).not.toHaveBeenCalled();
  });

  it('executes item and link in one transaction without writing prices and preserves observation', async () => {
    const { service, transaction, insert, priceInsert, linkInsert } = setup();
    expect(await service.apply(input)).toMatchObject({ success: true, outcome: { createdItems: 1, createdPrices: 0, createdLinks: 1 } });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ unitRecordId: 'unit-1', kind: 'PRODUCT' }));
    expect(priceInsert).not.toHaveBeenCalled();
    expect(linkInsert).toHaveBeenCalledWith(expect.objectContaining({ observationJson: expect.stringContaining('"serial":"abc"') }));
  });

  it('rejects an observed incompatible primary unit before writing any item, price or link', async () => {
    const { service, insert, priceInsert, linkInsert } = setup();
    expect(await service.apply({ ...input, plan: { ...input.plan, rows: [{ ...row, vendorUnitName: 'کیلوگرم' }] } })).toMatchObject({ success: false, code: 'UNIT_MAPPING_REQUIRED' });
    expect(insert).not.toHaveBeenCalled();
    expect(priceInsert).not.toHaveBeenCalled();
    expect(linkInsert).not.toHaveBeenCalled();
  });

  it('reports failure on link insert error (real PG rollback remains a separate gate)', async () => {
    const { service, transaction, linkInsert, priceInsert } = setup(true);
    expect(await service.apply(input)).toMatchObject({ success: false, code: 'PERSISTENCE_FAILED' });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(linkInsert).toHaveBeenCalledTimes(1);
    expect(priceInsert).not.toHaveBeenCalled();
  });

  const existingSelection = { externalItemId: '100', expectedRemoteVersion: 'v1', internalItemId: 'item-1', unitRecordId: 'unit-1' };
  const linkRow = { ...row, action: 'CREATE_LINK', internalItemId: 'item-1', kind: null };
  const linkInput = { ...input, selections: [existingSelection], plan: { ...input.plan, rows: [linkRow] } };
  const retired = { id: 'retired-id', connectionId: 'c-1', externalItemId: '100', itemId: 'item-1', deletedAt: '2026-11-28T00:00:00.000Z' };

  it('relinks a confirmed active item without touching its retired mapping or reusing its primary key', async () => {
    const { service, linkFind, linkFindOne, linkInsert, linkUpdate, insert, priceInsert } = setup();
    linkFindOne.mockResolvedValue(retired);
    expect(await service.apply(linkInput)).toMatchObject({ success: true, outcome: { createdItems: 0, createdLinks: 1, createdPrices: 0 } });
    expect(linkFind).toHaveBeenNthCalledWith(1, { where: { connectionId: 'c-1', externalItemId: '100' }, withDeleted: false, take: 2 });
    expect(linkFind).toHaveBeenNthCalledWith(2, { where: { connectionId: 'c-1', itemId: 'item-1' }, withDeleted: false, take: 2 });
    const firstId = (linkFindOne.mock.calls[0][0] as { where: { id: string } }).where.id;
    expect(linkInsert).toHaveBeenCalledWith(expect.objectContaining({ id: expect.stringMatching(/^[a-f0-9-]{36}$/), itemId: 'item-1', externalItemId: '100' }));
    expect(linkInsert.mock.calls[0][0].id).not.toBe(firstId);
    expect(linkUpdate).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(priceInsert).not.toHaveBeenCalled();
  });

  it('refuses a live source or live reverse mapping before changing price or link', async () => {
    for (const conflictAt of [0, 1]) {
      const { service, linkFind, linkInsert, priceInsert } = setup();
      const live = { ...retired, deletedAt: null };
      if (conflictAt === 0) linkFind.mockResolvedValueOnce([live]);
      else linkFind.mockResolvedValueOnce([]).mockResolvedValueOnce([live]);
      expect(await service.apply(linkInput)).toMatchObject({ success: false, code: 'ACCOUNTING_LINK_CONFLICT' });
      expect(linkInsert).not.toHaveBeenCalled();
      expect(priceInsert).not.toHaveBeenCalled();
    }
  });

  it('does not revive a deleted catalog target', async () => {
    const { service, itemFindOne, linkInsert, priceInsert } = setup();
    itemFindOne.mockResolvedValue({ id: 'item-1', sku: '100', isActive: true, unitRecordId: 'unit-1', deletedAt: '2026-11-28T00:00:00.000Z' });
    expect(await service.apply(linkInput)).toMatchObject({ success: false, code: 'CATALOG_IDENTITY_CONFLICT' });
    expect(linkInsert).not.toHaveBeenCalled();
    expect(priceInsert).not.toHaveBeenCalled();
  });

  it('refuses a first-generation primary key occupied by a different identity', async () => {
    const { service, linkFindOne, linkInsert } = setup();
    linkFindOne.mockResolvedValue({ ...retired, externalItemId: 'different' });
    expect(await service.apply(linkInput)).toMatchObject({ success: false, code: 'ACCOUNTING_LINK_CONFLICT' });
    expect(linkInsert).not.toHaveBeenCalled();
  });

  it('updates only the expected active generation, irrespective of retired history', async () => {
    const { service, linkFind, linkFindOne, linkInsert, linkUpdate } = setup();
    const live = { ...retired, id: 'live-link', deletedAt: null, remoteVersion: 'old', syncStatus: 'LINKED' };
    linkFind.mockResolvedValueOnce([live]).mockResolvedValueOnce([live]);
    const updateRow = { ...linkRow, action: 'UPDATE_LINK_VERSION', expectedLinkId: 'live-link', expectedLinkVersion: 'old' };
    expect(await service.apply({ ...linkInput, allowUpdate: true, plan: { ...input.plan, rows: [updateRow] } }))
      .toMatchObject({ success: true, outcome: { updatedLinks: 1, createdLinks: 0 } });
    expect(linkUpdate).toHaveBeenCalledWith({ id: 'live-link', remoteVersion: 'old' }, expect.objectContaining({ remoteVersion: 'v1' }));
    expect(linkInsert).not.toHaveBeenCalled();
    expect(linkFindOne).not.toHaveBeenCalled();
  });
});

describe('Goal 040 versioned draft price transfer', () => {
  const draftRequest = {
    expectedMappingRevision: priceTierMappingRevision(financialSettings),
    expectedAdapterVersion: '1',
    expectedDatasetBindingId: 'dataset',
    targets: [{ mappingId, priceListId, versionId, expectedUpdatedAt: '2026-12-16T00:00:00.000Z' }],
  };
  const pricedPlan = {
    connectionId: 'c-1',
    applyPrices: true,
    refused: [],
    rows: [{ ...row, tiers: [{ sourceKind: 'SellPrice', sourcePosition: null, unitPriceExact: '100.000000', currencyCode: 'IRR' }] }],
  };

  it('requires prepared tiers on price-bearing plans', () => {
    expect(parseAccountingItemPlan(plan, 'c-1', selections, true, false)).toBeNull();
    expect(parseAccountingItemPlan(pricedPlan, 'c-1', selections, true, false)).not.toBeNull();
  });

  it('writes mapped draft prices inside the same transaction when destinations are explicit', async () => {
    const { service, transaction, insert, priceInsert, linkInsert, scope, applyAccountingDraftPatchesInScope } = setup(false, true);
    expect(await service.apply({
      connectionId: 'c-1',
      selections,
      applyPrices: true,
      allowUpdate: false,
      plan: pricedPlan,
      draftPriceTransferRequest: draftRequest,
      authContext,
    })).toMatchObject({
      success: true,
      outcome: {
        createdItems: 1,
        createdLinks: 1,
        createdPrices: 1,
        draftVersionReceipts: [{ versionId, expectedUpdatedAt: '2026-12-16T00:00:01.000Z' }],
      },
    });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(scope.executeRawQuery).toHaveBeenCalledWith(
      expect.stringContaining('pg_advisory_xact_lock'),
      ['quotation-price-list-catalog:ws-1'],
    );
    expect(insert).toHaveBeenCalled();
    expect(linkInsert).toHaveBeenCalled();
    expect(applyAccountingDraftPatchesInScope).toHaveBeenCalledWith(expect.objectContaining({
      permission: { unionOf: ['role-1'] },
      patches: [expect.objectContaining({
        priceListId,
        versionId,
        unitPriceExact: '100.000000',
      })],
    }));
    expect(priceInsert).toHaveBeenCalledWith(expect.objectContaining({
      priceListId,
      priceListVersionId: versionId,
      unitPriceExact: '100.000000',
      validFrom: null,
      validTo: null,
    }));
  });

  it('refuses a published destination with zero price writes', async () => {
    const published = setup(false, true);
    const originalGet = published.scope.getRepository as jest.Mock;
    published.scope.getRepository = jest.fn((name: string) => {
      const repo = originalGet(name);
      if (name === 'priceListVersion') {
        return {
          find: jest.fn(async () => [{ id: versionId, priceListId, state: 'PUBLISHED', updatedAt: '2026-12-16T00:00:00.000Z' }]),
          update: published.versionUpdate,
        };
      }
      return repo;
    });
    expect(await published.service.apply({
      connectionId: 'c-1',
      selections,
      applyPrices: true,
      allowUpdate: false,
      plan: pricedPlan,
      draftPriceTransferRequest: draftRequest,
      authContext,
    })).toMatchObject({ success: false, code: 'PRICE_VERSION_LOCKED' });
    expect(published.applyAccountingDraftPatchesInScope).not.toHaveBeenCalled();
    expect(published.priceInsert).not.toHaveBeenCalled();
  });
});

describe('base-only accounting price receive', () => {
  const baseSettings = {...financialSettings,priceTierMappings:{...financialSettings.priceTierMappings,
    entries:[{...financialSettings.priceTierMappings.entries[0],destinationKind:'BASE',priceListId:null}]}};
  const request = {expectedMappingRevision:priceTierMappingRevision(baseSettings),expectedAdapterVersion:'1',
    expectedDatasetBindingId:'dataset',targets:[],baseMappingId:mappingId,skipMissing:true};
  const pricedPlan = {...plan,rows:[{...row,tiers:[{sourceKind:'SellPrice',sourcePosition:null,unitPriceExact:'0.000000',currencyCode:'IRR'}]}]};
  const pricedInput = {...input,applyPrices:true,plan:pricedPlan,draftPriceTransferRequest:request};
  it('previews zero without writing, then records base price without any price-list version', async () => {
    const {service,baseUpdate,priceInsert,insert,applyAccountingDraftPatchesInScope} = setup(false,true,baseSettings);
    const reviewed = await service.previewPriceTransfer(pricedInput);
    expect(reviewed).toMatchObject({success:true,preview:{wrotePrices:false,wroteCatalog:false,baseChanges:[{from:null,to:'0.000000'}]}});
    expect(insert).not.toHaveBeenCalled();
    expect(baseUpdate).not.toHaveBeenCalled();
    if (!reviewed.success) throw new Error('base preview failed');
    const outcome = await service.apply({...pricedInput,draftPriceTransferRequest:{...request,baseExpectations:reviewed.preview.baseExpectations}});
    expect(outcome).toMatchObject({success:true,outcome:{updatedBasePrices:1,createdPrices:0,draftVersionReceipts:[]}});
    expect(baseUpdate).toHaveBeenCalledWith(expect.objectContaining({id:expect.any(String),basePriceExact:Or(IsNull(),Equal('')),basePriceCurrencyCode:'IRR'}),expect.objectContaining({basePriceExact:'0.000000',basePriceCurrencyCode:'IRR'}));
    expect(priceInsert).not.toHaveBeenCalled();
    expect(applyAccountingDraftPatchesInScope).not.toHaveBeenCalled();
  });
  it.each([null, ''])('matches the absent base price predicate for storage value %p', async (storedAmount) => {
    const {service,itemFindOne,baseUpdate,priceInsert,applyAccountingDraftPatchesInScope} = setup(false,true,baseSettings);
    const itemId='55555555-5555-4555-8555-555555555555';
    // Both storage states hydrate to the same TEXT value in Workspace ORM.
    const existing={id:itemId,sku:'100',isActive:true,unitRecordId:'unit-1',deletedAt:null,basePriceExact:'',basePriceCurrencyCode:'IRR'};
    itemFindOne.mockResolvedValue(existing);
    const existingInput={...pricedInput,selections:[{...selection,internalItemId:itemId}],plan:{...pricedPlan,rows:[{...pricedPlan.rows[0],action:'CREATE_LINK',internalItemId:itemId,kind:null}]}};
    const reviewed=await service.previewPriceTransfer(existingInput);
    expect(reviewed).toMatchObject({success:true,preview:{baseExpectations:[{itemId,amount:null,currencyCode:'IRR'}]}});
    if(!reviewed.success)throw Error('Existing unpriced item preview failed');
    baseUpdate.mockImplementationOnce(async (criteria,fields)=>{
      // Assert the actual conditional predicate passed to the repository;
      // an unconditional id-only update or a single empty-string equality fails.
      expect(criteria).toEqual({id:itemId,isActive:true,basePriceExact:Or(IsNull(),Equal('')),basePriceCurrencyCode:'IRR'});
      expect(fields).toMatchObject({basePriceExact:'0.000000',basePriceCurrencyCode:'IRR'});
      const predicate=(criteria as {basePriceExact:ReturnType<typeof Or>}).basePriceExact;
      const matches=Array.isArray(predicate.value)&&predicate.value.some((operator:unknown)=>operator instanceof FindOperator&&(operator.type==='isNull'?storedAmount===null:operator.type==='equal'&&storedAmount===operator.value));
      return {affected:matches?1:0};
    });
    expect(await service.apply({...existingInput,draftPriceTransferRequest:{...request,baseExpectations:reviewed.preview.baseExpectations}})).toMatchObject({success:true,outcome:{updatedBasePrices:1,createdPrices:0}});
    expect(baseUpdate).toHaveBeenCalledTimes(1);
    expect(priceInsert).not.toHaveBeenCalled();
    expect(applyAccountingDraftPatchesInScope).not.toHaveBeenCalled();
  });

  it('keeps populated prices and currency under exact comparison, including numeric zero', async () => {
    const {service,itemFindOne,baseUpdate} = setup(false,true,baseSettings);
    const itemId='55555555-5555-4555-8555-555555555555';
    itemFindOne.mockResolvedValue({id:itemId,sku:'100',isActive:true,unitRecordId:'unit-1',deletedAt:null,basePriceExact:'0.000000',basePriceCurrencyCode:'IRR'});
    const existingInput={...pricedInput,selections:[{...selection,internalItemId:itemId}],plan:{...pricedPlan,rows:[{...pricedPlan.rows[0],action:'CREATE_LINK',internalItemId:itemId,kind:null,tiers:[{sourceKind:'SellPrice',sourcePosition:null,unitPriceExact:'12345.000000',currencyCode:'IRR'}]}]}};
    const reviewed=await service.previewPriceTransfer(existingInput);
    if(!reviewed.success)throw Error('Existing zero price preview failed');
    expect(reviewed.preview.baseExpectations).toEqual([{itemId,amount:'0.000000',currencyCode:'IRR'}]);
    expect(await service.apply({...existingInput,draftPriceTransferRequest:{...request,baseExpectations:reviewed.preview.baseExpectations}})).toMatchObject({success:true,outcome:{updatedBasePrices:1}});
    expect(baseUpdate).toHaveBeenCalledWith({id:itemId,isActive:true,basePriceExact:'0.000000',basePriceCurrencyCode:'IRR'},expect.objectContaining({basePriceExact:'12345.000000'}));
  });

  it('does not call an unchanged price stale merely because the native update affects no row', async () => {
    const {service,baseUpdate} = setup(false,true,baseSettings);
    const reviewed = await service.previewPriceTransfer(pricedInput);
    if (!reviewed.success) throw new Error('base preview failed');
    baseUpdate.mockResolvedValueOnce({affected:0});
    expect(await service.apply({...pricedInput,draftPriceTransferRequest:{...request,baseExpectations:reviewed.preview.baseExpectations}})).toMatchObject({success:false,code:'PRICE_BASE_WRITE_FAILED'});
  });
  it('still rejects a genuine concurrent price change on an existing item', async () => {
    const {service,itemFindOne,baseUpdate} = setup(false,true,baseSettings);
    const itemId='55555555-5555-4555-8555-555555555555';
    const existing={id:itemId,sku:'100',isActive:true,unitRecordId:'unit-1',deletedAt:null,basePriceExact:'100.000000',basePriceCurrencyCode:'IRR'};
    itemFindOne.mockResolvedValue(existing);
    const existingInput={...pricedInput,selections:[{...selection,internalItemId:itemId}],plan:{...pricedPlan,rows:[{...pricedPlan.rows[0],action:'CREATE_LINK',internalItemId:itemId,kind:null}]}};
    const reviewed=await service.previewPriceTransfer(existingInput);
    expect(reviewed).toMatchObject({success:true,preview:{baseExpectations:[{itemId,amount:'100.000000',currencyCode:'IRR'}]}});
    if(!reviewed.success)throw Error('Existing item preview failed');
    itemFindOne.mockResolvedValue({...existing,basePriceExact:'200.000000'});
    expect(await service.apply({...existingInput,draftPriceTransferRequest:{...request,baseExpectations:reviewed.preview.baseExpectations}})).toMatchObject({success:false,code:'PRICE_BASE_STALE'});
    expect(baseUpdate).not.toHaveBeenCalled();
  });
  it('allows catalog receive when the explicitly selected base price is absent without writing a zero', async () => {
    const {service,baseUpdate,priceInsert} = setup(false,true,baseSettings);
    const missingPlan = {...pricedPlan,rows:[{...row,tiers:[]}]};
    const reviewed = await service.previewPriceTransfer({...pricedInput,plan:missingPlan});
    expect(reviewed).toMatchObject({success:true,preview:{baseChanges:[],baseExpectations:[],missingAmounts:[{sourceKind:'SellPrice'}]}});
    expect(await service.apply({...pricedInput,plan:missingPlan,draftPriceTransferRequest:{...request,baseExpectations:[]}})).toMatchObject({success:true,outcome:{updatedBasePrices:0,createdItems:1}});
    expect(baseUpdate).not.toHaveBeenCalled();
    expect(priceInsert).not.toHaveBeenCalled();
  });
  it('refuses base-price changes without a reviewed value or with a changed value', async () => {
    const {service,baseUpdate} = setup(false,true,baseSettings);
    expect(await service.apply(pricedInput)).toMatchObject({success:false,code:'PRICE_BASE_PREVIEW_REQUIRED'});
    const reviewed = await service.previewPriceTransfer(pricedInput);
    if (!reviewed.success) throw new Error('base preview failed');
    const expectation = reviewed.preview.baseExpectations?.[0];
    if (!expectation) throw new Error('missing base expectation');
    expect(await service.apply({...pricedInput,draftPriceTransferRequest:{...request,baseExpectations:[{...expectation,amount:'1.000000'}]}})).toMatchObject({success:false,code:'PRICE_BASE_STALE'});
    expect(baseUpdate).not.toHaveBeenCalled();
  });
});

it('receives the main selling price through explicit base-only mode without any saved price mapping or price list', async () => {
  const emptySettings={...financialSettings,priceTierMappings:{...financialSettings.priceTierMappings,entries:[]}};
  const {service,baseUpdate,priceInsert,applyAccountingDraftPatchesInScope}=setup(false,true,emptySettings);
  const direct={expectedMappingRevision:priceTierMappingRevision(emptySettings),expectedAdapterVersion:'1',
    expectedDatasetBindingId:'dataset',targets:[],directBasePrice:true as const,skipMissing:true};
  const directInput={...input,applyPrices:true,plan:{...plan,rows:[{...row,tiers:[{sourceKind:'SellPrice',sourcePosition:null,unitPriceExact:'12345.000000',currencyCode:'IRR'}]}]},draftPriceTransferRequest:direct};
  const reviewed=await service.previewPriceTransfer(directInput);
  expect(reviewed).toMatchObject({success:true,preview:{baseChanges:[{from:null,to:'12345.000000'}],wrotePrices:false,wroteCatalog:false}});
  expect(baseUpdate).not.toHaveBeenCalled();
  if(!reviewed.success)throw Error('Direct base preview failed');
  expect(await service.apply({...directInput,draftPriceTransferRequest:{...direct,baseExpectations:reviewed.preview.baseExpectations}})).toMatchObject({success:true,outcome:{updatedBasePrices:1,createdPrices:0,draftVersionReceipts:[]}});
  expect(baseUpdate).toHaveBeenCalledWith(expect.objectContaining({id:expect.any(String)}),expect.objectContaining({basePriceExact:'12345.000000',basePriceCurrencyCode:'IRR'}));
  expect(priceInsert).not.toHaveBeenCalled();
  expect(applyAccountingDraftPatchesInScope).not.toHaveBeenCalled();
});
