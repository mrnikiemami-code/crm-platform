import {
  type RemoteCatalogItem,
  type RemoteParty,
  type RemoteProformaObservation,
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
  | 'updateParty'
  | 'registerProforma';

export type MockFault = 'COMMIT_THEN_TIMEOUT' | 'TIMEOUT_BEFORE_COMMIT';

// Vendor-side fixture faults live in the simulated vendor's own state, never in CRM
// settings, so a production connection has no switch that can trigger them.
export type MockFaults = Partial<Record<MockFaultOperation, MockFault>>;

export type MockDurableCatalogState = {
  items: RemoteCatalogItem[];
  parties: RemoteParty[];
  nextDocumentNumber: number;
  // Only actually committed Mock documents, never reconstructed from CRM claims.
  proformas?: RemoteProformaObservation[];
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
  'registerProforma',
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

// Old Mock records did not persist document observations; absence is not proof
// that no document was registered. Keep the existing numbering counter intact.
export const MOCK_PROFORMA_REPORT_LIMIT = 100;
export const readMockProformaObservations = (value: unknown): RemoteProformaObservation[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MOCK_PROFORMA_REPORT_LIMIT) {
    throw new Error('Malformed Mock document observations');
  }
  const seen = new Set<string>();
  return value.map(entry => {
    if (!isRecord(entry) || typeof entry.externalDocumentId !== 'string' || !/^[1-9]\d*$/.test(entry.externalDocumentId) ||
        seen.has(entry.externalDocumentId) || typeof entry.customerExternalId !== 'string' || !/^[1-9]\d*$/.test(entry.customerExternalId) ||
        typeof entry.description !== 'string' || !entry.description.trim() ||
        !Array.isArray(entry.rows) || entry.rows.length < 1 || entry.rows.length > 2000) {
      throw new Error('Malformed Mock document observation');
    }
    seen.add(entry.externalDocumentId);
    const rows = entry.rows.map(row => {
      if (!isRecord(row) || typeof row.externalItemId !== 'string' || !/^[1-9]\d*$/.test(row.externalItemId) ||
          typeof row.storageId !== 'string' || !/^(0|[1-9]\d*)$/.test(row.storageId) ||
          typeof row.quantity !== 'number' || !Number.isFinite(row.quantity) ||
          typeof row.observedPrice !== 'number' || !Number.isSafeInteger(row.observedPrice)) {
        throw new Error('Malformed Mock document detail');
      }
      return { externalItemId: row.externalItemId, storageId: row.storageId, quantity: row.quantity, observedPrice: row.observedPrice };
    });
    return { externalDocumentId: entry.externalDocumentId, customerExternalId: entry.customerExternalId, description: entry.description, rows };
  });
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
    ...(stored.proformas === undefined ? {} : { proformas: readMockProformaObservations(stored.proformas) }),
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
    ...(state.proformas?.length ? { proformas: readMockProformaObservations(state.proformas) } : {}),
    ...(Object.keys(faults).length > 0 ? { faults } : {}),
  });
};
