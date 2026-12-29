## Base documentation

Use the SDK types in this checkout and the local examples under `packages/twenty-apps/examples/`. Configure the approved CRM workspace before connecting.

## UUID requirement

- All generated UUIDs must be valid UUID v4.

## Common Pitfalls

- Creating a view without a navigationMenuItem associated. This will make the view available on the left sidebar.
- Creating a front-end component that has a scroll instead of being responsive to its fixed widget height and width, unless it is specifically meant to be used in a canvas tab.
