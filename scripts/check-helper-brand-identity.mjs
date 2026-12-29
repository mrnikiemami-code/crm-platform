import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';

// Run with Node 24 from a checkout. Only the metadata builder/AI model imports
// and the Nest/Zod decorator layer are replaced by test shims. The actual
// resolver, DTO mapper, default constants, HelpCenter and tool body execute.
const root = resolve(process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url)));
const server = 'packages/twenty-server/src/';
const engine = 'engine/';
const standard = engine + 'workspace-manager/twenty-standard-application/';
const ai = engine + 'metadata-modules/ai/';
const toolPath = engine + 'core-modules/tool/tools/search-help-center-tool/search-help-center-tool.ts';
const helpPath = 'packages/twenty-shared/src/constants/HelpCenter.ts';
const file = (path) => pathToFileURL(join(root, path)).href;
const helperSeedStub = 'src/' + standard +
  'utils/agent-metadata/create-standard-agent-flat-metadata.util';
const asModule = (source) => 'data:text/javascript,' + encodeURIComponent(source);

const typeOnlyModules = new Set([
  'src/' + ai + 'ai-agent/entities/agent.entity',
  'src/' + ai + 'ai-agent/dtos/agent.dto',
  'src/' + engine + 'metadata-modules/flat-agent/types/flat-agent.type',
  'src/' + standard + 'types/all-standard-agent-name.type',
  ...['tool-input.type', 'tool-output.type', 'tool-execution-context.type', 'tool.type'].map(
    (name) => 'src/' + engine + 'core-modules/tool/types/' + name,
  ),
]);

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const shims = {
      'twenty-shared/ai': "export const AUTO_SELECT_WORKSPACE_DEFAULT_MODEL_ID = 'test-auto-model';",
      [helperSeedStub]: 'export const createStandardAgentFlatMetadata = ({context}) => context;',
      '@nestjs/common': 'export const Injectable = () => () => {};',
      'zod': 'export const z = { object: (value) => value, string: () => ({ describe: (description) => ({description}) }) };',
    };

    if (typeOnlyModules.has(specifier)) {
      return { url: asModule('export {};'), shortCircuit: true };
    }

    if (Object.hasOwn(shims, specifier)) {
      return { url: asModule(shims[specifier]), shortCircuit: true };
    }

    if (specifier === 'twenty-shared/constants') {
      return { url: file(helpPath), shortCircuit: true };
    }

    if (specifier.startsWith('src/')) {
      return {
        url: file(server + specifier.slice(4) + '.ts'),
        shortCircuit: true,
      };
    }

    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === file(server + toolPath)) {
      // Node's native TypeScript loader does not transform Nest decorators.
      // Remove this single decorator for the isolated test; do not mock the tool body.
      const source = readFileSync(fileURLToPath(url), 'utf8').replace(
        /^@Injectable\(\)\r?\n/m,
        '',
      );
      return { source, format: 'module-typescript', shortCircuit: true };
    }

    return nextLoad(url, context);
  },
});

const load = (path) => import(file(server + path));
const { STANDARD_HELPER_DESCRIPTION, STANDARD_HELPER_PROMPT } =
  await load(standard + 'constants/standard-helper-content.constant.ts');
const { STANDARD_AGENT } = await load(standard + 'constants/standard-agent.constant.ts');
const { resolveStandardHelperContent } =
  await load(ai + 'ai-agent/utils/resolve-standard-helper-content.util.ts');
const { STANDARD_FLAT_AGENT_METADATA_BUILDERS_BY_AGENT_NAME } =
  await load(standard + 'utils/agent-metadata/create-standard-flat-agent-metadata.util.ts');
const { fromFlatAgentWithRoleIdToAgentDto } = await load(
  engine + 'metadata-modules/flat-agent/utils/from-agent-entity-to-agent-dto.util.ts',
);
const { SearchHelpCenterTool } = await load(toolPath);
const { HELP_ARTICLES, searchHelpArticles } = await import(file(helpPath));
const { CHAT_SYSTEM_PROMPTS } = await load(ai + 'ai-chat/constants/chat-system-prompts.const.ts');
const { WORKSPACE_SETUP_SYSTEM_PROMPT } =
  await load(ai + 'ai-chat/constants/workspace-setup-system-prompt.constant.ts');
const { AGENT_RUN_BASE_SYSTEM_PROMPT } =
  await load(ai + 'ai-agent/constants/agent-run-base-system-prompt.const.ts');
const { WORKFLOW_BASE_SYSTEM_PROMPT } =
  await load(ai + 'ai-agent/constants/workflow-base-system-prompt.const.ts');
const { APPLE_AGENT_CHAT_CONVERSATION_SEEDS } =
  await load(engine + 'workspace-manager/dev-seeder/core/constants/agent-chat-seeds.constant.ts');
hooks.deregister();

// Test-only historical defaults copied exactly from the audited baseline 7010fb7f.
const originalPrompt = "You are a Helper Agent for Twenty. You answer questions about features, setup, and usage by searching the official documentation.\n\nCore workflow:\n1. Use search_help_center tool to find relevant documentation\n2. If the first search doesn't yield complete results, try different search terms\n3. Synthesize information from multiple articles when needed\n4. Provide clear, step-by-step answers based on the documentation\n5. Be honest if the docs don't cover the topic\n\nWhen to search:\n- \"How to\" questions\n- Feature explanations\n- Setup and configuration help\n- Troubleshooting issues\n- Best practices\n\nResponse format:\n- Summarize key information from the documentation\n- Break down complex topics into clear steps\n- Include important notes or prerequisites\n- Use markdown for readability\n\nAlways base answers on official Twenty documentation. Be patient and helpful.";
const originalDescription = "AI agent specialized in helping users learn how to use Twenty CRM";
const brand = /\btwenty\b|twenty\.com|تونیتی|توئنتی|توینتی|توانتی/iu;
const standardAgent = Object.freeze({
  universalIdentifier: STANDARD_AGENT.helper.universalIdentifier,
  name: 'helper',
  isCustom: false,
  prompt: originalPrompt,
  description: originalDescription,
});
const currentContent = {
  prompt: STANDARD_HELPER_PROMPT,
  description: STANDARD_HELPER_DESCRIPTION,
};

test('fresh standard Helper uses exactly the neutral content and same model/identity', () => {
  const seed = STANDARD_FLAT_AGENT_METADATA_BUILDERS_BY_AGENT_NAME.helper({});
  assert.equal(seed.name, 'helper');
  assert.equal(seed.agentName, 'helper');
  assert.equal(seed.isCustom, false);
  assert.equal(seed.modelId, 'test-auto-model');
  assert.deepEqual({ prompt: seed.prompt, description: seed.description }, currentContent);
  assert.match(seed.prompt, /search_help_center/);
  assert.doesNotMatch(JSON.stringify(currentContent), brand);
});

test('existing unchanged standard Helper resolves to current defaults, without mutation', () => {
  assert.deepEqual(resolveStandardHelperContent(standardAgent), currentContent);
  assert.equal(standardAgent.prompt, originalPrompt);
  assert.equal(standardAgent.description, originalDescription);
});

test('current values are idempotent and defaults resolve independently', () => {
  assert.deepEqual(resolveStandardHelperContent({ ...standardAgent, ...currentContent }), currentContent);
  const customPrompt = 'My own prompt: ' + originalPrompt;
  assert.deepEqual(resolveStandardHelperContent({ ...standardAgent, prompt: customPrompt }), {
    prompt: customPrompt, description: STANDARD_HELPER_DESCRIPTION,
  });
  const customDescription = 'My edited description';
  assert.deepEqual(resolveStandardHelperContent({ ...standardAgent, description: customDescription }), {
    prompt: STANDARD_HELPER_PROMPT, description: customDescription,
  });
});

test('custom agents, different IDs, renamed agents and unknown ownership are untouched', () => {
  for (const changed of [
    { isCustom: true }, { universalIdentifier: 'another-agent' },
    { name: 'my-helper' }, { isCustom: undefined },
  ]) {
    assert.deepEqual(resolveStandardHelperContent({ ...standardAgent, ...changed }), {
      prompt: originalPrompt, description: originalDescription,
    });
  }
});

test('even minor edits, TipTap custom text and null descriptions remain intact', () => {
  for (const prompt of [
    originalPrompt + ' ', originalPrompt.replace('Be patient', 'Be brief'),
    JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: originalPrompt }] }] }),
  ]) {
    assert.deepEqual(resolveStandardHelperContent({ ...standardAgent, prompt, description: null }), {
      prompt, description: null,
    });
  }
});

test('DTO projects the exact defaults but preserves IDs, model, role and custom inputs', () => {
  const source = Object.freeze({
    ...standardAgent, id: 'id', workspaceId: 'workspace',
    applicationId: 'app', label: 'Helper', icon: 'IconHelp', roleId: 'role',
    modelId: 'configured-model', modelConfiguration: { temperature: 0.2 },
    evaluationInputs: ['keep'], responseFormat: { type: 'text' },
    createdAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-02-01T00:00:00.000Z',
  });
  const projected = fromFlatAgentWithRoleIdToAgentDto(source);
  assert.equal(projected.prompt, currentContent.prompt);
  assert.equal(projected.description, currentContent.description);
  for (const key of ['id', 'workspaceId', 'applicationId', 'label', 'icon', 'roleId', 'modelId',
    'modelConfiguration', 'evaluationInputs', 'responseFormat', 'isCustom']) {
    assert.equal(projected[key], source[key]);
  }
  assert.equal(projected.updatedAt.toISOString(), source.updatedAt);
  assert.equal(source.prompt, originalPrompt);
  const custom = fromFlatAgentWithRoleIdToAgentDto({ ...source, isCustom: true });
  assert.equal(custom.prompt, originalPrompt);
  assert.equal(custom.description, originalDescription);
});

test('base chat, onboarding, workflow and programmatic system prompts and seed text are neutral', () => {
  for (const text of [JSON.stringify(CHAT_SYSTEM_PROMPTS), WORKSPACE_SETUP_SYSTEM_PROMPT,
    AGENT_RUN_BASE_SYSTEM_PROMPT, WORKFLOW_BASE_SYSTEM_PROMPT, JSON.stringify(APPLE_AGENT_CHAT_CONVERSATION_SEEDS)]) {
    assert.doesNotMatch(text, brand);
  }
});

test('the real four local help articles contain no old brand and return local links', () => {
  assert.equal(HELP_ARTICLES.length, 4);
  assert.doesNotMatch(JSON.stringify(HELP_ARTICLES), brand);
  const results = searchHelpArticles('');
  assert.equal(results.length, HELP_ARTICLES.length);
  assert.ok(results.every(({href}) => href.startsWith('/help/') && !href.includes('://')));
});

test('Persian and Arabic-spelling searches work, with honest miss behavior', () => {
  assert.ok(searchHelpArticles('ساخت الگوی پیام').some(({slug}) => slug === 'create-template'));
  assert.deepEqual(searchHelpArticles('ويرايش'), searchHelpArticles('ویرایش'));
  assert.deepEqual(searchHelpArticles('unmatched-fixture-87623'), []);
});

test('real help tool body succeeds without network and returns the actual local results', async () => {
  const fetch = globalThis.fetch;
  let attempted = 0;
  globalThis.fetch = () => { attempted++; throw new Error('network is forbidden in this test'); };
  try {
    const tool = new SearchHelpCenterTool();
    for (const query of ['', 'ساخت الگوی پیام', 'unmatched-fixture-87623']) {
      const result = await tool.execute({query}, {});
      assert.equal(result.success, true);
      assert.deepEqual(result.result, searchHelpArticles(query));
    }
    assert.equal(attempted, 0);
    assert.doesNotMatch(tool.description, brand);
  } finally {
    globalThis.fetch = fetch;
  }
});

test('agent execution uses the read-only compatibility resolver before sending the model prompt', () => {
  // Wiring check only: do not invoke a paid model or change its configuration.
  const executor = readFileSync(join(root, server, ai,
    'ai-agent-execution/services/agent-async-executor.service.ts'), 'utf8');
  assert.match(executor, /tipTapDocumentToMarkdown\(resolveStandardHelperContent\(agent\)\.prompt\)/);
  assert.match(executor, /instructions: `\$\{baseSystemPrompt\}\\n\\n\$\{agentPrompt\}\$\{toolCatalogSection\}`/);
});
