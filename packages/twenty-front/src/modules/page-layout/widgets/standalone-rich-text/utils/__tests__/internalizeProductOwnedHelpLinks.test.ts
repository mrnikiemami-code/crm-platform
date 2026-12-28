import { STANDARD_PAGE_LAYOUT_UNIVERSAL_IDENTIFIERS } from 'twenty-shared/metadata';

import { internalizeProductOwnedHelpLinks } from '../internalizeProductOwnedHelpLinks';

const WELCOME_WIDGET_UNIVERSAL_IDENTIFIER =
  STANDARD_PAGE_LAYOUT_UNIVERSAL_IDENTIFIERS.myFirstDashboard.tabs.tab1.widgets
    .welcomeRichText.universalIdentifier;

const LEGACY_HREF = 'https://docs.twenty.com/getting-started/introduction';

const legacyParagraph = () => ({
  id: 'block-1',
  type: 'paragraph',
  props: {
    textColor: 'default',
    backgroundColor: 'default',
    textAlignment: 'left',
  },
  content: [
    {
      type: 'text',
      text: 'If you have any issues, you can check ',
      styles: {},
    },
    {
      type: 'link',
      href: LEGACY_HREF,
      content: [{ type: 'text', text: 'our documentation', styles: {} }],
    },
    {
      type: 'text',
      text: ' or contact us through the Support section in Settings.',
      styles: {},
    },
  ],
  children: [],
});

const rewriteWelcome = <T>(body: T): T =>
  internalizeProductOwnedHelpLinks(body, WELCOME_WIDGET_UNIVERSAL_IDENTIFIER);

describe('internalizeProductOwnedHelpLinks', () => {
  it('internalizes the exact legacy welcome paragraph without mutating it', () => {
    const body = [legacyParagraph()];
    const snapshot = JSON.stringify(body);

    const rendered = rewriteWelcome(body);

    expect(rendered[0].content[1]).toMatchObject({ href: '/help' });
    expect(rendered[0].content[2]).toMatchObject({
      text: ' or open Help from Settings → Documentation.',
    });
    expect(JSON.stringify(body)).toBe(snapshot);
    expect(rewriteWelcome(rendered)).toBe(rendered);
  });

  it('does not rewrite an identical paragraph in a customer-created widget', () => {
    const body = [legacyParagraph()];

    expect(internalizeProductOwnedHelpLinks(body, 'customer-widget')).toBe(
      body,
    );
  });

  it('preserves customer-authored links with the exact same URL in the welcome widget', () => {
    const customerBlock = {
      ...legacyParagraph(),
      content: [{ type: 'link', href: LEGACY_HREF }],
    };
    const body = [legacyParagraph(), customerBlock];

    const rendered = rewriteWelcome(body);

    expect(rendered[1]).toBe(customerBlock);
    expect(rendered[0].content[1]).toMatchObject({ href: '/help' });
  });

  it('preserves a customer-edited welcome paragraph', () => {
    const paragraph = legacyParagraph();
    const body = [
      {
        ...paragraph,
        content: [
          ...paragraph.content.slice(0, 2),
          { type: 'text', text: ' or ask our own support team.' },
        ],
      },
    ];

    expect(rewriteWelcome(body)).toBe(body);
  });

  it.each(['https://docs.twenty.com/', 'https://customer.example/help'])(
    'does not redirect a changed link target %s',
    (href) => {
      const paragraph = legacyParagraph();
      const body = [
        {
          ...paragraph,
          content: [
            paragraph.content[0],
            { ...paragraph.content[1], href },
            paragraph.content[2],
          ],
        },
      ];

      expect(rewriteWelcome(body)).toBe(body);
    },
  );

  it('does not rewrite nested customer content', () => {
    const customerBlock = {
      ...legacyParagraph(),
      content: [],
      children: [legacyParagraph()],
    };
    const body = [customerBlock];

    expect(rewriteWelcome(body)).toBe(body);
  });

  it('tolerates missing and malformed bodies', () => {
    expect(rewriteWelcome(undefined)).toBeUndefined();
    expect(rewriteWelcome(null)).toBeNull();
    expect(rewriteWelcome('')).toBe('');
    const body = [{ type: 'paragraph', content: [null, null, null] }];

    expect(rewriteWelcome(body)).toBe(body);
  });
});
