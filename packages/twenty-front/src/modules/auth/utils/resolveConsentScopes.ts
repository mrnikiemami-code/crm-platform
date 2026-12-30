// Send exactly what the user sees, including when the client omitted scope.
// Never fall back to the full registration for malformed requests.
export const resolveConsentScopes = (
  parameters: URLSearchParams,
  registered: readonly string[],
): string[] | null => {
  const values = parameters.getAll('scope');

  if (values.length > 1) {
    return null;
  }

  const requested =
    values.length === 0 ? registered : values[0].split(' ').filter(Boolean);

  if (
    !requested.length ||
    requested.some((scope) => !registered.includes(scope))
  ) {
    return null;
  }

  return [...new Set(requested)];
};
