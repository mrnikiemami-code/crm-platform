# T09 — Build / deployment

## Version

- Quotation app: `0.1.112` → `0.1.114`
- Apply: `yarn twenty -r dev-crm129 apply` → `INSTALLED` (DB `state=INSTALLED`, version `0.1.114`)
- Client generation: fails with `Cannot query field "applicationCoreGraphqlSchema" on type "Query"` — install/sync still succeeds (A02)

## Fast Build (no Docker image rebuild)

```
npx nx build twenty-server
docker cp packages/twenty-server/dist/. twenty-server-1:/app/packages/twenty-server/dist/
docker cp packages/twenty-server/dist/. twenty-worker-1:/app/packages/twenty-server/dist/
docker restart twenty-server-1 twenty-worker-1
```

## Hash verification (AccountingItemApplyService)

| Location | SHA256 prefix |
|---|---|
| Host dist | `51432a7e…` |
| twenty-server-1 | matched |
| twenty-worker-1 | matched |

## Runtime

- Front: `http://localhost:3001` (Vite with `REACT_APP_SERVER_BASE_URL=http://localhost:3002`)
- API: `http://localhost:3002` → container `:3000`
- No new branch / port / DB / Docker rebuild
