import { createHash } from 'node:crypto';

import { type AgentEntity } from 'src/engine/metadata-modules/ai/ai-agent/entities/agent.entity';
import { STANDARD_AGENT } from 'src/engine/workspace-manager/twenty-standard-application/constants/standard-agent.constant';
import {
  STANDARD_HELPER_DESCRIPTION,
  STANDARD_HELPER_PROMPT,
} from 'src/engine/workspace-manager/twenty-standard-application/constants/standard-helper-content.constant';

// Exact fingerprints of the shipped plain-text defaults at 7010fb7f.
// Do not match by substring, trim, or overwrite a user-edited prompt.
const LEGACY_HELPER_PROMPT_SHA256 =
  'da8c399c2f7048bb2083f478d8171080ae12f7208543003b16759f0a9783b058';
const LEGACY_HELPER_DESCRIPTION_SHA256 =
  '28424da871bc1bcbebc54ffe5f0a93ff36a33334fbd573a3cb14e8c445d22b67';

const fingerprint = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex');

export const resolveStandardHelperContent = ({
  universalIdentifier,
  name,
  isCustom,
  prompt,
  description,
}: Pick<
  AgentEntity,
  'universalIdentifier' | 'name' | 'isCustom' | 'prompt' | 'description'
>): Pick<AgentEntity, 'prompt' | 'description'> => {
  if (
    universalIdentifier !== STANDARD_AGENT.helper.universalIdentifier ||
    name !== 'helper' ||
    isCustom !== false
  ) {
    return { prompt, description };
  }

  // Resolve only unchanged defaults at read time. No DB or cache mutation.
  return {
    prompt:
      fingerprint(prompt) === LEGACY_HELPER_PROMPT_SHA256
        ? STANDARD_HELPER_PROMPT
        : prompt,
    description:
      description !== null &&
      fingerprint(description) === LEGACY_HELPER_DESCRIPTION_SHA256
        ? STANDARD_HELPER_DESCRIPTION
        : description,
  };
};
