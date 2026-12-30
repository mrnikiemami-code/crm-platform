// One process per scenario. Keep all synthetic traffic on an ephemeral loopback port.
import { strict as assert } from 'node:assert';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
const require = createRequire(
  pathToFileURL(
    join(process.env.F00_MODULE_ROOT || process.cwd(), 'package.json'),
  ),
);
const { build } = require('esbuild');
const server = 'twenty-server/src/';
const core = server + 'engine/core-modules/';
const oauth = core + 'application/application-oauth/';
const communication = 'twenty-apps/internal/communication/src/';

// Only framework boundaries are replaced. An unknown import fails the scenario.
const adapters = {
  '@nestjs/common':
    'export const Injectable=()=>()=>{}; export class ForbiddenException extends Error{}; export class BadRequestException extends Error{}',
  '@nestjs/typeorm': 'export const InjectRepository=()=>()=>{}',
  'nest-commander':
    'export const Command=()=>()=>{}; export class CommandRunner{}',
  '@sniptt/guards': 'export const isString=x=>typeof x==="string"',
  'twenty-shared/types': 'export const FileFolder={Dpa:"dpa"}',
  'twenty-shared/constants': 'export const QUERY_MAX_RECORDS=100',
  'twenty-shared/utils': `
    export { isBlockedOutboundHost } from './twenty-shared/src/utils/isBlockedOutboundHost';
    export { getMarketplaceDisplayHttpUrl } from './twenty-shared/src/utils/getMarketplaceDisplayLinks';
    export const isDefined=x=>x!=null;
    export const isPlainObject=x=>x!==null && typeof x==='object' && !Array.isArray(x);
    export const isValidUuid=x=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(x);`,
  'twenty-shared/workflow':
    "export {parseDataFromContentType} from './twenty-shared/src/workflow/utils/parseDataFromContentType'",
  axios: 'export const isAxiosError=e=>e.isAxiosError===true',
  'src/engine/core-modules/tool/tools/http-tool/http-tool.schema':
    'export const HttpRequestInputZodSchema={}',
  'src/engine/core-modules/dpa/entities/dpa-agreement.entity':
    'export class DpaAgreementEntity {}',
  'src/engine/core-modules/message-queue/decorators/process.decorator':
    'export const Process=()=>()=>{}',
  'src/engine/core-modules/message-queue/decorators/processor.decorator':
    'export const Processor=()=>()=>{}',
  'src/engine/core-modules/message-queue/message-queue.constants':
    'export const MessageQueue={cronQueue:"test"}',
};
async function source(...files) {
  const base = resolve('packages');
  const { outputFiles } = await build({
    stdin: {
      contents: files
        .map((file) => "export * from './" + file + ".ts'")
        .join(';'),
      resolveDir: base,
    },
    platform: 'node',
    format: 'esm',
    bundle: true,
    write: false,
    logLevel: 'silent',
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
    plugins: [
      {
        name: 'f00',
        setup(b) {
          b.onResolve({ filter: /.*/ }, ({ path }) => {
            if (Object.hasOwn(adapters, path))
              return { path, namespace: 'adapter' };
            if (path.startsWith('src/'))
              return {
                path: join(
                  base,
                  files[0].startsWith(communication) ? communication : server,
                  path.slice(4) + '.ts',
                ),
              };
          });
          b.onLoad({ filter: /.*/, namespace: 'adapter' }, ({ path }) => ({
            contents: adapters[path],
            resolveDir: base,
          }));
        },
      },
    ],
  });
  return import(
    'data:text/javascript;base64,' +
      Buffer.from(outputFiles[0].contents).toString('base64')
  );
}
async function receiver(test) {
  const hits = [];
  const mock = createServer(async (req, res) => {
    let data = '';
    for await (const chunk of req) data += chunk;
    const url = new URL(req.url, 'http://127.0.0.1');
    const body = data ? JSON.parse(data) : {};
    const path = url.pathname;
    const ok =
      path === '/botgood/sendMessage' ||
      path === '/good/sms/send.json' ||
      body.password === 'good' ||
      req.headers.authorization === 'fixture';
    hits.push({
      path,
      method: req.method,
      to: body.to ?? body.chat_id ?? url.searchParams.get('receptor'),
      text: body.text ?? url.searchParams.get('message'),
      body,
    });
    if (path === '/redirect') {
      res.writeHead(302, { location: '/unexpected' });
      res.end();
      return;
    }
    const response = path.endsWith('/sms/send.json')
      ? {
          return: { status: ok ? 200 : 401 },
          entries: ok ? [{ messageid: 123 }] : [],
        }
      : path === '/raz'
        ? {
            RetStatus: ok ? 1 : 0,
            Value: ok ? '891234567890' : 0,
            ReqStatus: 0,
          }
        : ok
          ? { ok: true, result: { message_id: 123 } }
          : { ok: false, error_code: 401 };
    res.writeHead(ok ? 200 : path === '/raz' ? 400 : 401, {
      'content-type': 'application/json',
    });
    res.end(JSON.stringify(response));
  });
  mock.listen(0, '127.0.0.1');
  await once(mock, 'listening');
  const origin = 'http://127.0.0.1:' + mock.address().port;
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    assert.equal(new URL(url).origin, origin);
    return original(url, {
      ...opts,
      signal: opts?.signal ?? AbortSignal.timeout(3000),
      redirect: opts?.redirect === 'error' ? 'error' : 'manual',
    });
  };
  try {
    await test(origin, hits);
  } finally {
    globalThis.fetch = original;
    mock.close();
    mock.closeAllConnections();
  }
}
async function send(provider) {
  const module = await source(
    communication + 'providers/' + provider + '/' + provider + '.provider',
  );
  const Driver = Object.values(module).find(
    (v) => typeof v === 'function' && v.prototype?.send,
  );
  await receiver(async (base, hits) => {
    for (const ok of [true, false]) {
      const key = ok ? 'good' : 'bad';
      const driver = new Driver({
        apiBase: base,
        sendUrl: base + '/raz',
        getConfig: () => ({
          endpoint: base,
          apiKey: key,
          botToken: key,
          username: 'fixture',
          sender: 'fixture',
        }),
      });
      const result = await driver.send({
        channel: provider === 'bale' ? 'BALE' : 'SMS',
        body: 'آزمایش',
        recipient: 'synthetic-only',
      });
      assert.equal(result.status, ok ? 'SENT' : 'FAILED');
      assert.equal(Boolean(result.providerMessageId), ok);
      assert.equal(hits.at(-1).to, 'synthetic-only');
      assert.equal(hits.at(-1).text, 'آزمایش');
    }
    assert.equal(hits.length, 2);
  });
}
async function workflow(telegram) {
  const { HttpTool } = await source(core + 'tool/tools/http-tool/http-tool');
  await receiver(async (base, hits) => {
    const tool = new HttpTool({
      getHttpClient: (_, context) => async (config) => {
        assert.equal(context.source, 'workflow-http');
        const response = await fetch(config.url, {
          method: config.method,
          headers: config.headers,
          body: config.data,
        });
        const result = {
          status: response.status,
          data: await response.json(),
          headers: {},
        };
        if (!response.ok) throw { isAxiosError: true, response: result };
        return result;
      },
    });
    const path = telegram ? '/botTEST/sendMessage' : '/webhook';
    const body = telegram
      ? { chat_id: 123, text: 'آزمایش' }
      : { event: 'synthetic' };
    for (const ok of [true, false]) {
      const result = await tool.execute(
        {
          url: base + path,
          method: 'POST',
          body,
          headers: {
            'content-type': 'application/json',
            authorization: ok ? 'fixture' : 'bad',
          },
        },
        { workspaceId: 'test' },
      );
      assert.equal(result.success, ok);
      assert.equal(result.status, ok ? 200 : 401);
      assert.equal(hits.at(-1).path, path);
      assert.deepEqual(hits.at(-1).body, body);
    }
    assert.equal(hits.length, 2);
  });
}
const cases = {
  async ownership() {
    const { resolveRecordOwnershipTargetIds: ids } = await source(
      server +
        'engine/twenty-orm/repository/utils/resolve-record-ownership-target-ids.util',
    );
    const id = 'aeac331a-4fc3-4a72-9461-f0e1adca747d';
    assert.deepEqual(ids({ id: { in: [id, id.toUpperCase()] } }), [id]);
    assert.equal(ids({ id: { eq: id }, name: 'other' }), undefined);
  },
  async consent() {
    const { resolveConsentScopes, resolveOAuthScopes, assertOAuthApiScope } =
      await source(
        'twenty-front/src/modules/auth/utils/resolveConsentScopes',
        oauth + 'utils/resolve-oauth-scopes.util',
        oauth + 'utils/assert-oauth-api-scope.util',
      );
    const registered = ['profile', 'api'];
    for (const scope of registered) {
      const visible = resolveConsentScopes(
        new URLSearchParams({ scope }),
        registered,
      );
      assert.deepEqual(visible, [scope]);
      const grant = resolveOAuthScopes(registered, visible.join(' '));
      assert.deepEqual(grant, visible);
      if (scope === 'api')
        assert.doesNotThrow(() => assertOAuthApiScope(grant));
      else {
        assert.throws(() => assertOAuthApiScope(grant), /insufficient_scope/);
        assert.equal(resolveOAuthScopes(grant, 'api'), null);
      }
    }
    assert.equal(
      resolveConsentScopes(
        new URLSearchParams('scope=profile&scope=api'),
        registered,
      ),
      null,
    );
  },
  async sdk() {
    const { createClient } = await source(
      'twenty-client-sdk/src/generate/genql/runtime/createClient',
    );
    const root = { fields: { id: { type: { name: 'String' } } } };
    const client = createClient({
      queryRoot: root,
      mutationRoot: root,
      fetcher: async ({ query }) => ({
        data: { id: query.startsWith('mutation') ? 'write' : 'read' },
      }),
    });
    assert.deepEqual(await client.query({ id: true }), { id: 'read' });
    assert.deepEqual(await client.mutation({ id: true }), { id: 'write' });
    const denied = createClient({
      mutationRoot: root,
      fetcher: async () => ({ errors: [{ message: 'denied' }] }),
    });
    await assert.rejects(denied.mutation({ id: true }), /denied/);
  },
  bale: () => send('bale'),
  kavenegar: () => send('kavenegar'),
  razpayamak: () => send('razpayamak'),
  telegram: () => workflow(true),
  webhook: () => workflow(false),
  async calendar() {
    const dir =
      server +
      'modules/calendar/calendar-event-import-manager/drivers/caldav/utils/';
    const { extractICalData, isValidCalDavHref } = await source(
      dir + 'extract-ical-data.util',
      dir + 'is-valid-caldav-href.util',
    );
    const item = 'BEGIN:VCALENDAR\r\nEND:VCALENDAR';
    assert.equal(extractICalData({ _cdata: item }), item);
    assert.equal(extractICalData({ error: 'denied' }), null);
    assert.equal(isValidCalDavHref('/test/item.ics'), true);
    assert.equal(isValidCalDavHref('/test/item.exe'), false);
  },
  async partner() {
    const { fetchPartnerJson } = await source(
      'twenty-website/src/platform/http/fetch-partner-json',
    );
    await receiver(async (base, hits) => {
      const options = {
        method: 'POST',
        headers: { authorization: 'fixture' },
        body: '{}',
      };
      const result = await fetchPartnerJson(base + '/event', options, 3000);
      assert.equal(result.data?.ok, true);
      assert.equal(
        (await fetchPartnerJson(base + '/redirect', options, 3000)).ok,
        false,
      );
      assert.deepEqual(
        hits.map((h) => h.path),
        ['/event', '/redirect'],
      );
    });
  },
  async enterprise() {
    const dir = core + 'enterprise/cron/';
    const {
      EnterpriseKeyValidationCronJob,
      EnterpriseKeyValidationCronCommand,
      CRM_ENTERPRISE_ENABLED,
    } = await source(
      dir + 'jobs/organization-key-validation.cron.job',
      dir + 'command/organization-key-validation.cron.command',
      core + 'twenty-config/constants/crm-enterprise-distribution.constant',
    );
    assert.equal(CRM_ENTERPRISE_ENABLED, false);
    let calls = 0;
    globalThis.fetch = () => {
      calls++;
      throw Error('unexpected outbound call');
    };
    await new EnterpriseKeyValidationCronCommand().run();
    await new EnterpriseKeyValidationCronJob().handle();
    assert.equal(calls, 0);
  },
  async history() {
    const { DpaService } = await source(core + 'dpa/services/dpa.service');
    const service = new DpaService({
      find: async ({ where }) => {
        assert.ok(where.workspaceId);
        return where.workspaceId === 'A' ? [{ id: 'previous' }] : [];
      },
    });
    assert.deepEqual(await service.listAgreements('A'), [{ id: 'previous' }]);
    assert.deepEqual(await service.listAgreements('B'), []);
    await assert.rejects(service.generateSignedDpa({}), /read-only/);
  },
};
const name = process.argv[2];
assert(Object.hasOwn(cases, name));
await cases[name]();
console.log('OK', name);
