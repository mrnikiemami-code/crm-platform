import { createHash } from 'node:crypto';

import { ASAN_ADAPTER_CONTRACT_VERSION } from 'src/domain/accounting/adapter-contract';
import { matchesAsanReadBinding, type AsanReadBinding } from 'src/domain/accounting/adapters/asan/asan-approved-transport';
import { ASAN_ENDPOINTS, buildAsanUrl } from 'src/domain/accounting/adapters/asan/asan-endpoints';
import { type AsanFetch, type AsanFetchResponse } from 'src/domain/accounting/adapters/asan/asan-http-adapter';

// T16 fixture-only transport policy. No HTTPS/fetch implementation or environment
// activation exists here. Production adapter construction does not accept a writer.
// T20 needs an independent owner decision, reviewed egress implementation and durable CAS.
export const ASAN_FIXTURE_WRITE_ROUTES = [
  ASAN_ENDPOINTS.addProduct, ASAN_ENDPOINTS.editProduct,
  ASAN_ENDPOINTS.addCustomer, ASAN_ENDPOINTS.editCustomer,
  ASAN_ENDPOINTS.registerProforma,
] as const;
export type AsanFixtureWriteRoute = (typeof ASAN_FIXTURE_WRITE_ROUTES)[number];

export type AsanFixtureWriteScope = AsanReadBinding & {
  workspaceId: string;
  remoteUserId: string;
  datasetId: string;
  generation: string;
  contractVersion: string;
};

export type AsanFixtureWriteClaim = AsanFixtureWriteScope & {
  operationId: string;
  actorId: string;
  route: AsanFixtureWriteRoute;
  method: 'POST';
  bodySha256: string;
};

export const asanFixtureBodyHash = (body: string): string =>
  createHash('sha256').update(body, 'utf8').digest('hex');

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
const keysFit = (value: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): boolean =>
  required.every((key) => Object.prototype.hasOwnProperty.call(value, key)) &&
  Object.keys(value).every((key) => required.includes(key) || optional.includes(key));
const integer = (value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): boolean =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 16_384;
const uuidV4 = (value: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

const validBody = (route: AsanFixtureWriteRoute, body: string, remoteUserId: string): boolean => {
  if (Buffer.byteLength(body, 'utf8') > 2 * 1024 * 1024) return false;
  try {
    const value = record(JSON.parse(body));
    // Reject duplicate keys, extraneous fields and noncanonical serializations.
    if (!value || JSON.stringify(value) !== body) return false;
    if (route === ASAN_ENDPOINTS.addProduct || route === ASAN_ENDPOINTS.editProduct) {
      return keysFit(value, ['ProductCode', 'ProductName', 'SellPrice'], ['ProductName2', 'SalesPrice']) &&
        integer(value.ProductCode, 1) && text(value.ProductName) && value.ProductName.trim() !== '' &&
        (value.ProductName2 === undefined || text(value.ProductName2)) &&
        integer(value.SellPrice) &&
        (value.SalesPrice === undefined
          ? route === ASAN_ENDPOINTS.addProduct
          : Array.isArray(value.SalesPrice) && value.SalesPrice.length === 2 &&
            value.SalesPrice.every((tier) => integer(tier, 0, 4294967295)));
    }
    if (route === ASAN_ENDPOINTS.addCustomer || route === ASAN_ENDPOINTS.editCustomer) {
      const fields = ['PersonMobile', 'PersonNationalCode', 'PersonAddress', 'PersonFirstTell',
        'PersonSecoundTell', 'PersonFax', 'PersonEcoCode', 'PersonPostalCode', 'PersonAccountGroup'];
      return keysFit(value, ['PersonCode', 'PersonFullName', 'PersonGender', 'UserID'], fields) &&
        integer(value.PersonCode, route === ASAN_ENDPOINTS.addCustomer ? 0 : 1, 2147483647) &&
        text(value.PersonFullName) && value.PersonFullName.trim() !== '' &&
        integer(value.PersonGender, 0, 255) && value.UserID === Number(remoteUserId) &&
        fields.every((key) => value[key] === undefined || text(value[key]));
    }
    if (route !== ASAN_ENDPOINTS.registerProforma) return false;
    return keysFit(value, ['UserID', 'CustomerID', 'FactorDate', 'Description', 'VisitorID', 'FactorNumber', 'FactorDetails']) &&
      value.UserID === Number(remoteUserId) && integer(value.CustomerID, 1, 2147483647) &&
      integer(value.FactorDate, 1) && text(value.Description) && integer(value.VisitorID, 0, 2147483647) &&
      value.FactorNumber === 0 && Array.isArray(value.FactorDetails) && value.FactorDetails.length > 0 &&
      value.FactorDetails.length <= 10_000 && value.FactorDetails.every((entry: unknown) => {
        const line = record(entry);
        return line !== null && keysFit(line, ['ProductID', 'Count', 'Price', 'StorageID'], ['Description']) &&
          integer(line.ProductID, 1, 2147483647) &&
          typeof line.Count === 'number' && Number.isFinite(line.Count) && line.Count >= 0 &&
          integer(line.Price, -Number.MAX_SAFE_INTEGER) && integer(line.StorageID, 0, 2147483647) &&
          (line.Description === undefined || text(line.Description));
      });
  } catch { return false; }
};

const sameScope = (claim: AsanFixtureWriteClaim, scope: AsanFixtureWriteScope): boolean =>
  claim.workspaceId === scope.workspaceId && scope.workspaceId !== '' &&
  claim.connectionId === scope.connectionId && claim.ipv4 === scope.ipv4 &&
  matchesAsanReadBinding(claim, scope.connectionId, scope.baseUrl) &&
  claim.remoteUserId === scope.remoteUserId && /^[1-9]\d{0,9}$/.test(scope.remoteUserId) &&
  Number(scope.remoteUserId) <= 2147483647 &&
  claim.datasetId === scope.datasetId && /^[A-Za-z0-9_-]{1,128}$/.test(scope.datasetId) &&
  claim.generation === scope.generation && uuidV4(scope.generation) &&
  claim.contractVersion === scope.contractVersion && scope.contractVersion === ASAN_ADAPTER_CONTRACT_VERSION;

export const createAsanFixtureWriteTransport = ({
  enabled = false,
  approval,
  scope,
  consumeClaim,
  fixture,
}: {
  enabled?: boolean;
  approval: Readonly<AsanFixtureWriteClaim>;
  scope: Readonly<AsanFixtureWriteScope>;
  // Must atomically compare and consume an existing durable, actor-bound claim AND
  // verify that the generation is still authorized. False/error means zero invocation.
  consumeClaim: (claim: Readonly<AsanFixtureWriteClaim>) => Promise<boolean>;
  // Deliberately has no address, headers, token or network implementation.
  fixture: (request: { route: AsanFixtureWriteRoute; body: string; operationId: string }) => Promise<AsanFetchResponse>;
}): AsanFetch => {
  const claim = Object.freeze({ ...approval });
  const destination = Object.freeze({ ...scope });
  let started = false;
  return async (input, init) => {
    if (!enabled || started || init.signal?.aborted ||
        !sameScope(claim, destination) || !claim.operationId || !claim.actorId ||
        !ASAN_FIXTURE_WRITE_ROUTES.includes(claim.route) ||
        claim.method !== 'POST' || init.method !== 'POST' ||
        input !== buildAsanUrl({ baseUrl: destination.baseUrl, path: claim.route }) ||
        typeof init.body !== 'string' || !validBody(claim.route, init.body, destination.remoteUserId) ||
        !/^[a-f0-9]{64}$/.test(claim.bodySha256) || asanFixtureBodyHash(init.body) !== claim.bodySha256) {
      throw new Error('Accounting fixture write not authorized');
    }
    // Never retry this transport, including a timeout after consuming the claim.
    started = true;
    if (await consumeClaim(claim) !== true) throw new Error('Accounting fixture claim not acquired');
    if (init.signal?.aborted) throw new Error('Accounting fixture claim consumed; outcome requires review');
    return fixture({ route: claim.route, body: init.body, operationId: claim.operationId });
  };
};
