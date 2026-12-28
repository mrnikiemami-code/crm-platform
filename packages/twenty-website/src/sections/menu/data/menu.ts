import { msg } from '@lingui/core/macro';
import {
  IconApps,
  IconBook,
  IconBrandLinkedin,
  IconBrandX,
  IconBulb,
  IconCode,
  IconTag,
  IconUsers,
} from '@tabler/icons-react';

import { DiscordMark, GitHubMark } from '@/icons';
import { type WebsiteShellConfig } from '@/platform/website-shell-config';

import { type MenuNavChild } from '../types/menu-nav-child';
import { type MenuNavItem } from '../types/menu-nav-item';
import { type MenuSocialLink } from '../types/menu-social-link';

export const getMenu = (config: WebsiteShellConfig): {
  appUrl?: string;
  navItems: readonly MenuNavItem[];
  socialLinks: readonly MenuSocialLink[];
} => {
  const children: MenuNavChild[] = [
    {
      label: msg`Why`,
      description: msg`The principles and product philosophy behind the open source CRM.`,
      href: '/why-twenty',
      icon: IconBulb,
    },
    ...(config.docsUserGuide ? [{
      label: msg`User Guide`,
      description: msg`Step-by-step guides and playbooks to help your team get the most out of their workspace.`,
      href: config.docsUserGuide,
      external: true,
      icon: IconBook,
    }] : []),
    ...(config.docsDevelopers ? [{
      label: msg`Developers`,
      description: msg`Build on an open platform`,
      href: config.docsDevelopers,
      external: true,
      icon: IconCode,
    }] : []),
    {
      label: msg`Apps`,
      description: msg`Extend your CRM`,
      href: '/apps',
      icon: IconApps,
    },
    {
      label: msg`Partners`,
      description: msg`Partners`,
      href: '/partners',
      icon: IconUsers,
    },
    {
      label: msg`Releases`,
      description: msg`Discover what's new`,
      href: '/releases',
      icon: IconTag,
    },
  ];

  const socialLinks: MenuSocialLink[] = [];
  if (config.github) socialLinks.push({
    ariaLabel: msg`GitHub (opens in new tab)`,
    href: config.github,
    icon: GitHubMark,
    showInDesktop: true,
    statKey: 'githubStars',
  });
  if (config.discord) socialLinks.push({
    ariaLabel: msg`Discord (opens in new tab)`,
    href: config.discord,
    icon: DiscordMark,
    showInDesktop: true,
    statKey: 'discordMembers',
  });
  if (config.linkedin) socialLinks.push({
    ariaLabel: msg`LinkedIn (opens in new tab)`,
    href: config.linkedin,
    icon: IconBrandLinkedin,
    showInDesktop: false,
  });
  if (config.x) socialLinks.push({
    ariaLabel: msg`X (opens in new tab)`,
    href: config.x,
    icon: IconBrandX,
    showInDesktop: false,
  });

  return {
    appUrl: config.appWelcome,
    navItems: [
      { href: '/product', label: msg`Product` },
      { label: msg`Resources`, children },
      { href: '/customers', label: msg`Customers` },
      { href: '/pricing', label: msg`Pricing` },
    ],
    socialLinks,
  };
};
