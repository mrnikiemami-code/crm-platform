import { type AgentDTO } from 'src/engine/metadata-modules/ai/ai-agent/dtos/agent.dto';
import { resolveStandardHelperContent } from 'src/engine/metadata-modules/ai/ai-agent/utils/resolve-standard-helper-content.util';
import { type FlatAgentWithRoleId } from 'src/engine/metadata-modules/flat-agent/types/flat-agent.type';

export const fromFlatAgentWithRoleIdToAgentDto = ({
  applicationId,
  createdAt,
  description,
  evaluationInputs,
  icon,
  id,
  isCustom,
  label,
  modelConfiguration,
  modelId,
  name,
  prompt,
  responseFormat,
  updatedAt,
  universalIdentifier,
  workspaceId,
  roleId,
}: FlatAgentWithRoleId): AgentDTO => {
  const content = resolveStandardHelperContent({
    universalIdentifier,
    name,
    isCustom,
    prompt,
    description,
  });

  return {
    createdAt: new Date(createdAt),
    description: content.description ?? undefined,
    evaluationInputs,
    id,
    isCustom,
    label,
    modelConfiguration: modelConfiguration ?? undefined,
    modelId,
    name,
    prompt: content.prompt,
    responseFormat,
    updatedAt: new Date(updatedAt),
    workspaceId,
    applicationId: applicationId ?? undefined,
    icon: icon ?? undefined,
    roleId: roleId ?? undefined,
  };
};
