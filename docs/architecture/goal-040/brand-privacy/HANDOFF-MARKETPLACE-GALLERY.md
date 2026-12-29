# Marketplace promotional gallery policy

The public website and authenticated CRM resolve marketplace details through MarketplaceQueryService. Return empty galleryImages and screenshots at the top level and on the display manifest. Keep the stored install manifest, roles, billing, permissions and logo fields intact. ApplicationRegistrationAssetUrlService also suppresses registration gallery URLs including CDN and legacy fallbacks. Sync reads only the logo and ignores missing galleries when deciding to retry.

## Historical files

- The public registration endpoint opts into publicLogoOnly. The server file row must be global, belong to the registration and be its current logo before the driver can read it.
- Installed public assets have a separate route. FileService checks the owning application universal identifier and exact historical path before signing or streaming. The inventory in is-bundled-gallery-image.util.ts comes from the nine application configs and src/constants/universal-identifiers.ts at 2e2fc5242c4b5c0f579c8fd7ba1c8db73ed60a3a. Preserve these entries for older installations.
- Available application details omit screenshots. Installed details allow only the two local default illustrations through the general tab, including when the client cache is stale.

| Package under packages/twenty-apps | PNG count |
| --- | ---: |
| examples/document-generator | 4 |
| public/call-recorder | 1 |
| public/fathom | 2 |
| public/fireflies | 2 |
| public/granola | 2 |
| public/last-contact | 1 |
| public/linear | 4 |
| public/people-data-labs | 1 |
| public/slack | 1 |

## Regression checks

Run the server Jest suites from packages/twenty-server using the workspace test environment.

```sh
yarn jest --runInBand marketplace-query.service.spec application-registration-asset-url.service.spec application-registration-asset-broadcast.spec are-registration-assets-stored.util.spec is-bundled-gallery-image.util.spec file.controller.spec server-file-storage-public-logo.spec
```

On staging, request both marketplace detail queries for a listed application with a historical gallery. Check empty lists, unchanged roles, install count and logo. Open its available and installed pages with a warm cache. Verify no gallery requests, successful logo loading including OAuth, install, connect and uninstall. Repeat an old registration screenshot URL and an installed public gallery URL. Expect file not found without a storage redirect. Check the same relative path in a different app still works.

Deploy server and front together. Refresh website caches and purge prior cached gallery responses when applicable. Existing signed URLs expire independently. Source PNGs, historical records and external package/CDN copies are retained. No migration or destructive cleanup is required.
