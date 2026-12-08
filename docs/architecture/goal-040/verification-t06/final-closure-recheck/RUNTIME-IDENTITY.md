# Runtime identity (T06 recheck)

- Docs HEAD: `b24f0597435baed16166bdbbc923a1f2d56ad881`
- Product overlay tip: `3301754de010653dcb46ce10085ff4e1f2437c06`
- Image label (immutable, unchanged): `twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c`
- Containers: `twenty-server-1`, `twenty-worker-1` (compose project `twenty`)
- Refresh: host build + `docker cp` of `packages/twenty-server/dist/.` into both containers; hashes recorded in `post-refresh-server-hashes.txt` / `post-refresh-worker-hashes.txt`
- API :3002 / Vite :3001 Fast Dev preview kept up
- Stimulsoft `127.0.0.2:3001` not modified
