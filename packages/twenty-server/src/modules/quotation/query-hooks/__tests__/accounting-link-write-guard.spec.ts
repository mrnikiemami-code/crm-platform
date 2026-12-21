import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import {
  AccountingItemLinkCreateManyPreQueryHook,
  AccountingItemLinkCreateOnePreQueryHook,
  AccountingItemLinkDeleteManyPreQueryHook,
  AccountingItemLinkDeleteOnePreQueryHook,
  AccountingItemLinkDestroyManyPreQueryHook,
  AccountingItemLinkDestroyOnePreQueryHook,
  AccountingItemLinkMergeManyPreQueryHook,
  AccountingItemLinkRestoreManyPreQueryHook,
  AccountingItemLinkRestoreOnePreQueryHook,
  AccountingItemLinkUpdateManyPreQueryHook,
  AccountingItemLinkUpdateOnePreQueryHook,
  AccountingPartyLinkCreateManyPreQueryHook,
  AccountingPartyLinkCreateOnePreQueryHook,
  AccountingPartyLinkDeleteManyPreQueryHook,
  AccountingPartyLinkDeleteOnePreQueryHook,
  AccountingPartyLinkDestroyManyPreQueryHook,
  AccountingPartyLinkDestroyOnePreQueryHook,
  AccountingPartyLinkMergeManyPreQueryHook,
  AccountingPartyLinkRestoreManyPreQueryHook,
  AccountingPartyLinkRestoreOnePreQueryHook,
  AccountingPartyLinkUpdateManyPreQueryHook,
  AccountingPartyLinkUpdateOnePreQueryHook,
} from 'src/modules/quotation/query-hooks/accounting-link-write.pre-query.hook';
import { withAccountingPartyWriteScope } from 'src/modules/quotation/services/accounting-party-write-guard.service';

type LinkHook = {
  execute: (
    authContext: WorkspaceAuthContext,
    objectName: string,
    payload: never,
  ) => Promise<unknown>;
};

const application = (universalIdentifier: string) =>
  ({
    type: 'application',
    workspace: { id: 'ws-1' },
    application: { universalIdentifier },
  }) as unknown as WorkspaceAuthContext;
const quotationApp = application('e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb');
const admin = {
  type: 'user',
  workspace: { id: 'ws-1' },
  userWorkspaceId: 'uw-1',
} as unknown as WorkspaceAuthContext;
const apiKey = {
  type: 'apiKey',
  workspace: { id: 'ws-1' },
} as unknown as WorkspaceAuthContext;

const WRITE_HOOKS: [string, LinkHook][] = [
  ['accountingItemLink', new AccountingItemLinkCreateOnePreQueryHook()],
  ['accountingItemLink', new AccountingItemLinkCreateManyPreQueryHook()],
  ['accountingItemLink', new AccountingItemLinkUpdateOnePreQueryHook()],
  ['accountingItemLink', new AccountingItemLinkUpdateManyPreQueryHook()],
  ['accountingPartyLink', new AccountingPartyLinkCreateOnePreQueryHook()],
  ['accountingPartyLink', new AccountingPartyLinkCreateManyPreQueryHook()],
  ['accountingPartyLink', new AccountingPartyLinkUpdateOnePreQueryHook()],
  ['accountingPartyLink', new AccountingPartyLinkUpdateManyPreQueryHook()],
];

const REMOVAL_HOOKS: [string, LinkHook][] = [
  ['accountingItemLink', new AccountingItemLinkDeleteOnePreQueryHook()],
  ['accountingItemLink', new AccountingItemLinkDeleteManyPreQueryHook()],
  ['accountingItemLink', new AccountingItemLinkDestroyOnePreQueryHook()],
  ['accountingItemLink', new AccountingItemLinkDestroyManyPreQueryHook()],
  ['accountingItemLink', new AccountingItemLinkRestoreOnePreQueryHook()],
  ['accountingItemLink', new AccountingItemLinkRestoreManyPreQueryHook()],
  ['accountingItemLink', new AccountingItemLinkMergeManyPreQueryHook()],
  ['accountingPartyLink', new AccountingPartyLinkDeleteOnePreQueryHook()],
  ['accountingPartyLink', new AccountingPartyLinkDeleteManyPreQueryHook()],
  ['accountingPartyLink', new AccountingPartyLinkDestroyOnePreQueryHook()],
  ['accountingPartyLink', new AccountingPartyLinkDestroyManyPreQueryHook()],
  ['accountingPartyLink', new AccountingPartyLinkRestoreOnePreQueryHook()],
  ['accountingPartyLink', new AccountingPartyLinkRestoreManyPreQueryHook()],
  ['accountingPartyLink', new AccountingPartyLinkMergeManyPreQueryHook()],
];

describe('accounting link write guard', () => {
  it('lets only the Quotation application create and settle links', async () => {
    const payload = { data: { remoteVersion: 'forged' } } as never;

    for (const [objectName, hook] of WRITE_HOOKS) {
      await expect(
        hook.execute(quotationApp, objectName, payload),
      ).resolves.toBe(payload);

      for (const caller of [admin, apiKey, application('another-app')]) {
        await expect(hook.execute(caller, objectName, payload)).rejects.toThrow(
          'ACCOUNTING_LINK_WRITE_FORBIDDEN',
        );
      }
    }
  });

  it('never removes, restores or merges a link, even for the Quotation application', async () => {
    for (const [objectName, hook] of REMOVAL_HOOKS) {
      for (const caller of [quotationApp, admin, apiKey]) {
        await expect(
          hook.execute(caller, objectName, {} as never),
        ).rejects.toThrow('ACCOUNTING_LINK_REMOVAL_FORBIDDEN');
      }
    }
  });

  it('lets the native party apply write only the exact link it scoped', async () => {
    const create = new AccountingPartyLinkCreateOnePreQueryHook();
    const update = new AccountingPartyLinkUpdateOnePreQueryHook();
    const scoped = (
      action: 'createOne' | 'updateOne',
      work: () => Promise<unknown>,
    ) =>
      withAccountingPartyWriteScope(
        {
          authContext: admin as Extract<WorkspaceAuthContext, { type: 'user' }>,
          object: 'accountingPartyLink',
          action,
          recordId: 'link-1',
        },
        work,
      );
    const createPayload = { data: { id: 'link-1' } } as never;

    await expect(
      scoped('createOne', () =>
        create.execute(admin, 'accountingPartyLink', createPayload),
      ),
    ).resolves.toBe(createPayload);
    await expect(
      scoped('updateOne', () =>
        update.execute(admin, 'accountingPartyLink', {
          id: 'link-1',
          data: {},
        } as never),
      ),
    ).resolves.toBeDefined();

    const refusals: Record<string, () => Promise<unknown>> = {
      anotherRecord: () =>
        scoped('createOne', () =>
          create.execute(admin, 'accountingPartyLink', {
            data: { id: 'link-2' },
          } as never),
        ),
      upsert: () =>
        scoped('createOne', () =>
          create.execute(admin, 'accountingPartyLink', {
            data: { id: 'link-1' },
            upsert: true,
          } as never),
        ),
      anotherOperation: () =>
        scoped('createOne', () =>
          update.execute(admin, 'accountingPartyLink', {
            id: 'link-1',
            data: {},
          } as never),
        ),
      anotherAuthContext: () =>
        scoped('updateOne', () =>
          update.execute(
            { ...admin } as WorkspaceAuthContext,
            'accountingPartyLink',
            { id: 'link-1', data: {} } as never,
          ),
        ),
      itemLink: () =>
        scoped('updateOne', () =>
          new AccountingItemLinkUpdateOnePreQueryHook().execute(
            admin,
            'accountingItemLink',
            { id: 'link-1', data: {} } as never,
          ),
        ),
    };

    for (const attempt of Object.values(refusals)) {
      await expect(attempt()).rejects.toThrow(
        'ACCOUNTING_LINK_WRITE_FORBIDDEN',
      );
    }
  });
});
