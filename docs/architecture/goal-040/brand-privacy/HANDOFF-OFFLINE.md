# Offline CRM deployment and acceptance

Runtime change: 8f065a3cfde4dc4454439e9f84681d3ea1ff845d. No deployment or operational firewall changes are performed by this commit. Keep release blocked until a live isolated acceptance run succeeds.

> **Historical baseline only.** [PLAN.md, N00](./PLAN.md) supersedes the blanket offline contract below. Do not deploy this baseline as the default. Approved business integrations must pass positive and revocation tests while Twenty remains permanently denied. The checks below cover only the previous isolation baseline.

## Historical offline contract

- Run the API, worker and commands built from this branch. Node startup restricts TCP connections, DNS and UDP. Loopback for local API, DB and Redis and the configured internal dependency endpoints are supported. Do not attach forwarding proxies, host sockets, default external resolvers or other networks. Node instrumentation alone cannot sandbox native libraries, spawned processes or plugins.
- Serve the built CRM and API from one origin. The front entrance guards clicks, popups and cancelable Navigation API events. Browser policies limit network and form destinations and disable DNS prefetch. Do not assume a web page can police browser extensions, arbitrary top-level navigation or other sites. Use managed browser/network policies for offline clients. Clear older service workers and caches.
- No external SMTP/SMS, OAuth providers, hosted AI, registries, remote storage, telemetry, external workflows, webhooks or calendar sync. Review queued jobs before rollout. Verify local sign-in and availability of existing stored files before adoption. Do not silently point a populated object store at a new empty storage volume.
- Keep production, developer services, standalone website, build infrastructure and data unchanged during acceptance. Stage images from an approved source separately. Building the Dockerfile and obtaining images are not offline operations.

## Runtime boundary

Use an isolated test host and preloaded images. Build the twenty-server Docker target for this exact revision as crm-platform:local. Ensure TAG matches the preloaded tag. Do not fall back to an upstream application image.

- Compose requires support for inline configs and isolated internal bridge gateway mode. Use a new test project and volume names. Only the fixed HAProxy TCP listener publishes port 3000. The server, worker, PostgreSQL and Redis share the private bridge. Preload haproxy:3.2-alpine, postgres:16 and redis. Confirm the existing default network is not being reused. Check that no host route or outbound DNS forwarding exists and that the relay only targets server:3000. The host must deny new outbound connections for the ingress relay while allowing replies.
- Kubernetes requires an egress-enforcing CNI. Use a dedicated namespace with no additive allow policies or injected sidecars. Create services before client pods. Apply both egress policies before starting the workloads. Service links populate an internal hosts file, without cluster DNS. Recreate pods if Service IPs change. Require separate host firewall controls for node-local traffic. External DB and Redis modes are intentionally unsupported. Verify rendered image tags are preloaded, including the PostgreSQL init image. Never substitute a new database format for an existing data volume.

## Repeatable checks

From the repository root, run Node 24 and Python 3 with PyYAML and Helm 3.

```sh
node --test scripts/check-offline-egress.test.mjs
# With playwright-core available and CHROMIUM_PATH pointing to Chromium
node scripts/check-offline-browser.mjs
python scripts/check-offline-deployments.py
docker compose -f packages/twenty-docker/docker-compose.yml config --quiet
```

Before acceptance, use synthetic data and a controlled sink outside the isolated network. Verify local sign-in, CRUD, Redis queues, worker completion, app assets, uploads, GraphQL subscriptions and restart. Exercise HTTP Tool, Workflow, CalDAV, redirects, retries, IPv4/IPv6, proxy environment variables, DNS, UDP and a native subprocess in each runtime. Record DNS and packet captures at the boundary and zero requests at the sink. Verify the browser separately with a second controlled origin. Do not contact third parties. Record revision, image digests, network policy enforcement, pass/fail counts and sanitized evidence.

Rollback only via a coordinated revert of the offline changes in isolation. Keep the external firewall in place. No migration or secret change is part of this work.
