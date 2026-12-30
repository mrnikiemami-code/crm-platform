import { ForbiddenException } from '@nestjs/common';

import { OAUTH_SCOPES } from 'src/engine/core-modules/application/application-oauth/constants/oauth-scopes';

export class InsufficientOAuthScopeException extends ForbiddenException {
  constructor() {
    super('insufficient_scope');
  }
}

export const assertOAuthApiScope = (scopes: string[] | undefined): void => {
  // Native application tokens are not issued through OAuth. An explicit
  // empty grant is different from a native application token.
  if (scopes === undefined) {
    return;
  }

  if (!Array.isArray(scopes) || !scopes.includes(OAUTH_SCOPES.API)) {
    throw new InsufficientOAuthScopeException();
  }
};
