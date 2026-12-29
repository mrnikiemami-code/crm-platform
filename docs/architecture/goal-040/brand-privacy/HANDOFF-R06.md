# R06 — website partner integrations

## Operating contract

- Set CRM_PARTNERS_API_URL to the final API base before /s/partners, and CRM_PARTNERS_API_KEY on the server. Existing TWENTY_PARTNERS_API_URL and TWENTY_PARTNERS_API_KEY work as a pair only when both CRM settings are blank. A partial new pair never borrows the previous host or secret. Missing configuration leaves the directory empty and the profile unavailable.
- PARTNER_APPLICATION_WEBHOOK_URL + PARTNER_APPLICATION_SECRET and CLIENT_BRIEF_WEBHOOK_URL + CLIENT_BRIEF_SECRET remain independent. Point each to its final receiver. Preserve signed query strings. Use HTTPS in deployment. Restart the website after changing server settings. A receiver must accept POST with X-Application-Secret and acknowledge with a 2xx JSON object containing ok: true.
- Only these integrations use the new JSON transport. It checks HTTP(S) destinations, rejects userinfo, vendor destinations and redirects, bypasses cache and limits the request including response body to eight seconds. Unconfigured webhooks return 503. Upstream failures return 502 and timeouts 504. Existing form validation, 16 KiB limit, rate limiting and success responses remain. Errors exclude upstream text, secrets, form fields and partner values.
- Direct profile, Markdown, booking, CTA and image URLs are checked before rendering. Independent calendar links and signed asset query strings are retained. A third-party site's subsequent browser navigation is outside this server transport guarantee. No global change to CRM connectors.

## Evidence and reproduction

Baseline fd2eee64d2b173ef145f17394d8cafdb46c3b6e6. A local 307 sent the synthetic secret and form body to the second path before the patch. The new handler returned 502 with zero follow-up requests. No external recipient or real customer data used.

Run website Jest in Node 24 for src/platform/http, both app/api form route suites, partners-marketplace/{partners-api-fetch,fetch-live-marketplace-partners,fetch-live-partner-profile,is-safe-http-url,partner-link-entries}. The loopback test binds ephemeral ports. It checks both API config pairs, two forms, wrong credentials, timeout after headers and a redirect sink. The negative route tests intercept fetch before any vendor request.

Focused local Jest: 108 tests across 11 suites passed. Real NextResponse, Zod and loopback HTTP with a test adapter for translation macros and direct shared utility sources. Focused TypeScript check passed with UI and macro declarations. The separate discovery smoke test passed after extracting the shared account check. No full Next build or live deployment tested.
