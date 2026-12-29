# R05 — offline CRM Enterprise client

The operator retired this integration. This supersedes the R05 remote renewal path for this CRM distribution. No remote issuer is configured or needed. The legacy ENTERPRISE_API_URL setting is ignored even when supplied via old configuration.

- The CRM service contains no outbound Enterprise client or instance metadata collector. Refresh, seat reporting and binding release return false. Remote status, portal and checkout return null. No URL is returned for the browser to open.
- The existing scheduler command registers nothing. The existing queue handler acknowledges old jobs without a monitor, database query, license lookup or reporting. Old repeat entries may remain in the queue. No queue or database migration is performed.
- Existing local verification, expiry, authorization, local seat counting and custom AI rules stay in force. An expired license is not renewed. No entitlement is granted. The separate website payment processor and unrelated configured connectors are outside this change.
- Roll out the same revision to the API, cron and all workers. Old running binaries are unaffected by a Git push. No production secrets or payment calls are required for verification.

Run the server Jest suite filtered to enterprise-offline.spec.ts. A focused Node 24 Jest run with repository and decorator dependencies stubbed reproduced a checkout dispatch on the old client using a synthetic legacy endpoint and intercepted fetch. All five updated tests passed, with zero dispatches. The CRM inventory workflow lists related tracked files and rejects reintroduced remote calls in the service and scheduler. This is source and isolated test evidence, not observation of live traffic.
