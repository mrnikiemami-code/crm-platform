import { QuotationLineRestoreOnePreQueryHook, QuotationLineRestoreManyPreQueryHook, QuotationLineDestroyManyPreQueryHook, QuotationLineMergeManyPreQueryHook } from 'src/modules/quotation/query-hooks/quotation-line-lifecycle-write.pre-query.hook';

describe('T06 native quotation line lifecycle boundary', () => {
  it.each([new QuotationLineRestoreOnePreQueryHook(), new QuotationLineRestoreManyPreQueryHook(), new QuotationLineDestroyManyPreQueryHook(), new QuotationLineMergeManyPreQueryHook()])('refuses direct lifecycle mutation', async (hook) => {
    await expect(hook.execute()).rejects.toThrow('QUOTATION_DRAFT_SAVE_REQUIRED');
  });
});
