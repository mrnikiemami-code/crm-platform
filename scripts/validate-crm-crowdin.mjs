// Invoked before the credential-bearing CLI/action steps; no network or token.
import { getCrowdinBaseUrl } from '../packages/twenty-utils/crowdin-normalizer/utils/get-crowdin-base-url.util.ts';

getCrowdinBaseUrl();
if (!/^[1-9]\d*$/.test(process.env.CROWDIN_PROJECT_ID ?? '')) {
  throw new Error('Configure the CRM Crowdin project ID');
}
for (const key of ['CRM_CROWDIN_DOCS_MT_ENGINE_ID', 'CRM_CROWDIN_DOCS_AI_PROMPT_ID']) {
  if (process.env[key] && !/^[1-9]\d*$/.test(process.env[key])) {
    throw new Error('Invalid CRM Crowdin optional engine or prompt ID');
  }
}
