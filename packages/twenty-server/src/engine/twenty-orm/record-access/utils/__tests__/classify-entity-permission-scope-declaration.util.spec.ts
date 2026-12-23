import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type EntityPermissionScopeDeclarationCacheValue } from 'src/engine/twenty-orm/entity-permission-scope/types/entity-permission-scope-declaration.type';
import { classifyEntityPermissionScopeDeclaration } from 'src/engine/twenty-orm/record-access/utils/classify-entity-permission-scope-declaration.util';
import { buildRowAccessPolicy } from 'src/engine/twenty-orm/utils/build-row-access-policy.util';

import {
  ENVIRONMENT,
  buildSubject,
  deal,
  workspaceMember,
} from './record-access.fixture';

const declared = (
  state: 'active' | 'retired',
): EntityPermissionScopeDeclarationCacheValue => ({
  status: 'declared',
  declaration: {
    version: 1,
    registries: [
      {
        registryObjectUniversalIdentifier: 'branch-uid',
        anchorFieldUniversalIdentifier: 'branch-name-uid',
        state,
      },
    ],
    anchors: [],
    bindings: [],
    audit: [],
  },
});

const EMPTY: EntityPermissionScopeDeclarationCacheValue = {
  status: 'declared',
  declaration: {
    version: 1,
    registries: [],
    anchors: [],
    bindings: [],
    audit: [],
  },
};

const MALFORMED: EntityPermissionScopeDeclarationCacheValue = {
  status: 'malformed',
  reason: 'declaration value is not valid',
};

const policyKind = (
  entityPermissionScopeDeclaration: EntityPermissionScopeDeclarationCacheValue,
  flatObjectMetadata: FlatObjectMetadata,
) =>
  buildRowAccessPolicy({
    subject: buildSubject({}),
    environment: { ...ENVIRONMENT, entityPermissionScopeDeclaration },
    tableAlias: flatObjectMetadata.nameSingular,
    flatObjectMetadata,
    operationType: 'select',
    depth: 0,
  }).kind;

describe('classifyEntityPermissionScopeDeclaration', () => {
  it.each([
    [{ status: 'absent' } as const, 'absent'],
    [EMPTY, 'empty'],
    [declared('retired'), 'empty'],
    [declared('active'), 'active'],
    [MALFORMED, 'malformed'],
  ])('classifies %j as %s', (declaration, expected) => {
    expect(classifyEntityPermissionScopeDeclaration(declaration)).toBe(
      expected,
    );
  });
});

describe('residual entity permission scope declaration', () => {
  it('keeps native access when the declaration is absent, empty or retired', () => {
    expect(policyKind({ status: 'absent' }, deal)).toBe('open');
    expect(policyKind(EMPTY, deal)).toBe('open');
    expect(policyKind(declared('retired'), deal)).toBe('open');
  });

  it('denies ordinary custom objects while an active or malformed declaration remains', () => {
    expect(policyKind(declared('active'), deal)).toBe('denied');
    expect(policyKind(MALFORMED, deal)).toBe('denied');
  });

  it('never affects system objects', () => {
    expect(policyKind(declared('active'), workspaceMember)).toBe('open');
  });
});
