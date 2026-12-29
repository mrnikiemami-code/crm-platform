import { LazyMarkdownRenderer } from '@/ai/components/LazyMarkdownRenderer';
import { render, screen } from '@testing-library/react';
import { getMarketplaceMarkdownHref } from 'twenty-shared/utils';
import { ThemeProvider } from 'twenty-ui/theme-constants';

// The parser is ESM; mock its URL-transform boundary in the CJS Jest suite.
// The real renderer's Markdown components and prop forwarding are exercised.
jest.mock('react-markdown', () => ({
  __esModule: true,
  defaultUrlTransform: (url: string) =>
    url.startsWith('javascript:') ? '' : url,
  default: ({
    children,
    components,
    urlTransform,
  }: {
    children: string;
    components: { a: React.ComponentType<{ children: string; href: string }> };
    urlTransform?: (url: string, key: string) => string;
  }) => {
    const Anchor = components.a;

    return (
      <Anchor href={urlTransform ? urlTransform(children, 'href') : children}>
        Link label
      </Anchor>
    );
  },
}));

jest.mock('remark-gfm', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/ai/components/TextWithChatReferences', () => ({
  TextWithChatReferences: ({ text }: { text: string }) => <>{text}</>,
}));

describe('LazyMarkdownRenderer opt-in link policy', () => {
  const href = 'https://twenty.com/docs';
  const renderMarkdown = (linkUrlTransform?: (href: string) => string | undefined) =>
    render(
      <ThemeProvider colorScheme="light">
        <LazyMarkdownRenderer text={href} linkUrlTransform={linkUrlTransform} />
      </ThemeProvider>,
    );

  it('retains the default chat link when no consumer policy is provided', async () => {
    renderMarkdown();
    expect(await screen.findByRole('link', { name: 'Link label' })).toHaveAttribute(
      'href',
      href,
    );
  });

  it('keeps the link label but removes the anchor destination when opted in', async () => {
    renderMarkdown(getMarketplaceMarkdownHref);
    expect(await screen.findByText('Link label')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Link label' })).toBeNull();
  });
});
