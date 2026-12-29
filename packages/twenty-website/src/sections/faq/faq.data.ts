import { type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { withSourceMessage } from '@/platform/i18n/with-source-message';

export type FaqQuestion = {
  question: MessageDescriptor;
  answer: MessageDescriptor;
};

export const FAQ_QUESTIONS: readonly FaqQuestion[] = [
  {
    question: withSourceMessage(msg`Can I self-host the CRM?`, `Can I self-host the CRM?`),
    answer: withSourceMessage(
      msg`Yes. The CRM supports self-hosted installation. Check the applicable licenses and deployment documentation before use.`,
      `Yes. The CRM supports self-hosted installation. Check the applicable licenses and deployment documentation before use.`,
    ),
  },
  {
    question: msg`How long does it take to get started?`,
    answer: withSourceMessage(
      msg`Setup time depends on your deployment, data and configuration. Ask your installation administrator about available onboarding options.`,
      `Setup time depends on your deployment, data and configuration. Ask your installation administrator about available onboarding options.`,
    ),
  },
  {
    question: msg`Can I migrate from Salesforce or HubSpot?`,
    answer: withSourceMessage(
      msg`Use CSV import or the API to migrate supported records. Validate field mappings and permissions before importing production data.`,
      `Use CSV import or the API to migrate supported records. Validate field mappings and permissions before importing production data.`,
    ),
  },
  {
    question: withSourceMessage(
      msg`Do I need a developer to customize the CRM?`,
      `Do I need a developer to customize the CRM?`,
    ),
    answer: withSourceMessage(
      msg`Authorized users can configure custom objects, fields, views and workflows from Settings. More advanced extensions may require development.`,
      `Authorized users can configure custom objects, fields, views and workflows from Settings. More advanced extensions may require development.`,
    ),
  },
  {
    question: withSourceMessage(
      msg`Can developers extend the CRM with code?`,
      `Can developers extend the CRM with code?`,
    ),
    answer: withSourceMessage(
      msg`The Apps framework supports TypeScript extensions, including custom objects, logic functions, components, AI skills, views and navigation, subject to deployment configuration and permissions.`,
      `The Apps framework supports TypeScript extensions, including custom objects, logic functions, components, AI skills, views and navigation, subject to deployment configuration and permissions.`,
    ),
  },
  {
    question: withSourceMessage(
      msg`Can I connect AI assistants to the CRM?`,
      `Can I connect AI assistants to the CRM?`,
    ),
    answer: withSourceMessage(
      msg`Supported MCP clients can connect when MCP is enabled. Authentication and workspace permissions govern which data and actions are available.`,
      `Supported MCP clients can connect when MCP is enabled. Authentication and workspace permissions govern which data and actions are available.`,
    ),
  },
  {
    question: withSourceMessage(msg`What does the CRM cost?`, `What does the CRM cost?`),
    answer: withSourceMessage(
      msg`Costs depend on your installation, enabled services and applicable license. Confirm current terms with your installation operator.`,
      `Costs depend on your installation, enabled services and applicable license. Confirm current terms with your installation operator.`,
    ),
  },
];
