import { type MessageDescriptor } from '@lingui/core';

// Lingui macros retain the catalog ID. Keep the reviewed source copy as a
// production fallback until the updated locale catalogs have been compiled.
export const withSourceMessage = (
  descriptor: MessageDescriptor,
  source: string,
): MessageDescriptor => ({ ...descriptor, message: source });
