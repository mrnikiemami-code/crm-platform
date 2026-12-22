import { KeyValuePairType } from 'src/engine/core-modules/key-value-pair/key-value-pair.entity';
import { DECLARED } from 'src/engine/twenty-orm/entity-permission-scope/utils/__tests__/entity-permission-scope.fixture';
import { parseEntityPermissionScopeDeclaration } from 'src/engine/twenty-orm/entity-permission-scope/utils/parse-entity-permission-scope-declaration.util';

const declaredValue =
  DECLARED.status === 'declared' ? DECLARED.declaration : undefined;

const row = (overrides: Record<string, unknown> = {}) => ({
  type: KeyValuePairType.CONFIG_VARIABLE,
  value: declaredValue as unknown,
  deletedAt: null,
  ...overrides,
});

describe('parseEntityPermissionScopeDeclaration', () => {
  it('reports a workspace without a declaration as absent', () => {
    expect(parseEntityPermissionScopeDeclaration([])).toEqual({
      status: 'absent',
    });
  });

  it('reads a valid declaration', () => {
    expect(parseEntityPermissionScopeDeclaration([row()])).toEqual({
      status: 'declared',
      declaration: declaredValue,
    });
  });

  it.each([
    ['a null value', row({ value: null })],
    [
      'a value with another version',
      row({ value: { ...declaredValue, version: 2 } }),
    ],
    [
      'a binding without its scope field',
      row({ value: { ...declaredValue, bindings: [{ state: 'active' }] } }),
    ],
    [
      'an unknown state',
      row({
        value: {
          ...declaredValue,
          anchors: [{ ...declaredValue?.anchors[0], state: 'paused' }],
        },
      }),
    ],
    ['a soft-deleted row', row({ deletedAt: new Date() })],
    [
      'a row whose type was changed',
      row({ type: KeyValuePairType.USER_VARIABLE }),
    ],
  ])('treats %s as malformed rather than absent', (_case, declarationRow) => {
    expect(parseEntityPermissionScopeDeclaration([declarationRow]).status).toBe(
      'malformed',
    );
  });

  it('treats several declaration rows as malformed', () => {
    expect(parseEntityPermissionScopeDeclaration([row(), row()]).status).toBe(
      'malformed',
    );
  });
});
