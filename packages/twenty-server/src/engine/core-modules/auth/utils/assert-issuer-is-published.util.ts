import { isDefined } from 'twenty-shared/utils';

import {
  AuthException,
  AuthExceptionCode,
} from 'src/engine/core-modules/auth/auth.exception';
import { resolvePublishedHelpOrigin } from 'src/engine/core-modules/well-known/utils/resolve-published-help-url.util';

export const assertIssuerIsPublishedOrThrow = ({
  issuer,
  requestBaseUrl,
  serverUrl,
}: {
  issuer: string;
  requestBaseUrl: string;
  serverUrl?: string;
}): void => {
  const publishedIssuers = [
    resolvePublishedHelpOrigin({ serverUrl: requestBaseUrl }),
    resolvePublishedHelpOrigin({ serverUrl }),
  ].filter(isDefined);

  if (!publishedIssuers.includes(issuer)) {
    throw new AuthException(
      `Unknown issuer '${issuer}'`,
      AuthExceptionCode.FORBIDDEN_EXCEPTION,
    );
  }
};
