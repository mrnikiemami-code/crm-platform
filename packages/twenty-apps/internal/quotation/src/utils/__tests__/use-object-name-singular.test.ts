import { describe, expect, it } from 'vitest';

import { readObjectNameSingular } from 'src/utils/use-object-name-singular';

describe('readObjectNameSingular', () => {
  it('returns the object the host opened the component from', () => {
    expect(
      readObjectNameSingular({ objectNameSingular: 'person', recordId: 'a' }),
    ).toBe('person');
    expect(readObjectNameSingular({ objectNameSingular: 'company' })).toBe(
      'company',
    );
  });

  it('treats a missing or empty object as no record context', () => {
    expect(readObjectNameSingular({})).toBeNull();
    expect(readObjectNameSingular({ objectNameSingular: '  ' })).toBeNull();
    expect(readObjectNameSingular({ objectNameSingular: 42 })).toBeNull();
    expect(readObjectNameSingular(null)).toBeNull();
    expect(readObjectNameSingular(undefined)).toBeNull();
  });
});
