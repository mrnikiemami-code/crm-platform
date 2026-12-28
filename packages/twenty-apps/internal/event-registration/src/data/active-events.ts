import { ACADEMY_EVENT_OBJECT_UNIVERSAL_IDENTIFIER } from 'src/constants/universal-identifiers';
import { toGraphqlFieldName, toGraphqlLiteral } from 'src/data/graphql-literal';

export type ActiveEvent = {
  id: string;
  name: string;
};

type Execute = (query: string) => Promise<Record<string, unknown>>;

type ActiveEventDependencies = {
  execute: Execute;
  executeMetadata: Execute;
};

type ActiveField =
  | { name: string; type: 'BOOLEAN'; value: true }
  | { name: string; type: 'SELECT'; value: string };

const PAGE_SIZE = 100;
const MAX_PAGES = 10;

export class ActiveEventConfigurationError extends Error {}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readNodes = (connection: unknown): Record<string, unknown>[] => {
  const edges = asRecord(connection)?.edges;

  if (!Array.isArray(edges)) {
    throw new Error('Unreadable connection');
  }

  return edges.map((edge) => {
    const node = asRecord(asRecord(edge)?.node);

    if (node === null) {
      throw new Error('Unreadable record');
    }

    return node;
  });
};

const normalizeLabel = (value: unknown): string =>
  typeof value === 'string'
    ? value.trim().toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    : '';

const isActiveLabel = (value: unknown): boolean =>
  ['active', 'فعال'].includes(normalizeLabel(value));

const readActiveField = (fields: Record<string, unknown>[]): ActiveField => {
  const candidates: ActiveField[] = [];

  for (const field of fields) {
    if (field.isActive !== true || typeof field.name !== 'string') {
      continue;
    }

    const name = toGraphqlFieldName(field.name);
    const normalizedName = normalizeLabel(name);
    const label = normalizeLabel(field.label);

    if (
      field.type === 'BOOLEAN' &&
      (['isactive', 'active'].includes(normalizedName) || isActiveLabel(label))
    ) {
      candidates.push({ name, type: 'BOOLEAN', value: true });
    }

    if (
      field.type === 'SELECT' &&
      (['status', 'eventstatus', 'academyeventstatus'].includes(normalizedName) ||
        ['status', 'event status', 'وضعیت', 'وضعیت همایش', 'وضعیت رویداد'].includes(label)) &&
      Array.isArray(field.options)
    ) {
      const activeOptions = field.options.map(asRecord).filter(
        (option) => option !== null &&
          (isActiveLabel(option.label) || isActiveLabel(option.value)),
      );

      const activeOption = activeOptions[0];
      if (activeOptions.length === 1 && typeof activeOption?.value === 'string' && activeOption.value.length > 0) {
        candidates.push({ name, type: 'SELECT', value: activeOption.value });
      }
    }
  }

  // Never guess a machine status or silently offer every event.
  if (candidates.length !== 1) {
    throw new ActiveEventConfigurationError('Active academy event field is missing or ambiguous');
  }

  return candidates[0];
};

const loadActiveField = async (executeMetadata: Execute): Promise<ActiveField> => {
  const data = await executeMetadata(
    `query RegistrationEventMetadata { objects(paging: { first: 2 }, filter: { universalIdentifier: { eq: ${toGraphqlLiteral(ACADEMY_EVENT_OBJECT_UNIVERSAL_IDENTIFIER)} } }) { edges { node { nameSingular fields(paging: { first: 100 }) { edges { node { name label type isActive options } } pageInfo { hasNextPage } } } } } }`,
  );
  const objects = readNodes(data.objects);
  const object = objects[0];
  const fields = asRecord(object?.fields);

  if (
    objects.length !== 1 ||
    object?.nameSingular !== 'academyEvent' ||
    asRecord(fields?.pageInfo)?.hasNextPage !== false
  ) {
    throw new ActiveEventConfigurationError('Academy event metadata is unavailable or incomplete');
  }

  return readActiveField(readNodes(fields));
};

const buildActiveEventsQuery = (
  field: ActiveField,
  after: string | null,
  eventId: string | null,
): string => {
  const fieldFilter =
    field.type === 'BOOLEAN' ? '{ eq: true }' : `{ in: [${toGraphqlLiteral(field.value)}] }`;
  const idFilter = eventId === null ? '' : `id: { eq: ${toGraphqlLiteral(eventId)} }, `;
  const cursor = after === null ? '' : `, after: ${toGraphqlLiteral(after)}`;

  return `query ActiveAcademyEvents { academyEvents(first: ${eventId === null ? PAGE_SIZE : 1}${cursor}, filter: { ${idFilter}${field.name}: ${fieldFilter} }) { edges { node { id name ${field.name} } } pageInfo { hasNextPage endCursor } } }`;
};

const readEvents = (connection: unknown, field: ActiveField): ActiveEvent[] =>
  readNodes(connection).map((node) => {
    if (
      typeof node.id !== 'string' || !node.id ||
      node[field.name] !== field.value
    ) {
      throw new Error('Unreadable or inactive academy event');
    }

    return { id: node.id, name: typeof node.name === 'string' && node.name.trim() ? node.name : node.id };
  });

export const listActiveEvents = async (
  dependencies: ActiveEventDependencies,
): Promise<ActiveEvent[]> => {
  const field = await loadActiveField(dependencies.executeMetadata);
  const events = new Map<string, ActiveEvent>();
  let after: string | null = null;

  for (let page = 0; page < MAX_PAGES; page++) {
    const response = await dependencies.execute(buildActiveEventsQuery(field, after, null));
    const connection = asRecord(response.academyEvents);

    for (const event of readEvents(connection, field)) {
      events.set(event.id, event);
    }

    const pageInfo = asRecord(connection?.pageInfo);
    if (pageInfo?.hasNextPage === false) {
      return [...events.values()].sort((a, b) => a.name.localeCompare(b.name, 'fa'));
    }

    const cursor = pageInfo?.endCursor;
    if (pageInfo?.hasNextPage !== true || typeof cursor !== 'string' || !cursor || cursor === after) {
      throw new Error('Unreadable academy event pagination');
    }
    after = cursor;
  }

  throw new Error('Active event list exceeded the supported size');
};

export const findActiveEvent = async (
  eventId: string,
  dependencies: ActiveEventDependencies,
): Promise<ActiveEvent | null> => {
  const field = await loadActiveField(dependencies.executeMetadata);
  const response = await dependencies.execute(buildActiveEventsQuery(field, null, eventId));
  const events = readEvents(response.academyEvents, field);

  return events.find((event) => event.id === eventId) ?? null;
};
