import { type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';

import { type IconComponent } from '@/icons';
import { type WebsiteShellConfig } from '@/platform/website-shell-config';
import { getMenu } from '@/sections/menu/data/menu';

export type FooterNavLink = {
  label: MessageDescriptor;
  href: string;
  external?: boolean;
};

export type FooterCta =
  | {
      kind: 'contact-modal';
      label: MessageDescriptor;
      variant: 'filled' | 'outlined';
    }
  | {
      kind: 'link';
      label: MessageDescriptor;
      href: string;
      variant: 'filled' | 'outlined';
    };

export type FooterNavGroup = {
  id: string;
  title: MessageDescriptor;
  links: readonly FooterNavLink[];
  ctas?: readonly FooterCta[];
};

export type FooterSocialLink = {
  ariaLabel: MessageDescriptor;
  href: string;
  icon: IconComponent;
};

export const getFooter = (config: WebsiteShellConfig): {
  navGroups: readonly FooterNavGroup[];
  socialLinks: readonly FooterSocialLink[];
} => ({
  navGroups: [
    {
      id: 'footer-sitemap',
      title: msg`Sitemap`,
      links: [
        { label: msg`Home`, href: '/' },
        { label: msg`Product`, href: '/product' },
        { label: msg`Pricing`, href: '/pricing' },
        { label: msg`Customers`, href: '/customers' },
        { label: msg`Partners`, href: '/partners' },
        { label: msg`Why`, href: '/why-twenty' },
      ],
    },
    {
      id: 'footer-help',
      title: msg`Help`,
      links: [
        ...(config.docsDevelopers
          ? [{ label: msg`Developers`, href: config.docsDevelopers, external: true }]
          : []),
        ...(config.docsGettingStarted
          ? [{ label: msg`User Guide`, href: config.docsGettingStarted, external: true }]
          : []),
        { label: msg`Release Notes`, href: '/releases' },
        { label: msg`Halftone generator`, href: '/halftone' },
      ],
    },
    {
      id: 'footer-legal',
      title: msg`Legal`,
      links: [
        { label: msg`Privacy Policy`, href: '/privacy-policy' },
        { label: msg`Terms and Conditions`, href: '/terms' },
        ...(config.trustCenter
          ? [{ label: msg`Trust Center`, href: config.trustCenter, external: true }]
          : []),
      ],
    },
    {
      id: 'footer-connect',
      title: msg`Connect`,
      links: [
        ...(config.linkedin
          ? [{ label: msg`LinkedIn`, href: config.linkedin, external: true }]
          : []),
      ],
      ctas: [
        ...(config.calLink
          ? [{ kind: 'contact-modal' as const, label: msg`Talk to us`, variant: 'filled' as const }]
          : []),
        ...(config.appWelcome
          ? [{ kind: 'link' as const, label: msg`Get started`, href: config.appWelcome, variant: 'outlined' as const }]
          : []),
      ],
    },
  ],
  socialLinks: getMenu(config).socialLinks,
});
