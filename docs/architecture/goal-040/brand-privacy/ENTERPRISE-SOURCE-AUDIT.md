# Standalone CRM — retired upstream legal pages and Enterprise source audit

Status: **ARCHIVE SOURCE REMOVED / OPEN-VERIFY; ENTERPRISE INVENTORY PARTIAL / PRODUCTION BLOCKED**.

Branch: `audit/issue-6-record-access-7fb3f3b98e3`. Source baseline `91fd4c66752a4de716478bc1f8ac18707f708a01`; website cleanup commit `ed572500ce3906857d40d16de1d81710ff0db602` (server/front blobs unchanged by that commit).

## Retired website agreement references

The old public terms and privacy route pages and their four components were deleted, their route IDs and registry entries removed, and the three legacy redirects to these documents deleted. Before editing, 1,129 website TypeScript/JavaScript/Markdown source paths (including tests) were inspected by reading their committed blobs; all succeeded. All matches for the retired paths/imports/route IDs were confined to the retired documents, route registry and redirects. Prior R07 auth and website footer cleanup remains intact. A Node harness executed the actual static route registry with a Lingui stub and compared full remaining metadata against the prior registry: 20 routes before, 18 after, all 18 unchanged and five retired paths absent from the registry and redirect config. A focused Jest regression test is added, not executed. Next build, deployed 404 verification, generated catalogs and full runtime acceptance remain open (no checkout or installed dependencies in the connector environment).

Historical signed DPA records, their authorized administrative download mechanisms, and software license/copyright notices were not altered. Removing publication of unrelated upstream terms does not remove licensing obligations. The existing unused upstream website URL helper and its test were found; no production callsite was found within the scoped frontend scan, but full-repository import verification is pending before deletion.

## Confirmed commercially licensed source paths

The repository's root LICENSE defines files explicitly marked with `/* @license Enterprise */` as subject to the Commercial License, not AGPLv3. Non-Enterprise deployment cannot be certified by hiding a UI screen, removing that comment or disabling remote validation. The following inventory is explicitly scoped: 1,770 tracked TypeScript/JavaScript files in backend enterprise/billing/billing-webhook/dpa/sso/auth/event-logs/usage-limit/client-config/twenty-config/workspace/feature-flag/record-share, metadata role/RLS/flat RLS and ORM directories, plus frontend paths tied to Enterprise, licensing, auth, onboarding, security, record access, legal, billing and settings. A header-region scan for `@license Enterprise` succeeded for all 1,770. Separately the 1,129 website paths yielded zero matching markers. This is **not** a total repository inventory or proof of shipped content. 312 unique marked paths were found (309 server, 3 frontend; 38 test/mock paths and 274 other source paths).

| Scope | Marked files |
| --- | ---: |
| `server/core-modules/enterprise` | 17 |
| `server/core-modules/billing` | 151 |
| `server/core-modules/billing-webhook` | 23 |
| `server/core-modules/sso` | 15 |
| `server/core-modules/auth` | 10 |
| `server/core-modules/event-logs` | 12 |
| `server/core-modules/usage-limit` | 5 |
| `server/core-modules/record-share` | 45 |
| `server/metadata-modules/row-level-permission-predicate` | 19 |
| `server/metadata-modules/flat-row-level-permission-predicate` | 6 |
| `server/twenty-orm` | 6 |
| `front/modules/auth` | 3 |
| **Total** | **312** |

### Architecture consequences

- Enterprise service and resolver, billing service, SSO guard, sign-in/up, event logs, workspace resolver, row-level predicate management and client configuration have direct dependencies/references. The core engine imports BillingModule, BillingWebhookModule, DpaModule and AppBillingModule. Do not delete folders as an isolated cleanup.
- Security-critical confirmation: `row-level-permission-predicate.service.ts` and its ORM filter/validation utilities have the explicit Enterprise header; the predicate service uses both EnterprisePlanService validity and billing entitlement. Existing CRM-specific record-access functionality must remain fail-closed; a missing or removed dependency cannot silently open records.
- Record sharing, SSO, auth, event logs, billing/entitlements and usage limits must each be classified as excluded, independently implemented/authorized, or still required. Preserve historical data and permission guards; no change to license checks, database, token handling or authorization was made.
- Before packaging a true non-Enterprise distribution, run a complete tracked-source inventory and inspect build dependency closure, generated/packaged offline artifacts, tests and third-party notices. A simple reproducible starting point at the final branch SHA: `git grep -l -E '^[[:space:]]*/\\* @license Enterprise \\*/' -- packages`. This only inventories explicit markers; inspect license metadata and bundled code separately. Reject deployment until the actual product excludes commercially licensed components or has applicable authorization. Never strip headers or substitute a forced-success license state.

### Exact scoped marked paths

- `packages/twenty-front/src/modules/auth/graphql/fragments/availableSsoIdentityProvidersFragment.ts`
- `packages/twenty-front/src/modules/auth/sign-in-up/components/internal/SignInUpSsoIdentityProviderSelection.tsx`
- `packages/twenty-front/src/modules/auth/sign-in-up/hooks/useSso.ts`
- `packages/twenty-server/src/engine/core-modules/auth/controllers/sso-auth.controller.ts`
- `packages/twenty-server/src/engine/core-modules/auth/dto/available-workspaces.dto.ts`
- `packages/twenty-server/src/engine/core-modules/auth/dto/get-authorization-url-for-sso.dto.ts`
- `packages/twenty-server/src/engine/core-modules/auth/dto/get-authorization-url-for-sso.input.ts`
- `packages/twenty-server/src/engine/core-modules/auth/guards/enterprise-features-enabled.guard.ts`
- `packages/twenty-server/src/engine/core-modules/auth/guards/oidc-auth.guard.ts`
- `packages/twenty-server/src/engine/core-modules/auth/guards/saml-auth.guard.ts`
- `packages/twenty-server/src/engine/core-modules/auth/strategies/oidc.auth.strategy.ts`
- `packages/twenty-server/src/engine/core-modules/auth/strategies/saml.auth.strategy.spec.ts`
- `packages/twenty-server/src/engine/core-modules/auth/strategies/saml.auth.strategy.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/billing-webhook.controller.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/commands/billing-sync-entitlements.command.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/services/__tests__/billing-entitlement-sync.service.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/services/billing-entitlement-sync.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/services/billing-webhook-customer.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/services/billing-webhook-entitlement.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/services/billing-webhook-price.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/services/billing-webhook-product.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/services/billing-webhook-subscription-schedule.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/services/billing-webhook-subscription.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/__tests__/get-subscription-id-from-invoice.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/__tests__/transform-stripe-price-event-to-database-price.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/__tests__/transform-stripe-product-event-to-database-product.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/__tests__/transform-stripe-subscription-event-to-database-customer.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/__tests__/transform-stripe-subscription-event-to-database-subscription.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/get-deleted-stripe-subscription-item-ids-from-stripe-subscription-event.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/get-subscription-id-from-invoice.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/transform-stripe-price-event-to-database-price.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/transform-stripe-product-event-to-database-product.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/transform-stripe-subscription-event-to-database-customer.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/transform-stripe-subscription-event-to-database-subscription-item.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/transform-stripe-subscription-event-to-database-subscription.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing-webhook/utils/transform-stripe-subscription-schedule-event-to-database-subscription-phase.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/app-billing/app-billing.controller.ts`
- `packages/twenty-server/src/engine/core-modules/billing/app-billing/app-billing.module.ts`
- `packages/twenty-server/src/engine/core-modules/billing/app-billing/app-billing.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/app-billing/application-recurring-charge.module.ts`
- `packages/twenty-server/src/engine/core-modules/billing/app-billing/application-recurring-charge.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/app-billing/crons/commands/application-recurring-charge.cron.command.ts`
- `packages/twenty-server/src/engine/core-modules/billing/app-billing/crons/jobs/application-recurring-charge.cron.job.ts`
- `packages/twenty-server/src/engine/core-modules/billing/app-billing/dtos/charge.dto.ts`
- `packages/twenty-server/src/engine/core-modules/billing/app-billing/utils/build-recurring-charge-usage-events.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/app-billing/utils/collect-declared-recurring-charges.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/app-billing/utils/collect-due-recurring-charges.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/billing-gauge.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/billing-subscription-item.resolver.ts`
- `packages/twenty-server/src/engine/core-modules/billing/billing.exception.ts`
- `packages/twenty-server/src/engine/core-modules/billing/billing.module.ts`
- `packages/twenty-server/src/engine/core-modules/billing/billing.resolver.ts`
- `packages/twenty-server/src/engine/core-modules/billing/commands/billing-sync-customer-data.command.ts`
- `packages/twenty-server/src/engine/core-modules/billing/commands/billing-sync-plans-data.command.ts`
- `packages/twenty-server/src/engine/core-modules/billing/commands/billing-update-subscription-price.command.ts`
- `packages/twenty-server/src/engine/core-modules/billing/constants/__tests__/billing-entitlement-state-lock-options.constant.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/constants/billing-entitlement-state-lock-options.constant.ts`
- `packages/twenty-server/src/engine/core-modules/billing/constants/no-billing-subscription.constant.ts`
- `packages/twenty-server/src/engine/core-modules/billing/constants/not-ended-subscription-statuses.constant.ts`
- `packages/twenty-server/src/engine/core-modules/billing/constants/workspace-activating-subscription-statuses.constant.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/billing-end-trial-period.dto.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/billing-entitlement.dto.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/billing-payment-intent.dto.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/billing-plan.dto.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/billing-price-licensed.dto.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/billing-price-metered.dto.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/billing-price-tier.dto.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/billing-session.dto.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/billing-subscription-item.dto.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/billing-trial-period.dto.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/billing-update.dto.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/inputs/billing-checkout-session.input.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/inputs/billing-session.input.ts`
- `packages/twenty-server/src/engine/core-modules/billing/dtos/inputs/billing-update-subscription-item-price.input.ts`
- `packages/twenty-server/src/engine/core-modules/billing/entities/billing-credit-grant.entity.ts`
- `packages/twenty-server/src/engine/core-modules/billing/entities/billing-customer.entity.ts`
- `packages/twenty-server/src/engine/core-modules/billing/entities/billing-entitlement.entity.ts`
- `packages/twenty-server/src/engine/core-modules/billing/entities/billing-meter.entity.ts`
- `packages/twenty-server/src/engine/core-modules/billing/entities/billing-price.entity.ts`
- `packages/twenty-server/src/engine/core-modules/billing/entities/billing-product.entity.ts`
- `packages/twenty-server/src/engine/core-modules/billing/entities/billing-subscription-item.entity.ts`
- `packages/twenty-server/src/engine/core-modules/billing/entities/billing-subscription.entity.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-credit-grant-type.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-entitlement-key.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-meter-event-time-window.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-meter-status.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-plan-key.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-price-billing-scheme.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-price-tax-behavior.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-price-type.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-product-key.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-subscription-collection-method.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-subscription-interval.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-subscription-status.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-usage-type.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/enums/billing-webhook-events.enum.ts`
- `packages/twenty-server/src/engine/core-modules/billing/filters/billing-api-exception.filter.ts`
- `packages/twenty-server/src/engine/core-modules/billing/filters/billing-graphql-api-exception.filter.ts`
- `packages/twenty-server/src/engine/core-modules/billing/jobs/update-subscription-quantity.job.ts`
- `packages/twenty-server/src/engine/core-modules/billing/listeners/billing-workspace-member.listener.ts`
- `packages/twenty-server/src/engine/core-modules/billing/reminders/services/billing-reminder.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/__tests__/billing-subscription-update.service.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/__tests__/workspace-billing-entitlements-cache.service.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-credit-allowance-provider.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-credit-grant.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-credit-rollover.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-credit.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-plan.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-portal.workspace-service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-price.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-product.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-record-sharing-entitlement-provider.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-subscription-phase.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-subscription-update.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-subscription.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-usage-limit-entitlement-provider.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing-usage.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/billing.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/resource-credit.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/workspace-billing-entitlements-cache.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/services/workspace-current-billing-subscription-cache.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/__tests__/stripe-subscription.service.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-billing-meter-event.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-billing-meter.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-billing-portal.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-checkout.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-customer.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-entitlement.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-invoice.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-price.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-product.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-subscription-item.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-subscription-schedule.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-subscription.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/services/stripe-webhook.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/stripe-sdk/mocks/stripe-sdk-mock.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/stripe-sdk/mocks/stripe-sdk.mock.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/stripe-sdk/services/stripe-sdk.service.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/stripe-sdk/stripe-sdk.module.ts`
- `packages/twenty-server/src/engine/core-modules/billing/stripe/stripe.module.ts`
- `packages/twenty-server/src/engine/core-modules/billing/types/billing-entitlements.type.ts`
- `packages/twenty-server/src/engine/core-modules/billing/types/billing-get-plan-result.type.ts`
- `packages/twenty-server/src/engine/core-modules/billing/types/billing-get-prices-per-plan-result.type.ts`
- `packages/twenty-server/src/engine/core-modules/billing/types/billing-portal-checkout-session-parameters.type.ts`
- `packages/twenty-server/src/engine/core-modules/billing/types/billing-price-metadata.type.ts`
- `packages/twenty-server/src/engine/core-modules/billing/types/billing-product-metadata.type.ts`
- `packages/twenty-server/src/engine/core-modules/billing/types/billing-subscription-item-metadata.type.ts`
- `packages/twenty-server/src/engine/core-modules/billing/types/flat-billing-subscription.type.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/__tests__/align-grant-expiry-to-period-end.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/__tests__/billing-graphql-api-exception-handler.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/__tests__/compute-carry-forward-grants.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/__tests__/derive-billing-period-transition.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/__tests__/format-database-product-to-graphql-dto.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/__tests__/is-stripe-valid-product-metadata.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/__tests__/resolve-billing-period-boundary-update.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/__tests__/resolve-billing-transition-boundary.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/__tests__/shift-utc-months.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/__tests__/transform-stripe-meter-to-database-meter.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/__tests__/transform-stripe-price-to-database-price.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/__tests__/transform-stripe-product-to-database-product.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/align-grant-expiry-to-period-end.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/bigint-column-transformer.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/billing-graphql-api-exception-handler.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/build-billing-credit-state-lock-key.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/build-billing-entitlement-state-lock-key.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/build-billing-entitlements-from-lookup-keys.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/compute-carry-forward-grants.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/derive-billing-period-transition.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/find-product-price-for-interval-or-throw.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/find-sellable-base-product-price-or-throw.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/format-database-product-to-graphql-dto.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/get-base-product-subscription-item-or-throw.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/get-billing-exception-status-code.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/get-billing-subscription-period.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/get-resource-credit-subscription-item-or-throw.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/is-entitlement-active.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/is-sellable-billing-price.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/is-sellable-billing-product.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/is-sellable-catalog-price.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/is-stripe-valid-product-metadata.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/resolve-billing-period-boundary-update.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/resolve-billing-transition-boundary.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/shift-utc-months.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/transform-stripe-meter-to-database-meter.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/transform-stripe-price-to-database-price.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/utils/transform-stripe-product-to-database-product.util.ts`
- `packages/twenty-server/src/engine/core-modules/billing/workspace-billing-entitlements-cache.module.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/constants/custom-ai-provider-access-refresh-interval.constant.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/constants/custom-ai-provider-access-retry-interval.constant.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/constants/max-seats-without-organization-key.constant.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/cron/command/organization-key-validation.cron.command.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/cron/jobs/organization-key-validation.cron.job.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/dtos/enterprise-license-info.dto.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/dtos/enterprise-subscription-status.dto.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/enterprise-exception.filter.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/enterprise.exception.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/enterprise.module.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/enterprise.resolver.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/services/__tests__/custom-ai-provider-access.service.spec.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/services/__tests__/enterprise-offline.spec.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/services/custom-ai-provider-access.service.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/services/enterprise-plan.service.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/utils/__tests__/has-custom-ai-provider-access.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/enterprise/utils/has-custom-ai-provider-access.util.ts`
- `packages/twenty-server/src/engine/core-modules/event-logs/cleanup/commands/event-log-cleanup.cron.command.ts`
- `packages/twenty-server/src/engine/core-modules/event-logs/cleanup/crons/event-log-cleanup.cron.job.ts`
- `packages/twenty-server/src/engine/core-modules/event-logs/cleanup/event-log-cleanup.module.ts`
- `packages/twenty-server/src/engine/core-modules/event-logs/cleanup/jobs/event-log-cleanup.job.ts`
- `packages/twenty-server/src/engine/core-modules/event-logs/cleanup/services/event-log-cleanup.service.ts`
- `packages/twenty-server/src/engine/core-modules/event-logs/event-logs-viewer.module.ts`
- `packages/twenty-server/src/engine/core-modules/event-logs/event-logs.exception.ts`
- `packages/twenty-server/src/engine/core-modules/event-logs/event-logs.resolver.ts`
- `packages/twenty-server/src/engine/core-modules/event-logs/event-logs.service.ts`
- `packages/twenty-server/src/engine/core-modules/event-logs/filters/event-logs-graphql-api-exception.filter.ts`
- `packages/twenty-server/src/engine/core-modules/event-logs/registry/event-log-registry.ts`
- `packages/twenty-server/src/engine/core-modules/event-logs/utils/event-logs-graphql-api-exception-handler.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/constants/everyone-row-access-policy-subject.constant.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/constants/max-inherited-readability-depth.constant.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/record-share.exception.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/record-share.module.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/record-sharing-feature.module.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/services/__tests__/record-sharing-feature.service.spec.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/services/record-access-policy.service.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/services/record-share.service.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/services/record-sharing-feature.service.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/services/share-with.service.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/types/event-record-access-gate.type.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/types/inherited-readability-child-records.type.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/types/inherited-readability-children-parent.type.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/types/inherited-readability-column-parent.type.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/types/inherited-readability-parent-link.type.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/types/inherited-readability-parent.type.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/types/record-share-input.type.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/types/record-share.type.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/types/share-with-input.type.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/__tests__/build-inherited-readability-condition.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/__tests__/build-record-share-condition.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/__tests__/build-record-share-inputs-for-created-records.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/__tests__/resolve-inherited-readability-child-links.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/__tests__/resolve-inherited-readability-parents.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/__tests__/resolve-record-ids-shared-with-principals.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/__tests__/resolve-record-share-gate-kind.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/__tests__/validate-share-with-arg-or-throw.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/__tests__/validate-share-with-principals-or-throw.util.spec.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/build-inherited-readability-condition.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/build-record-share-condition.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/build-record-share-gate.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/build-record-share-inputs-for-created-records.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/build-role-row-access-policy-subject.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/omit-inherited-readability-child-records.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/record-share-graphql-api-exception-handler.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/record-share-rest-api-exception-handler.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/resolve-event-record-snapshots.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/resolve-inherited-readability-child-links.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/resolve-inherited-readability-parents.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/resolve-record-ids-shared-with-principals.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/resolve-record-share-gate-kind.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/resolve-required-record-share-access-levels.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/resolve-share-with-principal-or-throw.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/validate-share-with-arg-or-throw.util.ts`
- `packages/twenty-server/src/engine/core-modules/record-share/utils/validate-share-with-principals-or-throw.util.ts`
- `packages/twenty-server/src/engine/core-modules/sso/dtos/delete-sso.dto.ts`
- `packages/twenty-server/src/engine/core-modules/sso/dtos/delete-sso.input.ts`
- `packages/twenty-server/src/engine/core-modules/sso/dtos/edit-sso.dto.ts`
- `packages/twenty-server/src/engine/core-modules/sso/dtos/edit-sso.input.ts`
- `packages/twenty-server/src/engine/core-modules/sso/dtos/find-available-sso-idp.dto.ts`
- `packages/twenty-server/src/engine/core-modules/sso/dtos/setup-sso.dto.ts`
- `packages/twenty-server/src/engine/core-modules/sso/dtos/setup-sso.input.ts`
- `packages/twenty-server/src/engine/core-modules/sso/dtos/validators/x509.validator.ts`
- `packages/twenty-server/src/engine/core-modules/sso/services/__tests__/sso.service.spec.ts`
- `packages/twenty-server/src/engine/core-modules/sso/services/sso.service.ts`
- `packages/twenty-server/src/engine/core-modules/sso/sso.exception.ts`
- `packages/twenty-server/src/engine/core-modules/sso/sso.module.ts`
- `packages/twenty-server/src/engine/core-modules/sso/sso.resolver.ts`
- `packages/twenty-server/src/engine/core-modules/sso/types/sso-configurations.type.ts`
- `packages/twenty-server/src/engine/core-modules/sso/workspace-sso-identity-provider.entity.ts`
- `packages/twenty-server/src/engine/core-modules/usage-limit/services/usage-period.service.ts`
- `packages/twenty-server/src/engine/core-modules/usage-limit/types/usage-period.type.ts`
- `packages/twenty-server/src/engine/core-modules/usage-limit/utils/get-calendar-day-period.util.ts`
- `packages/twenty-server/src/engine/core-modules/usage-limit/utils/get-calendar-month-period.util.ts`
- `packages/twenty-server/src/engine/core-modules/usage-limit/utils/get-calendar-week-period.util.ts`
- `packages/twenty-server/src/engine/metadata-modules/flat-row-level-permission-predicate/services/workspace-flat-row-level-permission-predicate-group-map-cache.service.ts`
- `packages/twenty-server/src/engine/metadata-modules/flat-row-level-permission-predicate/services/workspace-flat-row-level-permission-predicate-map-cache.service.ts`
- `packages/twenty-server/src/engine/metadata-modules/flat-row-level-permission-predicate/utils/from-flat-row-level-permission-predicate-group-to-dto.util.ts`
- `packages/twenty-server/src/engine/metadata-modules/flat-row-level-permission-predicate/utils/from-flat-row-level-permission-predicate-to-dto.util.ts`
- `packages/twenty-server/src/engine/metadata-modules/flat-row-level-permission-predicate/utils/from-row-level-permission-predicate-entity-to-flat-row-level-permission-predicate.util.ts`
- `packages/twenty-server/src/engine/metadata-modules/flat-row-level-permission-predicate/utils/from-row-level-permission-predicate-group-entity-to-flat-row-level-permission-predicate-group.util.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/dtos/inputs/upsert-row-level-permission-predicates.input.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/dtos/row-level-permission-predicate-group.dto.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/dtos/row-level-permission-predicate.dto.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/dtos/upsert-row-level-permission-predicates-result.dto.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/entities/row-level-permission-predicate-group.entity.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/entities/row-level-permission-predicate.entity.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/exceptions/row-level-permission-predicate-group.exception.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/exceptions/row-level-permission-predicate.exception.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/filters/row-level-permission-predicate-graphql-api-exception.filter.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/row-level-permission.module.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/services/row-level-permission-predicate-group.service.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/services/row-level-permission-predicate.service.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/types/flat-row-level-permission-predicate-group-maps.type.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/types/flat-row-level-permission-predicate-group.type.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/types/flat-row-level-permission-predicate-maps.type.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/types/flat-row-level-permission-predicate.type.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/utils/__tests__/validate-row-level-permission-rule-ownership.util.spec.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/utils/row-level-permission-predicate-graphql-api-exception-handler.util.ts`
- `packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/utils/validate-row-level-permission-rule-ownership.util.ts`
- `packages/twenty-server/src/engine/twenty-orm/utils/build-row-level-permission-record-filter.util.ts`
- `packages/twenty-server/src/engine/twenty-orm/utils/is-record-matching-rls-row-level-permission-predicate.util.ts`
- `packages/twenty-server/src/engine/twenty-orm/utils/render-row-level-permission-filter-to-sql.util.ts`
- `packages/twenty-server/src/engine/twenty-orm/utils/resolve-row-level-permission-record-filter.util.ts`
- `packages/twenty-server/src/engine/twenty-orm/utils/resolve-workspace-member-predicate-value.util.ts`
- `packages/twenty-server/src/engine/twenty-orm/utils/validate-rls-predicates-for-records.util.ts`

## Delivery boundaries

Source-level checks only; full build and tests were not run because a working full local checkout with dependencies was unavailable (direct Git TLS failed; GitHub connector source access succeeded). No runtime deployment, DB change, or Cloud branch change. A full clean-source audit and dependency/artifact proof remain required for an independent community edition.
