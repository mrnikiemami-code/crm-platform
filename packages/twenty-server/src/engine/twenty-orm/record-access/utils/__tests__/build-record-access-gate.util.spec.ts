import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type OperationType } from 'src/engine/twenty-orm/repository/permissions.utils';
import {
  type RowAccessPolicy,
  type RowAccessPolicySubject,
} from 'src/engine/twenty-orm/types/row-access-policy.type';
import { buildRowAccessPolicy } from 'src/engine/twenty-orm/utils/build-row-access-policy.util';

import {
  BRANCH_RULE,
  COMPANY_RULE,
  ENVIRONMENT,
  ME,
  OWNER_RULE,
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
): RowAccessPolicy =>
  buildRowAccessPolicy({
    subject,
    environment: ENVIRONMENT,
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

    expect(normalize(condition.sql)).toBe('("deal"."ownerId" = :p)');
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
      '(EXISTS (SELECT 1 FROM "workspace"."branch" AS "x" WHERE ("x"."id" = "deal"."branchId") AND (("x"."deletedAt" IS NULL OR ("deal"."deletedAt" IS NOT NULL AND "x"."deletedAt" >= "deal"."deletedAt"))) AND (EXISTS (SELECT 1 FROM "workspace"."branchMembership" AS "x" WHERE ("x"."branchId" = "x"."id") AND (("x"."deletedAt" IS NULL OR ("x"."deletedAt" IS NOT NULL AND "x"."deletedAt" >= "x"."deletedAt"))) AND ("x"."workspaceMemberId" = :p)))))',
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
      /^\(\("deal"\."ownerId" = :p\) OR \(EXISTS/,
    );
    expect(normalize(allSql)).toMatch(
      /^\(\("deal"\."ownerId" = :p\) AND \(EXISTS/,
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
      '("deal"."ownerId" = :p)',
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
      '(("deal"."ownerId" = :p) AND ("deal"."createdByWorkspaceMemberId" = :p))',
    );
  });

  it('denies a policy over the subquery budget', () => {
    expect(
      build(
        buildSubject({
          [deal.id]: [readPolicy('all', Array(7).fill(BRANCH_RULE))],
        }),
      ),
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
    expect(sql).toContain(
      '("attachment"."createdByWorkspaceMemberId" = :p) AND (("attachment"."targetDealId" IS NULL) AND ("attachment"."targetCompanyId" IS NULL))',
    );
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
    expect(build(buildSubject({}), attachment)).toEqual({ kind: 'open' });
  });
});
