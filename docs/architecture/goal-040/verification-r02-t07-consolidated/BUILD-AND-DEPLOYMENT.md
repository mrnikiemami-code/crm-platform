# BUILD-AND-DEPLOYMENT

## Image (unchanged)

`twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c`  
Containers: `twenty-server-1`, `twenty-worker-1`

## Host build

```text
npx nx build twenty-server --skip-nx-cache
EXIT=0
```

Log: `logs/build-server.txt`

## Fast Dev refresh

```text
docker stop twenty-server-1 twenty-worker-1
docker cp packages/twenty-server/dist/. → both containers
docker start …
healthz status=ok
```

## Artifact identity

```text
HOST_AUTHORITY=8F12E25BCFAC0A492DA59419A643A93DCEDDF935EB2E06AD24CD5E92265A930E
SERVER=8f12e25bcfac0a492da59419a643a93dceddf935eb2e06ad24cd5e92265a930e
WORKER=8f12e25bcfac0a492da59419a643a93dceddf935eb2e06ad24cd5e92265a930e
HEALTH_OK=True
```

File: `logs/artifact-hashes.txt`

## Front

Vite `twenty-front:start` on `:3001` from `twenty-g040-phase1` (serves architect financial sources).

## Typecheck

- twenty-server `tsgo --noEmit` PASS (after controller/input typing fix)
- twenty-front `tsgo --noEmit` PASS
