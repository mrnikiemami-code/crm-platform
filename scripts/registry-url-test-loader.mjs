// Load real URL utilities from the checkout without loading the workspace
// barrel or installing application dependencies. Node 24 only.
import { registerHooks } from 'node:module';

const root = new URL(
  '../packages/twenty-server/src/engine/core-modules/application/application-marketplace/utils/',
  import.meta.url,
);
const common = new URL('registry-url.util.ts', root).href;
const blockedHost = new URL(
  '../packages/twenty-shared/src/utils/isBlockedOutboundHost.ts',
  import.meta.url,
).href;
const builders = [
  'build-registry-search-url.util.ts',
  'build-registry-attestation-url.util.ts',
  'build-registry-metadata-url.util.ts',
  'build-registry-cdn-url.util.ts',
].map((name) => new URL(name, root).href);

export const loadRegistryUrlUtilities = async () => {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (
        builders.includes(context.parentURL) &&
        specifier === './registry-url.util'
      ) {
        return { url: common, shortCircuit: true };
      }
      if (
        context.parentURL === common &&
        specifier === 'twenty-shared/utils'
      ) {
        return { url: blockedHost, shortCircuit: true };
      }
      return next(specifier, context);
    },
  });

  try {
    return Object.assign(
      {},
      ...(await Promise.all([common, ...builders].map((url) => import(url)))),
    );
  } finally {
    hooks.deregister();
  }
};
