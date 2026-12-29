import { createHash } from 'node:crypto';

import { TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER } from 'twenty-shared/application';

import { type FlatSkill } from 'src/engine/metadata-modules/flat-skill/types/flat-skill.type';
import {
  STANDARD_CODE_INTERPRETER_SKILL_CONTENT,
  STANDARD_DATA_MANIPULATION_SKILL_CONTENT,
} from 'src/engine/workspace-manager/twenty-standard-application/constants/standard-crm-python-skill-content.constant';
import { STANDARD_SKILL } from 'src/engine/workspace-manager/twenty-standard-application/constants/standard-skill.constant';

// Full plain-text defaults shipped at 7010fb7f and the previous CRM version.
// Do not match by substring, normalize whitespace, or touch edited skills.
const DATA_MANIPULATION_LEGACY_SHA256 =
  'f4bc9a9c73936edfb672b42773cd489ef9fd0b2cfb995e95257de9c76ff78e07';
const CODE_INTERPRETER_LEGACY_SHA256 = new Set([
  'faaf9b4e8abdc82e6ae8e44cbf42fac434418546b8c1610040b577cbe17bc674',
  '81c03625c2b8965d89cfb07fa718edc324a284c4beb71640faa99fe0549661a6',
]);

export const resolveStandardPythonSkill = (skill: FlatSkill): FlatSkill => {
  if (
    skill.isCustom !== false ||
    skill.isSystem !== true ||
    skill.applicationUniversalIdentifier !==
      TWENTY_STANDARD_APPLICATION_UNIVERSAL_IDENTIFIER
  ) {
    return skill;
  }

  if (
    skill.name !== 'data-manipulation' &&
    skill.name !== 'code-interpreter'
  ) {
    return skill;
  }

  if (
    skill.universalIdentifier !== STANDARD_SKILL[skill.name].universalIdentifier
  ) {
    return skill;
  }

  const hash = createHash('sha256').update(skill.content, 'utf8').digest('hex');

  if (
    skill.name === 'data-manipulation' &&
    hash === DATA_MANIPULATION_LEGACY_SHA256
  ) {
    return { ...skill, content: STANDARD_DATA_MANIPULATION_SKILL_CONTENT };
  }

  if (
    skill.name === 'code-interpreter' &&
    CODE_INTERPRETER_LEGACY_SHA256.has(hash)
  ) {
    return { ...skill, content: STANDARD_CODE_INTERPRETER_SKILL_CONTENT };
  }

  return skill;
};
