import { type AxiosAdapter } from 'axios';
import { WorkflowActionType } from 'twenty-shared/workflow';

import { SecureHttpClientService } from 'src/engine/core-modules/secure-http-client/secure-http-client.service';
import { HttpTool } from 'src/engine/core-modules/tool/tools/http-tool/http-tool';
import { type TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { HttpRequestWorkflowAction } from 'src/modules/workflow/workflow-executor/workflow-actions/http-request/http-request.workflow-action';
import { type WorkflowRunStepLogWorkspaceService } from 'src/modules/workflow/workflow-runner/workflow-run/workflow-run-step-log.workspace-service';

const allowed = 'https://crm.example/resource';
const denied = 'https://api.twenty.com./resource';
const blocked = 'Destination blocked by outbound policy';

const buildClient = (enabled: boolean, adapter: AxiosAdapter) => {
  const service = new SecureHttpClientService({
    get: (key: string) =>
      key === 'OUTBOUND_HTTP_SAFE_MODE_ENABLED' ? enabled : [],
  } as unknown as TwentyConfigService);
  const getClient = service.getHttpClient.bind(service);

  // Keep the real request interceptors. No request can reach the network.
  service.getHttpClient = (config, context) =>
    getClient({ ...config, adapter }, context);

  return service;
};

for (const enabled of [true, false]) {
  for (const consumer of ['tool', 'workflow']) {
    describe(`${consumer} outbound policy (safe mode ${enabled})`, () => {
      const run = async (url: string, adapter: AxiosAdapter) => {
        const tool = new HttpTool(buildClient(enabled, adapter));
        const input = { method: 'GET', url, headers: {} };
        const workspaceId = 'test-workspace';

        if (consumer === 'tool') {
          return tool.execute(input, { workspaceId });
        }

        const action = new HttpRequestWorkflowAction(tool, {
          setStepLog: async () => undefined,
        } as unknown as WorkflowRunStepLogWorkspaceService);

        return action.execute({
          currentStepId: 'http',
          steps: [
            {
              id: 'http',
              type: WorkflowActionType.HTTP_REQUEST,
              settings: { input },
            },
          ],
          context: {},
          runInfo: { workspaceId, workflowRunId: 'run' },
        } as unknown as Parameters<typeof action.execute>[0]);
      };

      it('blocks before dispatch', async () => {
        let calls = 0;
        const output = await run(denied, async () => {
          calls++;
          throw new Error('Unexpected dispatch');
        });

        expect(output.error).toBe(blocked);
        expect(calls).toBe(0);
      });

      it('dispatches the allowed request exactly once', async () => {
        let calls = 0;
        const output = await run(allowed, async (config) => {
          calls++;

          return {
            config,
            status: 200,
            statusText: 'OK',
            headers: {},
            data: { ok: true },
          };
        });

        expect(output.result).toEqual({ ok: true });
        expect(calls).toBe(1);
      });

      it('rejects a redirect before the next dispatch', async () => {
        let followed = false;
        const output = await run(allowed, async (config) => {
          if (!config.beforeRedirect) {
            throw new Error('Missing redirect guard');
          }

          Reflect.apply(config.beforeRedirect, undefined, [
            { host: 'api.twenty.com.:443' },
            { headers: {}, statusCode: 302 },
            { url: allowed, method: 'GET', headers: {} },
          ]);
          followed = true;
          throw new Error('Unexpected redirect');
        });

        expect(output.error).toBe(blocked);
        expect(followed).toBe(false);
      });
    });
  }
}
