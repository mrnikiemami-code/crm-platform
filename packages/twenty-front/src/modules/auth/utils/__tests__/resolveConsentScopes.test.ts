import { resolveConsentScopes } from '@/auth/utils/resolveConsentScopes';

describe('OAuth browser consent', () => {
  const resolve = (query: string) =>
    resolveConsentScopes(new URLSearchParams(query), ['api', 'profile']);

  it('displays only the requested scope', () => {
    expect(resolve('scope=profile')).toEqual(['profile']);
    expect(resolve('scope=api')).toEqual(['api']);
  });

  it('uses registered defaults only for an omitted parameter', () => {
    expect(resolve('')).toEqual(['api', 'profile']);
    expect(resolveConsentScopes(new URLSearchParams(), [])).toBeNull();
  });

  it('decodes scopes and removes duplicates in order', () => {
    expect(resolve('scope=profile+api%20profile')).toEqual(['profile', 'api']);
  });

  it.each([
    'scope=',
    'scope=+++',
    'scope=other',
    'scope=profile+other',
    'scope=profile&scope=api',
  ])('blocks %s', (query) => {
    expect(resolve(query)).toBeNull();
  });
});
