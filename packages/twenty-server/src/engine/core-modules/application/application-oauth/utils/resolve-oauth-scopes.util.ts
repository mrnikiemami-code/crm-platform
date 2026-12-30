// A missing request inherits the grant. An explicit request may only narrow it.
export const resolveOAuthScopes = (
  allowed: readonly string[],
  requested?: string,
): string[] | null => {
  if (requested === undefined) {
    return [...allowed];
  }

  if (typeof requested !== 'string') {
    return null;
  }

  const scopes = [...new Set(requested.split(' ').filter(Boolean))];

  return scopes.length > 0 && scopes.every((scope) => allowed.includes(scope))
    ? scopes
    : null;
};
