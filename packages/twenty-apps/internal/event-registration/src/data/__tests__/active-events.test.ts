import { describe, expect, it } from 'vitest';

import { ActiveEventConfigurationError, findActiveEvent, listActiveEvents } from 'src/data/active-events';

const metadata = (fields: unknown[]) => ({
  objects: { edges: [{ node: {
    nameSingular: 'academyEvent',
    fields: {
      edges: fields.map((node) => ({ node })),
      pageInfo: { hasNextPage: false },
    },
  } }] },
});

const statusField = {
  name: 'eventStatus', label: 'وضعیت همایش', type: 'SELECT', isActive: true,
  options: [{ value: 'FAAL', label: 'فعال' }, { value: 'OTHER', label: 'غیرفعال' }],
};

const response = (nodes: unknown[], next = false, cursor: string | null = null) => ({
  academyEvents: {
    edges: nodes.map((node) => ({ node })),
    pageInfo: { hasNextPage: next, endCursor: cursor },
  },
});

describe('active academy events', () => {
  it('queries the exact metadata option, follows pagination and returns only active events', async () => {
    const queries: string[] = [];
    const result = await listActiveEvents({
      executeMetadata: async () => metadata([statusField]),
      execute: async (query) => {
        queries.push(query);
        return queries.length === 1
          ? response([{ id: 'first', name: 'الف', eventStatus: 'FAAL' }], true, 'cursor-1')
          : response([{ id: 'second', name: 'ب', eventStatus: 'FAAL' }]);
      },
    });
    expect(result.map((event) => event.id)).toEqual(['first', 'second']);
    expect(queries[0]).toContain('eventStatus: { in: ["FAAL"] }');
    expect(queries[1]).toContain('after: "cursor-1"');
  });

  it('rechecks the chosen event and rejects it when it is unavailable', async () => {
    const result = await findActiveEvent('closed-event', {
      executeMetadata: async () => metadata([statusField]),
      execute: async (query) => {
        expect(query).toContain('id: { eq: "closed-event" }');
        return response([]);
      },
    });
    expect(result).toBeNull();
  });

  it('fails closed if the active event metadata is ambiguous or missing', async () => {
    await expect(listActiveEvents({
      executeMetadata: async () => metadata([]),
      execute: async () => { throw Error('Must not read event records'); },
    })).rejects.toBeInstanceOf(ActiveEventConfigurationError);
  });
});
