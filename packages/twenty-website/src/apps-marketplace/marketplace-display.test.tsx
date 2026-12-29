import { render, screen } from '@testing-library/react';

import { AppCard } from './AppCard';
import { AppDetail } from './AppDetail';
import { type MarketplaceAppDetail } from './marketplace-app';

jest.mock('@lingui/react', () => ({
  useLingui: () => ({ i18n: { _: ({ id }: { id: string }) => id } }),
}));

jest.mock('@/platform/i18n/get-server-i18n', () => ({
  getServerI18n: () => ({ _: ({ id }: { id: string }) => id }),
}));

jest.mock('@/platform/i18n/LocalizedLink', () => ({
  LocalizedLink: ({
    children,
    ...props
  }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
}));

// Test the real card/detail conditional rendering at the design-system
// boundary; navigation and server config are tested by the Node fixture.
jest.mock('@/ui', () => ({
  Body: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  Heading: ({ children }: { children: React.ReactNode }) => <h1>{children}</h1>,
  SectionShell: ({ children }: { children: React.ReactNode }) => (
    <section>{children}</section>
  ),
  Button: ({ href, label }: { href: string; label: string }) => (
    <a href={href}>{label}</a>
  ),
  ExternalLink: ({
    children,
    ...props
  }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
}));

const app: MarketplaceAppDetail = {
  universalIdentifier: '20202020-1111-2222-3333-444444444444',
  slug: 'demo',
  name: 'Demo',
  tagline: 'Developer description',
  description: 'Developer description',
  author: 'Independent',
  category: 'Test',
  screenshots: [],
  isVetted: false,
};

describe('public marketplace display', () => {
  it('leaves details navigable but never creates an install link without server configuration', () => {
    render(<AppCard app={app} index={0} />);
    expect(screen.queryByRole('link', { name: 'Install' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Learn more about Demo' })).toHaveAttribute(
      'href',
      '/apps/demo',
    );
  });

  it('uses the installation URL supplied by the server', () => {
    const installUrl = 'https://crm.example.invalid/?returnToPath=%2Fsettings%2Fapplications%2Favailable%2F' + app.universalIdentifier;
    render(<AppCard app={{ ...app, installUrl }} index={0} />);
    expect(screen.getByRole('link', { name: 'Install' })).toHaveAttribute(
      'href',
      installUrl,
    );
  });

  it('omits vetting claims for unvetted records and excludes legacy branded images and links', () => {
    render(
      <AppDetail
        app={{
          ...app,
          logoUrl: 'https://cdn.twenty.com/logo.png',
          websiteUrl: 'https://twenty-main.com/docs',
          screenshots: [
            'https://raw.githubusercontent.com/twentyhq/twenty/main/logo.png',
            'https://images.example.invalid/ok.png',
          ],
        }}
      />,
    );
    expect(screen.queryByText('Vetted apps for your workspace')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Install' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'https://twenty-main.com/docs' })).toBeNull();
    expect(screen.queryByRole('img', { name: 'Demo logo' })).toBeNull();
    expect(screen.getByRole('img', { name: 'Demo screenshot' })).toHaveAttribute(
      'src',
      'https://images.example.invalid/ok.png',
    );
  });

  it('shows the localized vetting label only if the record is vetted', () => {
    render(<AppDetail app={{ ...app, isVetted: true }} />);
    expect(screen.getByText('Vetted apps for your workspace')).toBeVisible();
  });
});
