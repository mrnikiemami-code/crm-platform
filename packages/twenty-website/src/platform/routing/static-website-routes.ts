import { msg } from '@lingui/core/macro';

import { withSourceMessage } from '@/platform/i18n/with-source-message';

import { type WebsiteRoute } from './website-route';

export const STATIC_WEBSITE_ROUTES: readonly WebsiteRoute[] = [
  {
    changeFrequency: 'weekly',
    description: withSourceMessage(
      msg`Modular CRM platform for managing relationships, records and workflows.`,
      "Modular CRM platform for managing relationships, records and workflows.",
    ),
    id: 'home',
    indexed: true,
    path: '/',
    priority: 1,
    title: withSourceMessage(
      msg`Open source CRM`,
      "Open source CRM",
    ),
  },
  {
    changeFrequency: 'weekly',
    description: msg`Apps`,
    id: 'apps',
    indexed: true,
    path: '/apps',
    priority: 0.8,
    title: msg`Marketplace`,
  },
  {
    changeFrequency: 'monthly',
    description: withSourceMessage(
      msg`Explore records, pipelines, custom objects, automation and developer tools.`,
      "Explore records, pipelines, custom objects, automation and developer tools.",
    ),
    id: 'product',
    indexed: true,
    path: '/product',
    priority: 0.8,
    title: withSourceMessage(
      msg`CRM Features`,
      "CRM Features",
    ),
  },
  {
    changeFrequency: 'monthly',
    description: withSourceMessage(
      msg`Explore available CRM plans and deployment options.`,
      "Explore available CRM plans and deployment options.",
    ),
    id: 'pricing',
    indexed: true,
    path: '/pricing',
    priority: 0.9,
    title: withSourceMessage(
      msg`CRM Pricing`,
      "CRM Pricing",
    ),
  },
  {
    changeFrequency: 'monthly',
    description: withSourceMessage(
      msg`Compare CRM plans and pricing with HubSpot.`,
      "Compare CRM plans and pricing with HubSpot.",
    ),
    id: 'comparePricingHubspot',
    indexed: true,
    path: '/compare-pricing/hubspot',
    priority: 0.7,
    title: withSourceMessage(
      msg`CRM vs HubSpot Pricing`,
      "CRM vs HubSpot Pricing",
    ),
  },
  {
    changeFrequency: 'monthly',
    description: withSourceMessage(
      msg`Compare CRM plans and pricing with Salesforce.`,
      "Compare CRM plans and pricing with Salesforce.",
    ),
    id: 'comparePricingSalesforce',
    indexed: true,
    path: '/compare-pricing/salesforce',
    priority: 0.7,
    title: withSourceMessage(
      msg`CRM vs Salesforce Pricing`,
      "CRM vs Salesforce Pricing",
    ),
  },
  {
    changeFrequency: 'monthly',
    description: withSourceMessage(
      msg`Compare CRM plans and pricing with SAP Sales Cloud.`,
      "Compare CRM plans and pricing with SAP Sales Cloud.",
    ),
    id: 'comparePricingSap',
    indexed: true,
    path: '/compare-pricing/sap-sales-cloud',
    priority: 0.7,
    title: withSourceMessage(
      msg`CRM vs SAP Sales Cloud Pricing`,
      "CRM vs SAP Sales Cloud Pricing",
    ),
  },
  {
    changeFrequency: 'monthly',
    description: withSourceMessage(
      msg`Compare CRM plans and pricing with Pipedrive.`,
      "Compare CRM plans and pricing with Pipedrive.",
    ),
    id: 'comparePricingPipedrive',
    indexed: true,
    path: '/compare-pricing/pipedrive',
    priority: 0.7,
    title: withSourceMessage(
      msg`CRM vs Pipedrive Pricing`,
      "CRM vs Pipedrive Pricing",
    ),
  },
  {
    changeFrequency: 'monthly',
    description: withSourceMessage(
      msg`Compare CRM plans and pricing with Microsoft Dynamics.`,
      "Compare CRM plans and pricing with Microsoft Dynamics.",
    ),
    id: 'comparePricingDynamics',
    indexed: true,
    path: '/compare-pricing/microsoft-dynamics',
    priority: 0.7,
    title: withSourceMessage(
      msg`CRM vs Microsoft Dynamics Pricing`,
      "CRM vs Microsoft Dynamics Pricing",
    ),
  },
  {
    changeFrequency: 'monthly',
    description: withSourceMessage(
      msg`Explore the directory of CRM implementation and consulting services.`,
      "Explore the directory of CRM implementation and consulting services.",
    ),
    id: 'partners',
    indexed: true,
    path: '/partners',
    priority: 0.7,
    title: withSourceMessage(
      msg`CRM Partner Directory`,
      "CRM Partner Directory",
    ),
  },
  {
    // The application form: noindex (a utility route, excluded from the
    // sitemap by getIndexedWebsiteRoutes), reachable from the partner CTAs.
    changeFrequency: 'yearly',
    description: withSourceMessage(
      msg`Partner application form.`,
      "Partner application form.",
    ),
    id: 'partnersApply',
    indexed: false,
    path: '/partners/apply',
    priority: 0.3,
    title: withSourceMessage(
      msg`Become a Partner`,
      "Become a Partner",
    ),
  },
  {
    changeFrequency: 'monthly',
    description: withSourceMessage(
      msg`Explore the partner program and application process.`,
      "Explore the partner program and application process.",
    ),
    id: 'partnersBecome',
    indexed: true,
    path: '/partners/become',
    priority: 0.6,
    title: withSourceMessage(
      msg`Become a CRM Partner`,
      "Become a CRM Partner",
    ),
  },
  {
    changeFrequency: 'yearly',
    description: withSourceMessage(
      msg`Submit a CRM project brief.`,
      "Submit a CRM project brief.",
    ),
    id: 'partnersBrief',
    indexed: false,
    path: '/partners/brief',
    priority: 0.3,
    title: withSourceMessage(
      msg`Submit a Client Brief`,
      "Submit a Client Brief",
    ),
  },
  {
    changeFrequency: 'monthly',
    description: withSourceMessage(
      msg`Explore the product philosophy and extensibility of the CRM.`,
      "Explore the product philosophy and extensibility of the CRM.",
    ),
    id: 'whyTwenty',
    indexed: true,
    path: '/why-twenty',
    priority: 0.8,
    title: withSourceMessage(
      msg`Why Open Source CRM`,
      "Why Open Source CRM",
    ),
  },
  {
    changeFrequency: 'weekly',
    description: withSourceMessage(
      msg`Browse release notes, changelogs and feature highlights.`,
      "Browse release notes, changelogs and feature highlights.",
    ),
    id: 'releases',
    indexed: true,
    path: '/releases',
    priority: 0.7,
    title: withSourceMessage(
      msg`CRM Release Notes`,
      "CRM Release Notes",
    ),
  },
  {
    changeFrequency: 'monthly',
    description: withSourceMessage(
      withSourceMessage(msg`Browse historical upstream CRM implementation examples.`, `Browse historical upstream CRM implementation examples.`),
      "Browse historical upstream CRM implementation examples.",
    ),
    id: 'customers',
    indexed: true,
    path: '/customers',
    priority: 0.7,
    title: withSourceMessage(
      withSourceMessage(msg`CRM Reference Case Studies`, `CRM Reference Case Studies`),
      "CRM Reference Case Studies",
    ),
  },
  {
    changeFrequency: 'yearly',
    description: withSourceMessage(
      msg`Historical upstream privacy policy for reference; confirm the applicable privacy policy with your CRM operator.`,
      `Historical upstream privacy policy for reference; confirm the applicable privacy policy with your CRM operator.`,
    ),
    id: 'privacyPolicy',
    indexed: false,
    path: '/privacy-policy',
    priority: 0.3,
    title: withSourceMessage(
      msg`Original Privacy Policy | CRM Reference`,
      `Original Privacy Policy | CRM Reference`,
    ),
  },
  {
    changeFrequency: 'yearly',
    description: withSourceMessage(
      msg`Historical upstream terms of service; confirm the applicable agreement with your CRM operator.`,
      `Historical upstream terms of service; confirm the applicable agreement with your CRM operator.`,
    ),
    id: 'terms',
    indexed: false,
    path: '/terms',
    priority: 0.3,
    title: withSourceMessage(
      msg`Original Terms of Service | CRM Reference`,
      `Original Terms of Service | CRM Reference`,
    ),
  },
  {
    // Post-checkout license activation: noindex (a utility route reached only
    // with a Stripe ?session_id=, excluded from the sitemap).
    changeFrequency: 'yearly',
    description: withSourceMessage(
      msg`Activate an organization license after checkout.`,
      "Activate an organization license after checkout.",
    ),
    id: 'enterpriseActivate',
    indexed: false,
    path: '/organization/activate',
    priority: 0.3,
    title: withSourceMessage(
      msg`Organization Activation`,
      "Organization Activation",
    ),
  },
  {
    // The interactive halftone generator: an internal dev tool, noindex and
    // excluded from the sitemap (getIndexedWebsiteRoutes). Mounted client-only.
    changeFrequency: 'monthly',
    description: withSourceMessage(
      msg`Interactive halftone generator.`,
      "Interactive halftone generator.",
    ),
    id: 'halftone',
    indexed: false,
    path: '/halftone',
    priority: 0,
    title: withSourceMessage(
      msg`Halftone Generator`,
      "Halftone Generator",
    ),
  },
];
