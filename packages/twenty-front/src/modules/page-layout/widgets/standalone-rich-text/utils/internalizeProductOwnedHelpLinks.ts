import { STANDARD_PAGE_LAYOUT_UNIVERSAL_IDENTIFIERS } from 'twenty-shared/metadata';

const WELCOME_WIDGET_UNIVERSAL_IDENTIFIER =
  STANDARD_PAGE_LAYOUT_UNIVERSAL_IDENTIFIERS.myFirstDashboard.tabs.tab1.widgets
    .welcomeRichText.universalIdentifier;

const LEGACY_HELP_HREF = 'https://docs.twenty.com/getting-started/introduction';
const LEGACY_HELP_PREFIX = 'If you have any issues, you can check ';
const LEGACY_HELP_LABEL = 'our documentation';
const LEGACY_HELP_SUFFIX =
  ' or contact us through the Support section in Settings.';
const INTERNAL_HELP_SUFFIX = ' or open Help from Settings → Documentation.';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (
  value: unknown,
  text: string,
): value is Record<string, unknown> =>
  isRecord(value) && value.type === 'text' && value.text === text;

const internalizeLegacyParagraph = (block: unknown): unknown => {
  if (
    !isRecord(block) ||
    block.type !== 'paragraph' ||
    !Array.isArray(block.content) ||
    block.content.length !== 3 ||
    !Array.isArray(block.children) ||
    block.children.length !== 0
  ) {
    return block;
  }

  const [prefix, link, suffix] = block.content;

  if (
    !isText(prefix, LEGACY_HELP_PREFIX) ||
    !isRecord(link) ||
    link.type !== 'link' ||
    link.href !== LEGACY_HELP_HREF ||
    !Array.isArray(link.content) ||
    link.content.length !== 1 ||
    !isText(link.content[0], LEGACY_HELP_LABEL) ||
    !isText(suffix, LEGACY_HELP_SUFFIX)
  ) {
    return block;
  }

  return {
    ...block,
    content: [
      prefix,
      { ...link, href: '/help' },
      { ...suffix, text: INTERNAL_HELP_SUFFIX },
    ],
  };
};

/**
 * Render the unchanged, legacy welcome paragraph from the standard dashboard
 * with the local Help link. A URL alone is not proof of product ownership:
 * customer-created widgets and edited paragraphs must remain as authored.
 * Only top-level paragraphs with the original seed text are eligible.
 *
 * Use only for the read-only renderer; never persist the returned body.
 */
export const internalizeProductOwnedHelpLinks = <T>(
  body: T,
  widgetUniversalIdentifier: string,
): T => {
  if (
    widgetUniversalIdentifier !== WELCOME_WIDGET_UNIVERSAL_IDENTIFIER ||
    !Array.isArray(body)
  ) {
    return body;
  }

  const rendered = body.map(internalizeLegacyParagraph);

  return rendered.every((block, index) => block === body[index])
    ? body
    : (rendered as T);
};
