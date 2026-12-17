# T09 SDK Client-Generation Resolution

## Root cause

Published `twenty-sdk@2.42.0` CLI still queries GraphQL field `applicationCoreGraphqlSchema`, which this server’s `Query` type does not expose.

Repository `packages/twenty-sdk` CLI uses standard GraphQL introspection (`getIntrospectionQuery`) instead.

## Fix

```text
node -r ./scripts/windows-path-preload.cjs ../../../twenty-sdk/dist/cli.cjs -r dev-crm129 apply --no-delete
```

## Result

- Apply `0.1.116` succeeded including **Generating API client…**
- Follow-up `plan --no-delete`: **No changes**
- Installed state: `0.1.116|INSTALLED`

Logs: `sdk-apply-0.1.116.log`, `sdk-plan-after-apply.log`.
