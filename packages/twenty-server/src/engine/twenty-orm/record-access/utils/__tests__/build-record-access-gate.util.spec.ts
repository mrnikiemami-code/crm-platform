import { isDefined } from 'twenty-shared/utils';

import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type OperationType } from 'src/engine/twenty-orm/repository/permissions.utils';
import {
  type RowAccessPolicy,
  type RowAccessPolicyEnvironment,
  type RowAccessPolicySubject,
} from 'src/engine/twenty-orm/types/row-access-policy.type';
import {
  buildRecordAccessGate,
  createRecordAccessEvaluation,
} from 'src/engine/twenty-orm/record-access/utils/build-record-access-gate.util';
import { compileRecordAccessRuleSet } from 'src/engine/twenty-orm/record-access/utils/compile-record-access-path.util';
import { buildRowAccessPolicy } from 'src/engine/twenty-orm/utils/build-row-access-policy.util';

import {
  BRANCH_RULE,
  COMPANY_RULE,
  ENVIRONMENT,
  ME,
  OWNER_RULE,
  COMPANY_OWNER_RULE,
  CUSTOMER_OWNER_RULE,
  PLAIN_COMPANY_OWNER_RULE,
  customer,
  plainCompany,
  attachment,
  buildSubject,
  company,
  deal,
  path,
  readPolicy,
} from './record-access.fixture';

const build = (
  subject: RowAccessPolicySubject,
  flatObjectMetadata: FlatObjectMetadata = deal,
  operationType: OperationType = 'select',
  environment: RowAccessPolicyEnvironment = ENVIRONMENT,
): RowAccessPolicy =>
  buildRowAccessPolicy({
    subject,
    environment,
    tableAlias: flatObjectMetadata.nameSingular,
    flatObjectMetadata,
    operationType,
    depth: 0,
  });

const gated = (policy: RowAccessPolicy) => {
  if (policy.kind !== 'gated') {
    throw new Error(`expected a gated policy, got ${policy.kind}`);
  }

  return policy.condition;
};

const normalize = (sql: string) =>
  sql.replace(/recordAccess_[0-9a-f]+/g, 'p').replace(/ra_[0-9a-f]+/g, 'x');

describe('buildRecordAccessGate through buildRowAccessPolicy', () => {
  it('keeps native behaviour when no policy exists', () => {
    expect(build(buildSubject({}))).toEqual({ kind: 'open' });
  });

  it('compiles a member rule on a direct relation to a parameterized column comparison', () => {
    const condition = gated(
      build(buildSubject({ [deal.id]: [readPolicy('any', [OWNER_RULE])] })),
    );

    expect(normalize(condition.sql)).toBe(
      '("deal"."ownerId" = :p AND EXISTS (SELECT 1 FROM "workspace"."workspaceMember" AS "x" WHERE "x"."id" = :p AND "x"."deletedAt" IS NULL))',
    );
    expect(Object.values(condition.parameters)).toEqual([ME]);
  });

  it('denies member and creator rules without a workspace member', () => {
    expect(
      build(
        buildSubject(
          {
            [deal.id]: [readPolicy('any', [OWNER_RULE, { kind: 'creator' }])],
          },
          {},
          null,
        ),
      ),
    ).toEqual({ kind: 'denied' });
  });

  it('compiles a group path through a membership junction with live rows only', () => {
    const condition = gated(
      build(buildSubject({ [deal.id]: [readPolicy('any', [BRANCH_RULE])] })),
    );

    expect(normalize(condition.sql)).toBe(
      '(EXISTS (SELECT 1 FROM "workspace"."branch" AS "x" WHERE ("x"."id" = "deal"."branchId") AND (("x"."deletedAt" IS NULL OR ("deal"."deletedAt" IS NOT NULL AND "x"."deletedAt" >= "deal"."deletedAt"))) AND (EXISTS (SELECT 1 FROM "workspace"."branchMembership" AS "x" WHERE ("x"."branchId" = "x"."id") AND (("x"."deletedAt" IS NULL OR ("x"."deletedAt" IS NOT NULL AND "x"."deletedAt" >= "x"."deletedAt"))) AND ("x"."workspaceMemberId" = :p AND EXISTS (SELECT 1 FROM "workspace"."workspaceMember" AS "x" WHERE "x"."id" = :p AND "x"."deletedAt" IS NULL))))))',
    );
  });

  it('combines rules with any and all', () => {
    const anySql = gated(
      build(
        buildSubject({
          [deal.id]: [readPolicy('any', [OWNER_RULE, BRANCH_RULE])],
        }),
      ),
    ).sql;
    const allSql = gated(
      build(
        buildSubject({
          [deal.id]: [readPolicy('all', [OWNER_RULE, BRANCH_RULE])],
        }),
      ),
    ).sql;

    expect(normalize(anySql)).toMatch(
      /^\(\("deal"\."ownerId" = :p AND EXISTS \(SELECT 1 FROM "workspace"\."workspaceMember" AS "x" WHERE "x"\."id" = :p AND "x"\."deletedAt" IS NULL\)\) OR \(EXISTS/,
    );
    expect(normalize(allSql)).toMatch(
      /^\(\("deal"\."ownerId" = :p AND EXISTS \(SELECT 1 FROM "workspace"\."workspaceMember" AS "x" WHERE "x"\."id" = :p AND "x"\."deletedAt" IS NULL\)\) AND \(EXISTS/,
    );
  });

  it('inherits the parent policy and its object permission', () => {
    const companyPolicy = readPolicy('any', [
      { kind: 'member', path: path('companyAccountOwner') },
    ]);
    const condition = gated(
      build(
        buildSubject({
          [deal.id]: [readPolicy('any', [COMPANY_RULE])],
          [company.id]: [companyPolicy],
        }),
      ),
    );

    expect(normalize(condition.sql)).toContain(
      'EXISTS (SELECT 1 FROM "workspace"."company" AS "x" WHERE ("x"."id" = "deal"."companyId")',
    );
    expect(normalize(condition.sql)).toContain('"x"."accountOwnerId" = :p');

    expect(
      build(
        buildSubject(
          { [deal.id]: [readPolicy('any', [COMPANY_RULE])] },
          { [company.id]: { canReadObjectRecords: false } },
        ),
      ),
    ).toEqual({ kind: 'denied' });
  });

  it('lets the creator rule only open records without an inherit link', () => {
    const condition = gated(
      build(
        buildSubject(
          {
            [deal.id]: [readPolicy('any', [COMPANY_RULE, { kind: 'creator' }])],
          },
          { [company.id]: { canReadObjectRecords: false } },
        ),
      ),
    );

    expect(normalize(condition.sql)).toBe(
      '(("deal"."createdByWorkspaceMemberId" = :p) AND ("deal"."companyId" IS NULL))',
    );
  });

  it('denies record inheritance cycles at runtime', () => {
    expect(
      build(
        buildSubject({
          [deal.id]: [readPolicy('any', [COMPANY_RULE])],
          [company.id]: [
            readPolicy('any', [
              { kind: 'inherit', path: path('companyDeals') },
            ]),
          ],
        }),
      ),
    ).toEqual({ kind: 'denied' });
  });

  it('fails closed on a malformed stored policy and on unknown fields', () => {
    expect(build(buildSubject({ [deal.id]: [null] }))).toEqual({
      kind: 'denied',
    });
    expect(
      build(
        buildSubject({
          [deal.id]: [
            readPolicy('any', [{ kind: 'member', path: path('deletedField') }]),
          ],
        }),
      ),
    ).toEqual({ kind: 'denied' });
  });

  it('compiles every operation scope independently', () => {
    const subject = buildSubject({
      [deal.id]: [
        {
          version: 1,
          read: 'all',
          delete: { match: 'any', rules: [OWNER_RULE] },
          destroy: { match: 'any', rules: [{ kind: 'creator' }] },
        },
      ],
    });

    expect(build(subject, deal, 'select')).toEqual({ kind: 'open' });
    expect(build(subject, deal, 'update')).toEqual({ kind: 'open' });
    expect(normalize(gated(build(subject, deal, 'soft-delete')).sql)).toBe(
      '("deal"."ownerId" = :p AND EXISTS (SELECT 1 FROM "workspace"."workspaceMember" AS "x" WHERE "x"."id" = :p AND "x"."deletedAt" IS NULL))',
    );
    expect(normalize(gated(build(subject, deal, 'delete')).sql)).toBe(
      '("deal"."createdByWorkspaceMemberId" = :p)',
    );
    expect(build(subject, deal, 'restore')).toEqual({ kind: 'open' });
  });

  it('requires every role policy to hold', () => {
    const condition = gated(
      build(
        buildSubject({
          [deal.id]: [
            readPolicy('any', [OWNER_RULE]),
            readPolicy('any', [{ kind: 'creator' }]),
          ],
        }),
      ),
    );

    expect(normalize(condition.sql)).toBe(
      '(("deal"."ownerId" = :p AND EXISTS (SELECT 1 FROM "workspace"."workspaceMember" AS "x" WHERE "x"."id" = :p AND "x"."deletedAt" IS NULL)) AND ("deal"."createdByWorkspaceMemberId" = :p))',
    );
  });

  it('R04 the budget set on the root survives into referenced policies', () => {
    // the referenced parent policy is built by buildRowAccessPolicy itself, so
    // a budget dropped on the way down would silently let it start over
    const subject = buildSubject({
      [company.id]: [readPolicy('any', [COMPANY_OWNER_RULE])],
    });
    const evaluation = createRecordAccessEvaluation();

    evaluation.maxSubqueryCount = 1;
    evaluation.subqueryCount = 1;

    expect(
      buildRowAccessPolicy({
        subject,
        environment: ENVIRONMENT,
        tableAlias: 'customer',
        flatObjectMetadata: customer,
        operationType: 'select',
        depth: 0,
        evaluation,
      }),
    ).toEqual({ kind: 'denied' });
    // the child's own creator guard already spent the last unit, so the parent
    // policy never got a fresh budget of its own
    expect(evaluation.isExhausted).toBe(true);
  });

  it('R04 spends one subquery budget over the whole evaluation tree', () => {
    const rulesFor = (rulesPerSet: number) =>
      buildSubject({
        [deal.id]: [
          readPolicy('all', Array(rulesPerSet).fill(BRANCH_RULE)),
          readPolicy('all', Array(rulesPerSet).fill(BRANCH_RULE)),
        ],
      });

    // 8 sets * 2 subqueries each = 16, one evaluation, still within budget
    expect(build(rulesFor(4)).kind).toBe('gated');

    const evaluation = createRecordAccessEvaluation();

    evaluation.maxSubqueryCount = 3;
    evaluation.subqueryCount = 3;

    expect(
      buildRecordAccessGate({
        context: {
          subject: rulesFor(1),
          environment: ENVIRONMENT,
        },
        target: {
          tableAlias: 'deal',
          flatObjectMetadata: deal,
          operationType: 'select',
          depth: 0,
        },
        buildReferencedPolicy: () => ({ kind: 'open' }),
        visitedObjectMetadataIds: new Set(),
        evaluation,
      }),
    ).toEqual({ kind: 'denied' });
  });

  it('makes an INHERITED object follow a restricted parent through every morph sibling', () => {
    const subject = buildSubject({
      [deal.id]: [readPolicy('any', [OWNER_RULE])],
    });
    const sql = normalize(gated(build(subject, attachment)).sql);

    expect(sql).toContain(
      'EXISTS (SELECT 1 FROM "workspace"."deal" AS "x" WHERE ("x"."id" = "attachment"."targetDealId")',
    );
    expect(sql).toContain('"x"."ownerId" = :p');
    expect(sql).toContain(
      'EXISTS (SELECT 1 FROM "workspace"."company" AS "x" WHERE ("x"."id" = "attachment"."targetCompanyId")',
    );
    // creator stays reachable only as the guarded orphan exception: every
    // declared parent link must be empty, so a record tied to a restricted
    // parent stays closed
    expect(sql).toContain('"attachment"."createdByWorkspaceMemberId"');
    expect(sql).toContain('"attachment"."targetDealId" IS NULL');
    expect(sql).toContain('"attachment"."targetCompanyId" IS NULL');
  });

  it('hides an INHERITED record of a denied parent and stays open while every parent is open', () => {
    const sql = normalize(
      gated(
        build(
          buildSubject({}, { [deal.id]: { canReadObjectRecords: false } }),
          attachment,
        ),
      ).sql,
    );

    expect(sql).not.toContain('"workspace"."deal"');
    expect(sql).toContain('"attachment"."targetCompanyId"');
  });

  describe('architect correction', () => {
    const restrictedSubject = () =>
      buildSubject({
        [customer.id]: [readPolicy('all', [CUSTOMER_OWNER_RULE])],
        [company.id]: [readPolicy('any', [COMPANY_OWNER_RULE])],
      });

    it('R01 an explicit all policy cannot lift the restriction of a hidden parent', () => {
      // the explicit policy admits exactly its own rows, the parent still
      // decides which of those rows the subject may see: the two are ANDed
      const both = JSON.stringify(build(restrictedSubject(), customer));

      expect(both).toContain(
        'EXISTS (SELECT 1 FROM \\"workspace\\".\\"company\\"',
      );
      expect(both).toContain('accountOwnerId');
      expect(both).toContain('"ownerId\\" = ');
    });

    it('an inherited custom object only admits records under its restricted parent', () => {
      // the company parent is restricted, so a record without a company or
      // whose company the subject cannot read stays closed, and the creator
      // exception only applies to a record without any company link
      const subject = buildSubject({
        [company.id]: [readPolicy('any', [COMPANY_OWNER_RULE])],
      });
      const sql = normalize(gated(build(subject, customer)).sql);

      expect(sql).toContain(
        'EXISTS (SELECT 1 FROM "workspace"."company" AS "x" WHERE ("x"."id" = "customer"."companyId"',
      );
      expect(sql).toContain('"x"."accountOwnerId" = :p');
    });

    it('R01 an explicit policy keeps native behaviour when the restriction is on the record itself', () => {
      // only the object's own policy restricts it; its parents are not part of
      // the inherited readability, so the compiled SQL follows the policy alone
      const condition = gated(
        build(
          buildSubject({
            [plainCompany.id]: [
              readPolicy('any', [PLAIN_COMPANY_OWNER_RULE]),
            ],
          }),
          plainCompany,
        ),
      );

      expect(normalize(condition.sql)).toBe(
        '("plainCompany"."accountOwnerId" = :p AND EXISTS (SELECT 1 FROM "workspace"."workspaceMember" AS "x" WHERE "x"."id" = :p AND "x"."deletedAt" IS NULL))',
      );
    });

    it('R02 broken parent metadata fails closed', () => {
      const buildWithMetadata = (
        flatObjectMetadata: FlatObjectMetadata = customer,
        environment: RowAccessPolicyEnvironment = ENVIRONMENT,
      ) =>
        buildRowAccessPolicy({
          subject: buildSubject({}),
          environment,
          tableAlias: 'customer',
          flatObjectMetadata,
          operationType: 'select',
          depth: 0,
        });

      // declared as following a parent but naming none
      expect(
        buildWithMetadata({
          ...customer,
          readabilityParentFieldUniversalIdentifiers: null,
        } as FlatObjectMetadata),
      ).toEqual({ kind: 'denied' });

      // the declared parent field was deleted
      expect(
        buildWithMetadata(customer, {
          ...ENVIRONMENT,
          flatFieldMetadataMaps: {
            ...ENVIRONMENT.flatFieldMetadataMaps,
            byUniversalIdentifier: {
              ...ENVIRONMENT.flatFieldMetadataMaps.byUniversalIdentifier,
              'customerCompany-uid': null,
            },
          },
        } as never),
      ).toEqual({ kind: 'denied' });

      // the parent field now points at a relation of another object
      expect(
        buildWithMetadata(customer, {
          ...ENVIRONMENT,
          flatFieldMetadataMaps: {
            ...ENVIRONMENT.flatFieldMetadataMaps,
            byUniversalIdentifier: {
              ...ENVIRONMENT.flatFieldMetadataMaps.byUniversalIdentifier,
              'customerCompany-uid': {
                ...ENVIRONMENT.flatFieldMetadataMaps.byUniversalIdentifier[
                  'customerCompany-uid'
                ],
                objectMetadataId: deal.id,
              },
            },
          },
        } as never),
      ).toEqual({ kind: 'denied' });

      // the parent relation lost its settings
      expect(
        buildWithMetadata(customer, {
          ...ENVIRONMENT,
          flatFieldMetadataMaps: {
            ...ENVIRONMENT.flatFieldMetadataMaps,
            byUniversalIdentifier: {
              ...ENVIRONMENT.flatFieldMetadataMaps.byUniversalIdentifier,
              'customerCompany-uid': {
                ...ENVIRONMENT.flatFieldMetadataMaps.byUniversalIdentifier[
                  'customerCompany-uid'
                ],
                settings: null,
              },
            },
          },
        } as never),
      ).toEqual({ kind: 'denied' });
    });

    it('R03 the creator rule never accepts a broken inherit link', () => {
      // an inherit rule naming a field of another object is broken metadata:
      // the inherit branch denies and the creator guard cannot treat the broken
      // link as an absent parent, so the whole object is denied
      expect(
        build(
          buildSubject({
            [deal.id]: [
              readPolicy('any', [
                { kind: 'inherit', path: path('attachmentTargetDeal') },
                { kind: 'creator' },
              ]),
            ],
          }),
        ),
      ).toEqual({ kind: 'denied' });

      // a deleted field is broken metadata too: no empty-parent shortcut
      expect(
        build(
          buildSubject({
            [deal.id]: [
              readPolicy('any', [
                { kind: 'inherit', path: path('deletedField') },
                { kind: 'creator' },
              ]),
            ],
          }),
        ),
      ).toEqual({ kind: 'denied' });

      // metadata that declares a parent the record can no longer resolve is
      // broken, so the creator rule must not admit the record at all
      expect(
        build(
          buildSubject({
            [customer.id]: [readPolicy('any', [{ kind: 'creator' }])],
          }),
          {
            ...customer,
            readabilityParentFieldUniversalIdentifiers: ['deletedParent'],
          } as FlatObjectMetadata,
        ),
      ).toEqual({ kind: 'denied' });

      // a valid parent that is open keeps the creator exception available
      const openParent = build(
        buildSubject({
          [deal.id]: [readPolicy('any', [COMPANY_RULE, { kind: 'creator' }])],
        }),
      );

      expect(normalize(gated(openParent).sql)).toContain(
        'OR (("deal"."createdByWorkspaceMemberId" = :p) AND ("deal"."companyId" IS NULL))',
      );
    });
  });
});
