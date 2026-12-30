import {
  assertOAuthApiScope,
  InsufficientOAuthScopeException,
} from 'src/engine/core-modules/application/application-oauth/utils/assert-oauth-api-scope.util';
import { resolveOAuthScopes } from 'src/engine/core-modules/application/application-oauth/utils/resolve-oauth-scopes.util';

describe('OAuth consent boundary', () => {
  it('inherits the grant when scope is omitted', () => {
    expect(resolveOAuthScopes(['profile'])).toEqual(['profile']);
    expect(resolveOAuthScopes([])).toEqual([]);
  });

  it('allows narrowing and removes duplicates', () => {
    expect(resolveOAuthScopes(['api', 'profile'], 'profile profile')).toEqual([
      'profile',
    ]);
  });

  it.each(['api', 'profile api', 'unknown', '', '  '])(
    'rejects invalid scope %p',
    (scope) => {
      expect(resolveOAuthScopes(['profile'], scope)).toBeNull();
    },
  );

  it('retains native application and API access', () => {
    expect(() => assertOAuthApiScope(undefined)).not.toThrow();
    expect(() => assertOAuthApiScope(['api'])).not.toThrow();
    expect(() => assertOAuthApiScope(['profile', 'api'])).not.toThrow();
  });

  it('requires an exact grant before workspace access', () => {
    for (const scopes of [[], ['profile'], ['api-extra'], ['API']]) {
      expect(() => assertOAuthApiScope(scopes)).toThrow(
        InsufficientOAuthScopeException,
      );
    }
  });
});
