import { isLocalReportingEndpoint } from 'twenty-shared/utils';

export const getLocalReportingOptions = (
  dsn: string | null | undefined,
  origin: string,
) => {
  if (!dsn || !isLocalReportingEndpoint(dsn, origin)) {
    return null;
  }

  // Sentry string targets are substring matches, including in third-party URLs.
  const escapedOrigin = origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  return {
    dsn,
    sendDefaultPii: false,
    tracePropagationTargets: [new RegExp('^' + escapedOrigin + '(?:/|$)')],
    transportOptions: {
      fetchOptions: {
        mode: 'same-origin' as const,
        redirect: 'error' as const,
        credentials: 'omit' as const,
      },
    },
  };
};
