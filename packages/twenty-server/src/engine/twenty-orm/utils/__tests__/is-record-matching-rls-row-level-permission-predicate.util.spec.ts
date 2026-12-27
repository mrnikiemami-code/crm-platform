import {
  FieldMetadataType,
  MetadataReadability,
  MetadataWritability,
  ObjectOpenRecordIn,
  RelationType,
  type ObjectRecord,
} from 'twenty-shared/types';

import { type FlatEntityMaps } from 'src/engine/metadata-modules/flat-entity/types/flat-entity-maps.type';
import { type FlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/flat-field-metadata.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { UNSATISFIABLE_RECORD_FILTER } from 'src/engine/twenty-orm/constants/unsatisfiable-record-filter.constant';
import {
  createRecordMatcher,
  isRecordMatchingRLSRowLevelPermissionPredicate as matchIndependentPredicate,
} from 'src/engine/twenty-orm/utils/independent-record-access/is-record-matching-rls-row-level-permission-predicate.util';
import { isRecordMatchingRLSRowLevelPermissionPredicate as matchNativePredicate } from 'src/engine/twenty-orm/utils/is-record-matching-rls-row-level-permission-predicate.util';

const implementations = [
  ['native', matchNativePredicate, true],
  ['independent', matchIndependentPredicate, false],
] as const;

const verifyPredicate = (
  _: string,
  isRecordMatchingRLSRowLevelPermissionPredicate: typeof matchIndependentPredicate,
  matchesPartialAddress: boolean,
) => {
  const createMockFlatObjectMetadata = (
    fieldIds: string[],
  ): FlatObjectMetadata => ({
    id: 'test-object-id',
    nameSingular: 'test',
    namePlural: 'tests',
    labelSingular: 'Test',
    labelPlural: 'Tests',
    icon: 'IconTest',
    color: null,
    targetTableName: 'test',
    isRemote: false,
    isActive: true,
    isSystem: false,
    isAuditLogged: false,
    isSearchable: false,
    workspaceId: 'test-workspace-id',
    universalIdentifier: 'test-object-id',
    indexMetadataIds: [],
    searchFieldMetadataIds: [],
    navigationMenuItemIds: [],
    commandMenuItemIds: [],
    objectPermissionIds: [],
    fieldPermissionIds: [],
    fieldIds,
    viewIds: [],
    pageLayoutIds: [],
    applicationId: 'test-application-id',
    isLabelSyncedWithName: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    shortcut: null,
    description: null,
    overrides: null,
    isUIEditable: true,
    isUICreatable: true,
    writability: MetadataWritability.OPEN,
    readability: MetadataReadability.OPEN,
    readabilityParentFieldUniversalIdentifiers: null,
    openRecordIn: ObjectOpenRecordIn.USER_CHOICE,
    labelIdentifierFieldMetadataId: null,
    imageIdentifierFieldMetadataId: null,
    duplicateCriteria: null,
    applicationUniversalIdentifier: 'test-application-id',
    fieldUniversalIdentifiers: fieldIds,
    objectPermissionUniversalIdentifiers: [],
    fieldPermissionUniversalIdentifiers: [],
    viewUniversalIdentifiers: [],
    pageLayoutUniversalIdentifiers: [],
    indexMetadataUniversalIdentifiers: [],
    searchFieldMetadataUniversalIdentifiers: [],
    navigationMenuItemUniversalIdentifiers: [],
    commandMenuItemUniversalIdentifiers: [],
    labelIdentifierFieldMetadataUniversalIdentifier: null,
    imageIdentifierFieldMetadataUniversalIdentifier: null,
  });

  const createMockFlatFieldMetadata = (
    id: string,
    name: string,
    type: FieldMetadataType,
    settings?: Record<string, unknown>,
  ): FlatFieldMetadata =>
    ({
      id,
      name,
      type,
      label: name,
      objectMetadataId: 'test-object-id',
      isLabelSyncedWithName: true,
      isNullable: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      universalIdentifier: id,
      viewFieldIds: [],
      viewFilterIds: [],
      kanbanAggregateOperationViewIds: [],
      calendarViewIds: [],
      mainGroupByFieldMetadataViewIds: [],
      applicationId: null,
      settings,
    }) as unknown as FlatFieldMetadata;

  const buildFlatFieldMetadataMaps = (
    fields: FlatFieldMetadata[],
  ): FlatEntityMaps<FlatFieldMetadata> => ({
    byUniversalIdentifier: fields.reduce(
      (accumulator, field) => {
        accumulator[field.universalIdentifier] = field;

        return accumulator;
      },
      {} as Record<string, FlatFieldMetadata>,
    ),
    universalIdentifierById: fields.reduce(
      (accumulator, field) => {
        accumulator[field.id] = field.universalIdentifier;

        return accumulator;
      },
      {} as Record<string, string>,
    ),
    universalIdentifiersByApplicationId: {},
  });

  const fieldMetadata = [
    createMockFlatFieldMetadata(
      'search-vector-id',
      'searchVector',
      FieldMetadataType.TS_VECTOR,
    ),
    createMockFlatFieldMetadata('price-id', 'price', FieldMetadataType.NUMERIC),
    createMockFlatFieldMetadata(
      'deadline-id',
      'deadline',
      FieldMetadataType.DATE_TIME,
    ),
    createMockFlatFieldMetadata(
      'job-title-id',
      'jobTitle',
      FieldMetadataType.TEXT,
    ),
    createMockFlatFieldMetadata('name-id', 'name', FieldMetadataType.FULL_NAME),
    createMockFlatFieldMetadata(
      'address-id',
      'address',
      FieldMetadataType.ADDRESS,
    ),
    createMockFlatFieldMetadata(
      'company-id',
      'company',
      FieldMetadataType.RELATION,
      {
        joinColumnName: 'companyId',
        relationType: RelationType.MANY_TO_ONE,
      },
    ),
  ];

  const flatObjectMetadata = createMockFlatObjectMetadata(
    fieldMetadata.map((field) => field.id),
  );
  const flatFieldMetadataMaps = buildFlatFieldMetadataMaps(fieldMetadata);

  const baseRecord: ObjectRecord = {
    jobTitle: 'Engineer',
    name: {
      firstName: 'Jane',
      lastName: 'Doe',
    },
    address: {
      addressStreet1: 'Main Street',
      addressCity: 'Paris',
    },
    companyId: 'company-1',
    deletedAt: null,
    id: 'record-1',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as ObjectRecord;

  it('returns true for an empty filter on non-deleted record', () => {
    const result = isRecordMatchingRLSRowLevelPermissionPredicate({
      record: baseRecord,
      filter: {},
      flatObjectMetadata,
      flatFieldMetadataMaps,
    });

    expect(result).toBe(true);
  });

  it('never matches the unsatisfiable filter', () => {
    const result = isRecordMatchingRLSRowLevelPermissionPredicate({
      record: baseRecord,
      filter: UNSATISFIABLE_RECORD_FILTER,
      flatObjectMetadata,
      flatFieldMetadataMaps,
    });

    expect(result).toBe(false);
  });

  it('returns false for deleted records without deletedAt filter', () => {
    const result = isRecordMatchingRLSRowLevelPermissionPredicate({
      record: { ...baseRecord, deletedAt: new Date().toISOString() },
      filter: {
        jobTitle: {
          eq: 'Engineer',
        },
      },
      flatObjectMetadata,
      flatFieldMetadataMaps,
    });

    expect(result).toBe(false);
  });

  it('treats multiple filter keys as an implicit and', () => {
    const result = isRecordMatchingRLSRowLevelPermissionPredicate({
      record: baseRecord,
      filter: {
        jobTitle: {
          eq: 'Engineer',
        },
        name: {
          firstName: {
            eq: 'Jane',
          },
        },
      },
      flatObjectMetadata,
      flatFieldMetadataMaps,
    });

    expect(result).toBe(true);
  });

  it('treats "or" with object as an "and"', () => {
    const matchingResult = isRecordMatchingRLSRowLevelPermissionPredicate({
      record: baseRecord,
      filter: {
        or: {
          jobTitle: {
            eq: 'Engineer',
          },
          name: {
            lastName: {
              eq: 'Doe',
            },
          },
        },
      },
      flatObjectMetadata,
      flatFieldMetadataMaps,
    });

    const nonMatchingResult = isRecordMatchingRLSRowLevelPermissionPredicate({
      record: {
        ...baseRecord,
        name: {
          ...baseRecord.name,
          lastName: 'Smith',
        },
      },
      filter: {
        or: {
          jobTitle: {
            eq: 'Engineer',
          },
          name: {
            lastName: {
              eq: 'Doe',
            },
          },
        },
      },
      flatObjectMetadata,
      flatFieldMetadataMaps,
    });

    expect(matchingResult).toBe(true);
    expect(nonMatchingResult).toBe(false);
  });

  it('supports "not" filter negation', () => {
    const result = isRecordMatchingRLSRowLevelPermissionPredicate({
      record: baseRecord,
      filter: {
        not: {
          jobTitle: {
            eq: 'Engineer',
          },
        },
      },
      flatObjectMetadata,
      flatFieldMetadataMaps,
    });

    expect(result).toBe(false);
  });

  it('evaluates a composite with one matching and one nonmatching subfield', () => {
    const result = isRecordMatchingRLSRowLevelPermissionPredicate({
      record: baseRecord,
      filter: {
        address: {
          addressStreet1: {
            eq: 'Main Street',
          },
          addressCity: {
            eq: 'London',
          },
        },
      },
      flatObjectMetadata,
      flatFieldMetadataMaps,
    });

    expect(result).toBe(matchesPartialAddress);
  });

  it('supports relation join column filters', () => {
    const result = isRecordMatchingRLSRowLevelPermissionPredicate({
      record: baseRecord,
      filter: {
        companyId: {
          eq: 'company-1',
        },
      },
      flatObjectMetadata,
      flatFieldMetadataMaps,
    });

    expect(result).toBe(true);
  });

  it('matches "is not empty" on a relation field by its related record id', () => {
    expect(
      isRecordMatchingRLSRowLevelPermissionPredicate({
        record: { ...baseRecord, company: { id: 'company-1' } } as ObjectRecord,
        filter: { company: { is: 'NOT_NULL' } },
        flatObjectMetadata,
        flatFieldMetadataMaps,
      }),
    ).toBe(true);

    expect(
      isRecordMatchingRLSRowLevelPermissionPredicate({
        record: { ...baseRecord, company: null } as ObjectRecord,
        filter: { company: { is: 'NOT_NULL' } },
        flatObjectMetadata,
        flatFieldMetadataMaps,
      }),
    ).toBe(false);
  });

  it('matches "is empty" on a relation field by its related record id', () => {
    expect(
      isRecordMatchingRLSRowLevelPermissionPredicate({
        record: { ...baseRecord, company: null } as ObjectRecord,
        filter: { company: { is: 'NULL' } },
        flatObjectMetadata,
        flatFieldMetadataMaps,
      }),
    ).toBe(true);

    expect(
      isRecordMatchingRLSRowLevelPermissionPredicate({
        record: { ...baseRecord, company: { id: 'company-1' } } as ObjectRecord,
        filter: { company: { is: 'NULL' } },
        flatObjectMetadata,
        flatFieldMetadataMaps,
      }),
    ).toBe(false);
  });

  if (!matchesPartialAddress) {
    it('preserves decimal precision, sign, exponent and IN membership', () => {
      const price = '12345678901234567890.000000000000000001';

      expect(
        matchIndependentPredicate({
          record: { ...baseRecord, price },
          filter: {
            price: {
              gt: '12345678901234567890',
              lt: '12345678901234567890.000000000000000002',
              in: ['12345678901234567890000000000000000001e-18'],
            },
          },
          flatObjectMetadata,
          flatFieldMetadataMaps,
        }),
      ).toBe(true);
      expect(
        matchIndependentPredicate({
          record: { ...baseRecord, price: '-0.100000000000000001' },
          filter: { price: { eq: '-0.1' } },
          flatObjectMetadata,
          flatFieldMetadataMaps,
        }),
      ).toBe(false);
    });

    it('uses the half-open millisecond timestamp window but exact IN', () => {
      const start = '2026-01-01T00:00:00.000900Z';
      const deadline = '2026-01-01T03:30:00.001899+03:30';

      expect(
        matchIndependentPredicate({
          record: { ...baseRecord, deadline },
          filter: {
            and: [
              { deadline: { eq: start, lte: start } },
              { not: { deadline: { in: [start] } } },
            ],
          },
          flatObjectMetadata,
          flatFieldMetadataMaps,
        }),
      ).toBe(true);
      expect(
        matchIndependentPredicate({
          record: { ...baseRecord, deadline: '2026-01-01T00:00:00.001900Z' },
          filter: { deadline: { gt: start, neq: start } },
          flatObjectMetadata,
          flatFieldMetadataMaps,
        }),
      ).toBe(true);
    });

    it('does not grant access when negating a comparison against SQL NULL', () => {
      expect(
        isRecordMatchingRLSRowLevelPermissionPredicate({
          record: { ...baseRecord, jobTitle: null },
          filter: { not: { jobTitle: { eq: 'Engineer' } } },
          flatObjectMetadata,
          flatFieldMetadataMaps,
        }),
      ).toBe(false);
    });

    it('compares the physical composite column before presentation defaults', () => {
      expect(
        isRecordMatchingRLSRowLevelPermissionPredicate({
          record: { ...baseRecord, addressAddressCity: null },
          filter: { not: { address: { addressCity: { eq: 'London' } } } },
          flatObjectMetadata,
          flatFieldMetadataMaps,
        }),
      ).toBe(false);
    });

    it('denies a vector write even when the generated column is absent', () => {
      expect(() =>
        matchIndependentPredicate({
          record: baseRecord,
          filter: { searchVector: { search: 'Engineer' } },
          flatObjectMetadata,
          flatFieldMetadataMaps,
        }),
      ).toThrow(expect.objectContaining({ code: 'RLS_VALIDATION_FAILED' }));
    });

    it('rejects unsupported vector search even under NOT or a matching OR', () => {
      const search = { searchVector: { search: 'Engineer' } };

      const filters: Parameters<
        typeof matchIndependentPredicate
      >[0]['filter'][] = [
        search,
        { not: search },
        { or: [{ jobTitle: { eq: 'Engineer' } }, search] },
      ];

      for (const filter of filters) {
        expect(() =>
          matchIndependentPredicate({
            record: { ...baseRecord, searchVector: 'Engineer' },
            filter,
            flatObjectMetadata,
            flatFieldMetadataMaps,
          }),
        ).toThrow('Cannot evaluate row level permission operator "search"');
      }
    });

    it('reuses batch field lookups without reusing record decisions', () => {
      let reads = 0;
      const maps = buildFlatFieldMetadataMaps(fieldMetadata);

      const match = createRecordMatcher({
        filter: { jobTitle: { eq: 'Engineer' } },
        flatObjectMetadata,
        flatFieldMetadataMaps: {
          ...maps,
          get byUniversalIdentifier() {
            reads++;

            return maps.byUniversalIdentifier;
          },
        },
      });

      expect(match(baseRecord)).toBe(true);

      const firstReads = reads;

      expect(firstReads).toBeGreaterThan(0);
      for (let index = 1; index < 100; index++) {
        const allowed = index % 2 === 0;

        expect(
          match({ ...baseRecord, jobTitle: allowed ? 'Engineer' : 'Other' }),
        ).toBe(allowed);
      }

      expect(reads).toBe(firstReads);
    });

    it('distinguishes incomplete write values from explicit SQL NULL', () => {
      const check = (
        record: Record<string, unknown>,
        filter: Parameters<typeof matchIndependentPredicate>[0]['filter'],
      ) =>
        matchIndependentPredicate({
          record,
          filter,
          flatObjectMetadata,
          flatFieldMetadataMaps,
        });

      const missing = 'Final row level permission value is missing';
      const city = { address: { addressCity: { is: 'NULL' } } } as const;

      expect(() =>
        check({ jobTitle: undefined }, { jobTitle: { is: 'NULL' } }),
      ).toThrow(missing);
      expect(() => check({ company: {} }, { company: { is: 'NULL' } })).toThrow(
        missing,
      );
      expect(() => check({ addressAddressCity: undefined }, city)).toThrow(
        missing,
      );
      expect(() =>
        check({ address: { addressCity: undefined } }, city),
      ).toThrow(missing);

      expect(check({ jobTitle: null }, { jobTitle: { is: 'NULL' } })).toBe(
        true,
      );
      expect(check({ addressAddressCity: null }, city)).toBe(true);
      expect(check({ address: { addressCity: null } }, city)).toBe(true);
    });

    it('does not interpret an omitted write column as a known SQL NULL', () => {
      expect(() =>
        isRecordMatchingRLSRowLevelPermissionPredicate({
          record: { deletedAt: null },
          filter: { jobTitle: { is: 'NULL' } },
          flatObjectMetadata,
          flatFieldMetadataMaps,
        }),
      ).toThrow('Final row level permission value is missing');
    });

    it.each([
      ['Engineer', 'Engineer', true],
      ['Engineer', 'Eng%', true],
      ['Engineer', '%eer', true],
      ['Engineer', '%gin%', true],
      ['Engineer', 'Eng%er', true],
      ['Engineer', '%Eng', false],
      ['Engineer', 'E%%e_r', true],
      ['a_b%', 'a\\_b\\%', true],
      ['axb%', 'a\\_b\\%', false],
      ['😀', '_', true],
      ['😀', '__', false],
      ['', '%', true],
      ['', '_', false],
    ] as const)('matches %s against LIKE %s', (value, pattern, expected) => {
      expect(
        isRecordMatchingRLSRowLevelPermissionPredicate({
          record: { ...baseRecord, jobTitle: value },
          filter: { jobTitle: { like: pattern } },
          flatObjectMetadata,
          flatFieldMetadataMaps,
        }),
      ).toBe(expected);
    });

    it('rejects a dangling LIKE escape', () => {
      expect(() =>
        isRecordMatchingRLSRowLevelPermissionPredicate({
          record: baseRecord,
          filter: { jobTitle: { like: 'Engineer\\' } },
          flatObjectMetadata,
          flatFieldMetadataMaps,
        }),
      ).toThrow('Invalid trailing escape');
    });

    it('applies SQL LIKE wildcards to the complete value', () => {
      expect(
        isRecordMatchingRLSRowLevelPermissionPredicate({
          record: baseRecord,
          filter: { jobTitle: { ilike: 'e_g%r' } },
          flatObjectMetadata,
          flatFieldMetadataMaps,
        }),
      ).toBe(true);
    });
  }
};

describe.each(implementations)('%s RLS record evaluator', verifyPredicate);
