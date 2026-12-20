import { describe, expect, it, vi } from 'vitest';

import { MockAccountingAdapter } from 'src/domain/accounting/adapters/mock/mock-adapter';
import { type ConnectionSettings } from 'src/domain/accounting/adapter-contract';
import { hashQuotationRevision, type QuotationRevisionSnapshot } from 'src/domain/quotation/revision';
import { previewQuotationExport } from 'src/services/accounting-outbound.service';

const CONN_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CONN_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SELLER_1 = '11111111-1111-4111-8111-111111111111';
const ROW_1 = 'e1111111-1111-4111-8111-111111111111';

const baseSettings = (): ConnectionSettings => ({
  baseUrl: 'https://mock.local',
  remoteUserId: '1',
  defaultStorageId: '0',
  moneyUnit: 'RIAL',
  transportApproved: true,
  specialCodes: { discount: true, duty: true, tax: true },
  taxPolicyMappings: { IR_VAT_9: '64' },
  financial: {
    baseCurrency: 'IRR',
    currencyMappings: { IRR: 'IRR' },
    conversionRate: '',
    mockProfile: 'SIMPLE',
  },
});

const SEALED_REPRESENTATIVE = {
  id: '33333333-3333-4333-8333-333333333333',
  name: 'مریم کریمی',
  accountingCode: '512',
  connectionId: CONN_A,
};

const buildSealedSnapshot = (
  withSeller: boolean,
  withRepresentative = false,
): QuotationRevisionSnapshot => ({
  schemaVersion: 2,
  revisionNumber: 2,
  quotationId: 'q-1',
  quotationNumber: 'QT-1405-000100',
  version: 2,
  issuedAt: '2026-12-19T08:00:00.000Z',
  currencyCode: 'IRR',
  taxPolicy: 'IR_VAT_9',
  taxRateBasisPoints: '900',
  dutyRateBasisPoints: '0',
  paymentTerms: '۳۰ روز',
  customerRef: 'company-1',
  customerSnapshot: {
    id: 'company-1',
    kind: 'COMPANY',
    name: 'شرکت آزمون',
    nationalCode: null,
    economicCode: null,
    registrationNumber: null,
    accountingCode: null,
    customerCode: null,
    mobile: null,
    phone: null,
    secondPhone: null,
    fax: null,
    email: null,
    address: {
      street1: null,
      street2: null,
      city: null,
      state: null,
      postcode: null,
      country: null,
    },
  },
  issuerSnapshot: {
    legalName: 'شرکت صادرکننده رسمی',
    nationalId: '10101234567',
    economicCode: '411123456789',
    address: 'تهران',
    phone: '02188001122',
  },
  ...(withSeller
    ? {
        visitorName: 'رضا رضایی',
        sellerSnapshot: {
          workspaceMemberId: SELLER_1,
          name: 'رضا رضایی',
        },
      }
    : {}),
  ...(withRepresentative
    ? {
        visitorName: SEALED_REPRESENTATIVE.name,
        salesRepresentativeSnapshot: SEALED_REPRESENTATIVE,
      }
    : {}),
  lines: [
    {
      lineId: 'line-1',
      itemId: 'item-1',
      description: 'کالای ۱',
      unit: 'عدد',
      unitRecordId: 'unit-1',
      unitCode: 'UNIT_1',
      unitAccountingCode: '001',
      quantityScaled: '1000000',
      unitPriceMicros: '1000000000000',
      grossMicros: '1000000000000',
      discountMicros: '0',
      documentDiscountMicros: '0',
      taxMicros: '90000000000',
      totalMicros: '1090000000000',
    },
  ],
  totals: {
    grossMicros: '1000000000000',
    discountMicros: '0',
    lineDiscountMicros: '0',
    documentDiscountMicros: '0',
    netMicros: '1000000000000',
    taxMicros: '90000000000',
    dutyMicros: '0',
    roundingMicros: '0',
    totalMicros: '1090000000000',
  },
});

const buildExecute = (
  connectionId: string,
  withSeller: boolean,
  withRepresentative = false,
) => {
  const seal = buildSealedSnapshot(withSeller, withRepresentative);
  const hash = hashQuotationRevision(seal);

  return vi.fn(async (query: string) => {
    if (query.includes('QuotationForAccounting')) {
      return {
        quotation: {
          id: 'q-1',
          name: 'پیش‌فاکتور ۱۰۰',
          status: 'READY_TO_SEND',
          version: 2,
          currencyCode: 'IRR',
          sellerWorkspaceMemberId: withSeller ? SELLER_1 : null,
          person: null,
          company: { id: 'company-1' },
        },
        quotationLines: {
          edges: [{ node: { id: 'line-1', item: { id: 'item-1' } } }],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      };
    }

    if (query.includes('QuotationRevisionForAccounting')) {
      return {
        quotationRevisions: {
          edges: [
            {
              node: {
                id: 'rev-1',
                version: 2,
                snapshotJson: JSON.stringify(seal),
                snapshotHash: hash,
              },
            },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      };
    }

    if (query.includes('accountingItemLinks')) {
      return {
        accountingItemLinks: {
          edges: [
            {
              node: {
                id: 'il-1',
                connection: { id: connectionId },
                externalItemId: '1001',
                remoteVersion: 'v1',
                syncStatus: 'LINKED',
                item: { id: 'item-1' },
              },
            },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      };
    }

    if (query.includes('accountingPartyLinks')) {
      return {
        accountingPartyLinks: {
          edges: [
            {
              node: {
                id: 'pl-1',
                connection: { id: connectionId },
                partyType: 'COMPANY',
                externalPartyId: '101',
                internalPartyId: 'company-1',
                remoteVersion: 'v1',
                syncStatus: 'LINKED',
              },
            },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      };
    }

    return {
      accountingSyncOperations: {
        edges: [],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    };
  });
};

describe('T11 destination-specific workspaceMember -> VisitorID export prerequisite', () => {
  const adapter = new MockAccountingAdapter();
  const flags = {
    outboundEnabled: true,
    documentExportEnabled: true,
    maxAttempts: 3,
    reconciled: false,
  };

  it('exports with VisitorID = 0 when quotation has no sellerWorkspaceMemberId', async () => {
    const preview = await previewQuotationExport(
      {
        connectionId: CONN_A,
        quotationId: 'q-1',
        adapter,
        settings: baseSettings(),
        flags,
        destinationBinding: {
          adapterVersion: adapter.contractVersion,
          datasetBindingId: null,
          rawVisitorMappings: null,
        },
      },
      { execute: buildExecute(CONN_A, false) },
    );

    expect(preview).toMatchObject({
      ok: true,
      value: {
        decision: { kind: 'READY' },
        documentPreview: {
          document: { VisitorID: 0 },
        },
      },
    });
  });

  it('resolves mapped positive VisitorID for active destination and fails closed when missing, stale, or cross-destination', async () => {
    const execute = buildExecute(CONN_A, true);

    const missing = await previewQuotationExport(
      {
        connectionId: CONN_A,
        quotationId: 'q-1',
        adapter,
        settings: baseSettings(),
        flags,
        destinationBinding: {
          adapterVersion: adapter.contractVersion,
          datasetBindingId: null,
          rawVisitorMappings: null,
        },
      },
      { execute },
    );
    expect(missing).toMatchObject({
      ok: true,
      value: {
        decision: { kind: 'BLOCKED', code: 'SELLER_MAPPING_REQUIRED' },
      },
    });

    const mapped = await previewQuotationExport(
      {
        connectionId: CONN_A,
        quotationId: 'q-1',
        adapter,
        settings: baseSettings(),
        flags,
        destinationBinding: {
          adapterVersion: adapter.contractVersion,
          datasetBindingId: null,
          rawVisitorMappings: {
            connectionId: CONN_A,
            adapterVersion: adapter.contractVersion,
            datasetBindingId: null,
            entries: [
              { id: ROW_1, workspaceMemberId: SELLER_1, visitorId: '407' },
            ],
          },
        },
      },
      { execute },
    );
    expect(mapped).toMatchObject({
      ok: true,
      value: {
        decision: { kind: 'READY' },
        documentPreview: {
          document: { VisitorID: 407 },
          checks: expect.arrayContaining([
            { code: 'SELLER_VISITOR_MAPPED', ok: true },
          ]),
        },
      },
    });

    const crossDest = await previewQuotationExport(
      {
        connectionId: CONN_B,
        quotationId: 'q-1',
        adapter,
        settings: baseSettings(),
        flags,
        destinationBinding: {
          adapterVersion: adapter.contractVersion,
          datasetBindingId: null,
          rawVisitorMappings: {
            connectionId: CONN_A,
            adapterVersion: adapter.contractVersion,
            datasetBindingId: null,
            entries: [
              { id: ROW_1, workspaceMemberId: SELLER_1, visitorId: '407' },
            ],
          },
        },
      },
      { execute: buildExecute(CONN_B, true) },
    );
    expect(crossDest).toMatchObject({
      ok: true,
      value: {
        decision: {
          kind: 'BLOCKED',
          code: 'SELLER_MAPPING_CROSS_DESTINATION',
        },
      },
    });

    const stale = await previewQuotationExport(
      {
        connectionId: CONN_A,
        quotationId: 'q-1',
        adapter,
        settings: baseSettings(),
        flags,
        destinationBinding: {
          adapterVersion: adapter.contractVersion,
          datasetBindingId: 'DATASET_NEW',
          rawVisitorMappings: {
            connectionId: CONN_A,
            adapterVersion: adapter.contractVersion,
            datasetBindingId: 'DATASET_OLD',
            entries: [
              { id: ROW_1, workspaceMemberId: SELLER_1, visitorId: '407' },
            ],
          },
        },
      },
      { execute },
    );
    expect(stale).toMatchObject({
      ok: true,
      value: {
        decision: { kind: 'BLOCKED', code: 'SELLER_MAPPING_STALE' },
      },
    });
  });

  it('exports the sealed sales representative code as VisitorID only on its own connection', async () => {
    const binding = {
      adapterVersion: adapter.contractVersion,
      datasetBindingId: null,
      rawVisitorMappings: null,
    };
    const sameConnection = await previewQuotationExport(
      { connectionId: CONN_A, quotationId: 'q-1', adapter, settings: baseSettings(), flags, destinationBinding: binding },
      { execute: buildExecute(CONN_A, false, true) },
    );

    expect(sameConnection).toMatchObject({
      ok: true,
      value: {
        decision: { kind: 'READY' },
        documentPreview: { document: { VisitorID: 512 } },
      },
    });

    const otherConnection = await previewQuotationExport(
      { connectionId: CONN_B, quotationId: 'q-1', adapter, settings: baseSettings(), flags, destinationBinding: binding },
      { execute: buildExecute(CONN_B, false, true) },
    );

    expect(otherConnection).toMatchObject({
      ok: true,
      value: {
        decision: { kind: 'BLOCKED', code: 'SALES_REP_CONNECTION_MISMATCH' },
      },
    });
  });
});
