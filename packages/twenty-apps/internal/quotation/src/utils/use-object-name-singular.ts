import { useFrontComponentExecutionContext } from 'twenty-sdk/front-component';

// The host tags a record-context execution with the object its records belong
// to. The published SDK type does not name that field yet, so it is read through
// a narrow shape instead of pinning this app to an unreleased SDK build.
export const readObjectNameSingular = (context: unknown): string | null => {
  if (context === null || typeof context !== 'object') {
    return null;
  }

  const value = (context as { objectNameSingular?: unknown })
    .objectNameSingular;

  return typeof value === 'string' && value.trim() !== '' ? value : null;
};

export const useObjectNameSingular = (): string | null =>
  useFrontComponentExecutionContext(readObjectNameSingular);
