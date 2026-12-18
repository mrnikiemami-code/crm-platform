import {
  type RemoteCatalogItem,
  type RemoteParty,
} from 'src/domain/accounting/adapter-contract';

// Workspace KV keeps Mock create/update results visible to later requests and other
// workers. Process memory alone cannot satisfy the fixture contract across invocations.
export type MockDurableCatalogClient = {
  get: (key: string) => Promise<unknown>;
  set: (key: string, value: unknown) => Promise<void>;
};

export type MockFaultOperation =
  | 'createItem'
  | 'updateItemPrices'
  | 'createParty'
  | 'updateParty';

export type MockFault = 'COMMIT_THEN_TIMEOUT' | 'TIMEOUT_BEFORE_COMMIT';

// Vendor-side fixture faults live in the simulated vendor's own state, never in CRM
// settings, so a production connection has no switch that can trigger them.
export type MockFaults = Partial<Record<MockFaultOperation, MockFault>>;

export type MockDurableCatalogState = {
  items: RemoteCatalogItem[];
  parties: RemoteParty[];
  nextDocumentNumber: number;
  faults?: MockFaults;
};

const catalogKey = (connectionId: string): string =>
  `acct-mock-catalog:v1:${connectionId}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const MOCK_FAULT_OPERATIONS: MockFaultOperation[] = [
  'createItem',
  'updateItemPrices',
  'createParty',
  'updateParty',
];

const readFaults = (value: unknown): MockFaults => {
  if (!isRecord(value)) {
    return {};
  }

  const faults: MockFaults = {};

  for (const operation of MOCK_FAULT_OPERATIONS) {
    const fault = value[operation];

    if (fault === 'COMMIT_THEN_TIMEOUT' || fault === 'TIMEOUT_BEFORE_COMMIT') {
      faults[operation] = fault;
    }
  }

  return faults;
};

const readItems = (value: unknown): RemoteCatalogItem[] | null => {
  if (!Array.isArray(value)) {
    return null;
  }

  const rows: RemoteCatalogItem[] = [];

  for (const entry of value) {
    if (!isRecord(entry)) {
      return null;
    }

    const externalItemId =
      typeof entry.externalItemId === 'string' ? entry.externalItemId : '';
    const code = typeof entry.code === 'string' ? entry.code : '';
    const name = typeof entry.name === 'string' ? entry.name : '';
    const remoteVersion =
      typeof entry.remoteVersion === 'string' ? entry.remoteVersion : '';

    if (
      externalItemId === '' ||
      code === '' ||
      name === '' ||
      remoteVersion === ''
    ) {
      return null;
    }

    rows.push({
      externalItemId,
      code,
      name,
      secondaryName:
        typeof entry.secondaryName === 'string' ? entry.secondaryName : null,
      sellPriceUnits:
        typeof entry.sellPriceUnits === 'number' ? entry.sellPriceUnits : null,
      salesPriceUnits: Array.isArray(entry.salesPriceUnits)
        ? entry.salesPriceUnits.filter(
            (unit): unit is number => typeof unit === 'number',
          )
        : [],
      stock: typeof entry.stock === 'number' ? entry.stock : null,
      remoteVersion,
      isActive: entry.isActive !== false,
    });
  }

  return rows;
};

const readParties = (value: unknown): RemoteParty[] | null => {
  if (!Array.isArray(value)) {
    return null;
  }

  const rows: RemoteParty[] = [];

  for (const entry of value) {
    if (!isRecord(entry)) {
      return null;
    }

    const externalPartyId =
      typeof entry.externalPartyId === 'string' ? entry.externalPartyId : '';
    const code = typeof entry.code === 'string' ? entry.code : '';
    const fullName = typeof entry.fullName === 'string' ? entry.fullName : '';
    const remoteVersion =
      typeof entry.remoteVersion === 'string' ? entry.remoteVersion : '';

    if (
      externalPartyId === '' ||
      code === '' ||
      fullName === '' ||
      remoteVersion === ''
    ) {
      return null;
    }

    rows.push({
      ...entry,
      externalPartyId,
      code,
      fullName,
      mobile: typeof entry.mobile === 'string' ? entry.mobile : null,
      nationalCode:
        typeof entry.nationalCode === 'string' ? entry.nationalCode : null,
      remoteVersion,
    } as RemoteParty);
  }

  return rows;
};

export const loadMockDurableCatalog = async ({
  client,
  connectionId,
}: {
  client: MockDurableCatalogClient;
  connectionId: string;
}): Promise<MockDurableCatalogState | null> => {
  const stored = await client.get(catalogKey(connectionId));

  if (!isRecord(stored)) {
    return null;
  }

  const items = readItems(stored.items);
  const parties = readParties(stored.parties);

  if (items === null || parties === null) {
    return null;
  }

  return {
    items,
    parties,
    nextDocumentNumber:
      typeof stored.nextDocumentNumber === 'number' &&
      Number.isFinite(stored.nextDocumentNumber)
        ? stored.nextDocumentNumber
        : 500,
    faults: readFaults(stored.faults),
  };
};

export const saveMockDurableCatalog = async ({
  client,
  connectionId,
  state,
}: {
  client: MockDurableCatalogClient;
  connectionId: string;
  state: MockDurableCatalogState;
}): Promise<void> => {
  const faults = readFaults(state.faults);

  await client.set(catalogKey(connectionId), {
    items: state.items,
    parties: state.parties,
    nextDocumentNumber: state.nextDocumentNumber,
    ...(Object.keys(faults).length > 0 ? { faults } : {}),
  });
};
