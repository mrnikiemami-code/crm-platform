# R05 — Standalone CRM Enterprise lock audit (2026-12-29)

Owner decision: retain every Enterprise file, license header, cryptographic implementation, existing database row and historical agreement. Block runtime activation and Twenty communication. No deletion, fake entitlement, bypass, live deployment, database change or Claude-branch change. Local shared utilities used by the community CRM must remain available; a license marker is not evidence that a paid feature is active.

## Independent source audit

Pinned baseline: d9dba60d61f4f830826233e03b4b90ab1699048c on audit/issue-6-record-access-7fb3f3b98e3. Read all 312 unique previously inventoried marked files and 376 additional files in Enterprise, config, feature flags, SSO, billing, billing-webhook, record sharing, event logs, usage limits and the eight website Enterprise endpoints; all 688 reads succeeded (one retry). Additional entrypoints, shared FeatureFlagKey, system transport guards, website Stripe helpers, and G00 CI logs were read separately. This is a scoped source audit, not a whole-repository proof or observed production traffic.

| Path | Baseline result / correction |
| --- | --- |
| EnterprisePlanService refresh/report/release/portal/checkout/status | Existing remote client was already inert; returned false/null, no fetch. |
| EnterpriseKeyValidationCronCommand / Job | Existing no-op scheduler and stale-job acknowledgement; no metadata or network read. |
| ConfigVariables + TwentyConfigService | IS_BILLING_ENABLED defaults false, but environment/DB could override it. No global Enterprise key in the inspected workspace FeatureFlagKey enum. Effective standalone distribution policy now forces subscription billing false and ignores legacy Enterprise keys/tokens. Activation writes are denied; existing stored values are untouched. |
| EnterprisePlanService onModuleInit/loadValidityToken | A stored correctly signed unexpired AppToken or environment validity JWT could enable isValid even with billing false. The standalone lock now prevents loading and granting from either source, including a populated cache. Key installation refused; local signature logic preserved unchanged. |
| EnterpriseResolver | Admin auth and BillingDisabledGuard alone originally allowed Enterprise operations when billing was off. Class distribution guard now denies direct GraphQL entry. |
| BillingResolver and BillingWebhookController | Class distribution guard blocks platform subscription operations; StripeSDKService refuses client construction. Existing app charging path already checks billing false; normal credit/usage and independent CRM finance paths are not changed. |
| SSO / event logs / record-sharing / row-level predicate management | Existing entitlement / Enterprise validity checks remain; central validity false denies paid feature activation. Stored permissions and ORM enforcement remain unchanged. |
| Custom AI | Existing local free-seat policy and seat-count helper retained; no direct remote Enterprise calls. Do not remove this shared local utility. |
| website /api/enterprise/{activate,checkout,portal,reissue,release,seats,status,validate} | Eight routes were configured only by credentials. All now run the local distribution check before request metadata, client construction, Stripe/issuer calls and key signing. Direct website Stripe client construction also denied. |
| transport | Existing Twenty-only DNS/socket/HTTP/browser policy remains independent defense-in-depth; no expansion to arbitrary customer service domains. |

The hard lock is intentionally not editable from DB, environment, admin panel or stale queue. The separate server and website constants represent separate deployed process boundaries. This is not a substitute for license-distribution compliance or for running the compiled binaries. Do not erase license notices or historical data. Do not enable paid features to make a regression pass.

## Verification contract

- Synthetic config/environment/DB override cases: effective billing false, legacy keys and remote URL empty, activation writes not persisted, unrelated config remains normal.
- Synthetic cached token and persisted-token lookup: no reads, no key writes, false entitlement verdict and inactive info; no live credentials.
- Guard and Stripe construction: deny before client initialization; record the actual compiled Nest GraphQL/API behavior, including unauthorized and admin requests. All eight website route handlers return 503 before consuming request or contacting Stripe.
- Preserve Community login, normal CRUD, CRM's independent Record Access owner/assignee policies, authorized vs unauthorized reads/writes, AI at allowed free limits and previously configured independent network connectors across two synthetic workspaces. No comprehensive ORM/role behavior is inferred from file labels.
- Run the focused server/website Jest files on a matching checkout, then one clean build and a matching API/worker/cron/frontend/website integration gate with zero vendor dispatches; preserve existing local service functionality. No real credentials, customer data, payment, external send or deploy.

Source-only inspection in this connector environment; direct Git clone failed TLS verification and was not bypassed. A Node 24 isolated actual-source harness passed 16 lock cases (config overrides, blocked writes, cache token, service guard, Stripe construction and all eight website endpoints), using stubbed decorators/repositories/Stripe and native Response; no network or database. Focused repository Jest tests and actual runtime remain OPEN until their results are observed; this harness is not compiled Nest/Next acceptance. Previous R05 and G00 evidence are retained. No merge to Claude branch.

The runtime policy masks legacy configuration reads; it does not rewrite .env files or DB config rows and does not turn on or renew an entitlement. Startup validation may reject an inconsistent old IS_BILLING_ENABLED=true configuration before service initialization (fail-closed); the supported deployment still uses IS_BILLING_ENABLED=false. Exact product boot and Marketplace regression under that setting remain a release gate. The normal CRM UI should not expose unusable Enterprise purchase/activation controls at final visual acceptance; this patch keeps all UI files and blocks server side, not cosmetic hiding. No assertion that all 312 marked files are unloaded is made; core module wiring and local data/permission helpers intentionally remain.
