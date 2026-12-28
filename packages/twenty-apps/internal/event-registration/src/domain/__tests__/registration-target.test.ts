import { describe, expect, it } from 'vitest';

import { resolveRegistrationSource } from 'src/domain/registration-target';

const BASE = {
  id: 'lead-1',
  personId: 'person-1',
  name: 'سجاد قلعه',
  performedByName: null,
  personName: 'سجاد قلعه',
};

describe('resolveRegistrationSource', () => {
  it('resolves a customer from a lead without any academy event relation', () => {
    expect(resolveRegistrationSource(BASE)).toEqual({
      kind: 'RESOLVED',
      leadId: 'lead-1',
      personId: 'person-1',
      leadName: 'سجاد قلعه',
      personName: 'سجاد قلعه',
      performedByName: null,
    });
  });

  it('carries the interaction performer through to the plan input', () => {
    expect(resolveRegistrationSource({ ...BASE, performedByName: 'ساغر' })).toMatchObject({
      kind: 'RESOLVED',
      performedByName: 'ساغر',
    });
  });

  it('reports a missing source or person', () => {
    expect(resolveRegistrationSource(null)).toEqual({
      kind: 'UNRESOLVED',
      reason: 'SOURCE_NOT_FOUND',
    });
    expect(resolveRegistrationSource({ ...BASE, personId: null })).toEqual({
      kind: 'UNRESOLVED',
      reason: 'NO_PERSON_ON_LEAD',
    });
    expect(resolveRegistrationSource({ ...BASE, personId: '' })).toEqual({
      kind: 'UNRESOLVED',
      reason: 'NO_PERSON_ON_LEAD',
    });
  });
});
