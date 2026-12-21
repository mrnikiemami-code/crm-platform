import { Injectable } from '@nestjs/common';
import { isNonEmptyString } from '@sniptt/guards';
import {
  Between,
  ILike,
  In,
  LessThanOrEqual,
  MoreThanOrEqual,
  type FindOptionsWhere,
  type ObjectLiteral,
} from 'typeorm';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { PermissionsException } from 'src/engine/metadata-modules/permissions/permissions.exception';
import { type WorkspaceRepository } from 'src/engine/twenty-orm/repository/workspace-repository';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';

export const ACCOUNTING_SYNC_HISTORY_KINDS = [
  'CATALOG_ITEM_CREATE',
  'CATALOG_ITEM_UPDATE',
  'CATALOG_ITEM_DEACTIVATE',
  'QUOTATION_REVISION_PUSH',
  'PARTY_CREATE',
  'PARTY_UPDATE',
] as const;

export const ACCOUNTING_SYNC_HISTORY_STATES = [
  'PENDING',
  'IN_FLIGHT',
  'SUCCEEDED',
  'FAILED_RETRYABLE',
  'FAILED_FINAL',
  'MANUAL_EXPORT_REQUIRED',
  'CANCELLED',
] as const;

const KINDS_BY_FAMILY = {
  ITEM: ['CATALOG_ITEM_CREATE', 'CATALOG_ITEM_UPDATE', 'CATALOG_ITEM_DEACTIVATE'],
  CUSTOMER: ['PARTY_CREATE', 'PARTY_UPDATE'],
  DOCUMENT: ['QUOTATION_REVISION_PUSH'],
} as const;

const PAGE_SIZES = [25, 50, 100];
const MAX_SEARCH_LENGTH = 100;
const MAX_PAGE = 100_000;
const CONNECTION_OPTIONS_LIMIT = 500;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO_INSTANT_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?Z$/;
const MIN_YEAR = 2000;
const MAX_YEAR = 2200;

const hasControlCharacter = (value: string): boolean =>
  [...value].some((character) => {
    const code = character.charCodeAt(0);

    return code < 32 || code === 127;
  });

const HISTORY_ALIAS = 'history';
const PROBE_ALIAS = 'history_probe';

export type AccountingSyncHistorySubjectFamily =
  | 'ITEM'
  | 'CUSTOMER'
  | 'DOCUMENT'
  | 'UNKNOWN';

// FOUND and DELETED carry a real name. MISSING is only reported when the caller's role
// reads the object without any record-level restriction, so an absent row really is
// gone; anything the role cannot see, or could be hiding, is UNAVAILABLE.
export type AccountingSyncHistorySubjectStatus =
  | 'FOUND'
  | 'DELETED'
  | 'MISSING'
  | 'UNAVAILABLE';

export type AccountingSyncHistoryQuery = {
  search: string;
  kinds: string[];
  states: string[];
  connectionId: string | null;
  createdFrom: Date | null;
  createdTo: Date | null;
  page: number;
  pageSize: number;
};

export type AccountingSyncHistoryInvalidField =
  | 'search'
  | 'kinds'
  | 'states'
  | 'connectionId'
  | 'createdFrom'
  | 'createdTo'
  | 'dateRange'
  | 'page'
  | 'pageSize';

export type AccountingSyncHistoryParseResult =
  | { valid: true; query: AccountingSyncHistoryQuery }
  | { valid: false; field: AccountingSyncHistoryInvalidField };

type SyncOperationRow = {
  id: string;
  kind: string | null;
  state: string | null;
  attempts?: number | null;
  externalDocumentId?: string | null;
  errorCode?: string | null;
  correlationId?: string | null;
  internalEntityId?: string | null;
  internalRevision?: number | null;
  payloadFingerprint?: string | null;
  connectionId?: string | null;
  createdAt: Date | string | null;
  updatedAt?: Date | string | null;
};

type NamedRow = {
  id: string;
  deletedAt?: Date | string | null;
  name?: unknown;
  nameFirstName?: string | null;
  nameLastName?: string | null;
  quotationNumber?: string | null;
};

type ObjectAccess = 'DENIED' | 'OPEN' | 'GATED';

type SubjectName = {
  name: string;
  deleted: boolean;
};

type ConnectionLookup = {
  access: ObjectAccess;
  byId: Map<string, { name: string; deleted: boolean }>;
};

type SqlFragment = { sql: string; parameters: ObjectLiteral };

const REQUIRED_LEDGER_COLUMNS = ['id', 'kind', 'state', 'createdAt'];
const READER_LEDGER_COLUMNS = [
  'attempts',
  'externalDocumentId',
  'errorCode',
  'internalEntityId',
  'connectionId',
  'updatedAt',
];
const TECHNICAL_LEDGER_COLUMNS = [
  'correlationId',
  'internalRevision',
  'payloadFingerprint',
];

const readText = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

const readStamp = (value: Date | string | null | undefined): string | null => {
  if (value instanceof Date) {
    return value.toISOString();
  }

  return isNonEmptyString(value) ? value : null;
};

// Only a full UTC instant (what the page sends) is accepted; a calendar overflow such
// as 31 February is refused instead of silently rolling into the next month.
const readInstant = (value: unknown): Date | null | undefined => {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  if (typeof value !== 'string') {
    return undefined;
  }

  const match = ISO_INSTANT_PATTERN.exec(value);

  if (match === null) {
    return undefined;
  }

  const parsed = new Date(value);
  const [, year, month, day] = match;

  if (
    Number.isNaN(parsed.getTime()) ||
    Number(year) < MIN_YEAR ||
    Number(year) > MAX_YEAR ||
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() + 1 !== Number(month) ||
    parsed.getUTCDate() !== Number(day)
  ) {
    return undefined;
  }

  return parsed;
};

const readEnumList = (
  value: unknown,
  allowed: readonly string[],
): string[] | null => {
  if (value === undefined || value === null) {
    return [];
  }

  if (
    !Array.isArray(value) ||
    value.length > allowed.length ||
    !value.every(
      (entry): entry is string =>
        typeof entry === 'string' && allowed.includes(entry),
    )
  ) {
    return null;
  }

  return [...new Set(value)];
};

const readSearch = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return '';
  }

  if (typeof value !== 'string' || hasControlCharacter(value)) {
    return null;
  }

  const search = value.trim();

  return search.length > MAX_SEARCH_LENGTH ? null : search;
};

export const parseAccountingSyncHistoryQuery = (input: {
  search?: unknown;
  kinds?: unknown;
  states?: unknown;
  connectionId?: unknown;
  createdFrom?: unknown;
  createdTo?: unknown;
  page?: unknown;
  pageSize?: unknown;
}): AccountingSyncHistoryParseResult => {
  const search = readSearch(input.search);

  if (search === null) {
    return { valid: false, field: 'search' };
  }

  const kinds = readEnumList(input.kinds, ACCOUNTING_SYNC_HISTORY_KINDS);

  if (kinds === null) {
    return { valid: false, field: 'kinds' };
  }

  const states = readEnumList(input.states, ACCOUNTING_SYNC_HISTORY_STATES);

  if (states === null) {
    return { valid: false, field: 'states' };
  }

  if (
    input.connectionId !== undefined &&
    input.connectionId !== null &&
    typeof input.connectionId !== 'string'
  ) {
    return { valid: false, field: 'connectionId' };
  }

  const connectionId = readText(input.connectionId).toLowerCase();

  if (connectionId !== '' && !UUID_PATTERN.test(connectionId)) {
    return { valid: false, field: 'connectionId' };
  }

  const createdFrom = readInstant(input.createdFrom);

  if (createdFrom === undefined) {
    return { valid: false, field: 'createdFrom' };
  }

  const createdTo = readInstant(input.createdTo);

  if (createdTo === undefined) {
    return { valid: false, field: 'createdTo' };
  }

  if (
    createdFrom !== null &&
    createdTo !== null &&
    createdFrom.getTime() > createdTo.getTime()
  ) {
    return { valid: false, field: 'dateRange' };
  }

  const page = input.page === undefined ? 1 : input.page;

  if (
    typeof page !== 'number' ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > MAX_PAGE
  ) {
    return { valid: false, field: 'page' };
  }

  const pageSize = input.pageSize === undefined ? 25 : input.pageSize;

  if (typeof pageSize !== 'number' || !PAGE_SIZES.includes(pageSize)) {
    return { valid: false, field: 'pageSize' };
  }

  return {
    valid: true,
    query: {
      search,
      kinds,
      states,
      connectionId: connectionId === '' ? null : connectionId,
      createdFrom,
      createdTo,
      page,
      pageSize,
    },
  };
};

export const subjectFamilyForKind = (
  kind: string | null,
): AccountingSyncHistorySubjectFamily => {
  if (kind?.startsWith('CATALOG_ITEM_') === true) {
    return 'ITEM';
  }

  if (kind?.startsWith('PARTY_') === true) {
    return 'CUSTOMER';
  }

  return kind === 'QUOTATION_REVISION_PUSH' ? 'DOCUMENT' : 'UNKNOWN';
};

const escapeLikePattern = (value: string): string =>
  `%${value.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;

const isPermissionError = (error: unknown): boolean =>
  error instanceof PermissionsException ||
  (error instanceof Error && error.message.includes('does not have permission'));

const quoted = (alias: string, column: string): string =>
  `"${alias}"."${column}"`;

// What the caller's role may do with an object, decided by the same repository hooks
// a real read goes through: DENIED when the object or one of `columns` is not readable,
// GATED when a record-level predicate narrows the rows, OPEN otherwise. Nothing runs.
const accessFor = (
  repository: WorkspaceRepository<ObjectLiteral>,
  columns: string[],
): ObjectAccess => {
  try {
    const probe = repository
      .createQueryBuilder(PROBE_ALIAS)
      .select(columns)
      .withDeleted();
    const unrestricted = probe.getQuery();

    probe.applyRowLevelPermissions();

    return probe.getQuery() === unrestricted ? 'OPEN' : 'GATED';
  } catch (error) {
    if (isPermissionError(error)) {
      return 'DENIED';
    }

    throw error;
  }
};

const personName = (row: NamedRow): string => {
  const composite =
    row.name !== null && typeof row.name === 'object'
      ? (row.name as { firstName?: unknown; lastName?: unknown })
      : null;

  return [
    composite?.firstName ?? row.nameFirstName,
    composite?.lastName ?? row.nameLastName,
  ]
    .filter(isNonEmptyString)
    .join(' ')
    .trim();
};

// Read-only register over the existing accounting sync ledger. The ledger keeps its
// technical title and an untyped entity id, so names are resolved here at read time
// instead of rewriting history or adding relations. Every read, including the name
// search subqueries, is built by the caller's own role-scoped repository: object,
// field and record-level rules apply, and nothing is borrowed through a bypass.
@Injectable()
export class AccountingSyncHistoryService {
  constructor(
    private readonly workspaceOrmManager: WorkspaceOrmManager,
    private readonly quotationPermissionService: QuotationPermissionService,
  ) {}

  async page(
    input: Parameters<typeof parseAccountingSyncHistoryQuery>[0],
    authContext: WorkspaceAuthContext,
  ): Promise<Record<string, unknown>> {
    if (authContext.type !== 'user') {
      return { success: false, code: 'FORBIDDEN' };
    }

    const parsed = parseAccountingSyncHistoryQuery(input);

    if (!parsed.valid) {
      return { success: false, code: 'INVALID_INPUT', field: parsed.field };
    }

    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);

    if (role === null) {
      return { success: false, code: 'FORBIDDEN' };
    }

    // Identifiers, revisions, correlation ids and fingerprints are diagnostics for
    // the people who administer the accounting connection, not for every reader.
    const canViewTechnical =
      (await this.quotationPermissionService.resolveSettingsAuthority(
        authContext,
        'accountingConnection',
      )) !== null;

    return this.workspaceOrmManager.executeInWorkspaceContext(
      () =>
        this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
          try {
            return await this.readPage(
              scope,
              role,
              parsed.query,
              canViewTechnical,
            );
          } catch (error) {
            if (isPermissionError(error)) {
              return { success: false, code: 'PERMISSION_DENIED' };
            }

            throw error;
          }
        }),
      authContext,
    );
  }

  // Options for the connection filter, including deactivated connections that still
  // own history. Only ids and names are read; settings never leave the server.
  async connectionOptions(
    input: { search?: unknown },
    authContext: WorkspaceAuthContext,
  ): Promise<Record<string, unknown>> {
    if (authContext.type !== 'user') {
      return { success: false, code: 'FORBIDDEN' };
    }

    const search = readSearch(input.search);

    if (search === null) {
      return { success: false, code: 'INVALID_INPUT', field: 'search' };
    }

    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);

    if (role === null) {
      return { success: false, code: 'FORBIDDEN' };
    }

    return this.workspaceOrmManager.executeInWorkspaceContext(
      () =>
        this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
          const repository = scope.getRepository<NamedRow>(
            'accountingConnection',
            { unionOf: [role] },
          );

          if (accessFor(repository, ['id', 'name']) === 'DENIED') {
            return { success: false, code: 'PERMISSION_DENIED' };
          }

          const rows = await repository.find({
            where: search === '' ? {} : { name: ILike(escapeLikePattern(search)) },
            select: { id: true, name: true, deletedAt: true },
            order: { name: 'ASC', id: 'ASC' },
            withDeleted: true,
            take: CONNECTION_OPTIONS_LIMIT + 1,
          });

          return {
            success: true,
            hasMore: rows.length > CONNECTION_OPTIONS_LIMIT,
            connections: rows.slice(0, CONNECTION_OPTIONS_LIMIT).map((row) => ({
              id: row.id,
              name: readText(row.name),
              deleted: row.deletedAt !== null && row.deletedAt !== undefined,
            })),
          };
        }),
      authContext,
    );
  }

  private async readPage(
    scope: WorkspaceTransactionScope,
    role: string,
    query: AccountingSyncHistoryQuery,
    canViewTechnical: boolean,
  ): Promise<Record<string, unknown>> {
    const ledger = scope.getRepository<SyncOperationRow>(
      'accountingSyncOperation',
      { unionOf: [role] },
    );

    if (accessFor(ledger, REQUIRED_LEDGER_COLUMNS) === 'DENIED') {
      return { success: false, code: 'PERMISSION_DENIED' };
    }

    // A column the role may not read is left out of the projection rather than
    // failing the whole register; a filter on such a column is refused instead.
    const readable = new Set(
      [
        ...READER_LEDGER_COLUMNS,
        ...(canViewTechnical ? TECHNICAL_LEDGER_COLUMNS : []),
      ].filter((column) => accessFor(ledger, ['id', column]) !== 'DENIED'),
    );

    if (query.connectionId !== null && !readable.has('connectionId')) {
      return { success: false, code: 'PERMISSION_DENIED' };
    }

    const base = {
      ...(query.kinds.length === 0 ? {} : { kind: In(query.kinds) }),
      ...(query.states.length === 0 ? {} : { state: In(query.states) }),
      ...(query.connectionId === null
        ? {}
        : { connectionId: query.connectionId }),
      ...(query.createdFrom !== null && query.createdTo !== null
        ? { createdAt: Between(query.createdFrom, query.createdTo) }
        : query.createdFrom !== null
          ? { createdAt: MoreThanOrEqual(query.createdFrom) }
          : query.createdTo !== null
            ? { createdAt: LessThanOrEqual(query.createdTo) }
            : {}),
    } as FindOptionsWhere<SyncOperationRow>;

    const builder = ledger
      .createQueryBuilder(HISTORY_ALIAS)
      .select([...REQUIRED_LEDGER_COLUMNS, ...readable])
      .where(base);

    if (query.search !== '') {
      const search = this.searchCondition(
        scope,
        role,
        query.search,
        readable,
        ledger,
      );

      builder.andWhere(search.sql, search.parameters);
    }

    const countBuilder = builder.clone();
    const rows = await builder
      .orderBy(`${HISTORY_ALIAS}.createdAt`, 'DESC')
      .addOrderBy(`${HISTORY_ALIAS}.id`, 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getMany<SyncOperationRow>();
    const total = await countBuilder.getCount();
    const subjects = readable.has('internalEntityId')
      ? await this.resolveSubjects(scope, role, rows)
      : null;
    const connections = readable.has('connectionId')
      ? await this.readConnections(scope, role, rows)
      : null;

    return {
      success: true,
      total,
      page: query.page,
      pageSize: query.pageSize,
      canViewTechnical,
      kinds: ACCOUNTING_SYNC_HISTORY_KINDS,
      states: ACCOUNTING_SYNC_HISTORY_STATES,
      operations: rows.map((row) => {
        const family = subjectFamilyForKind(row.kind);
        const subject = this.subjectFor(row, family, subjects);

        return {
          id: row.id,
          kind: row.kind,
          state: row.state,
          attempts: row.attempts ?? 0,
          referenceCode: isNonEmptyString(row.externalDocumentId)
            ? row.externalDocumentId
            : null,
          connection: this.connectionFor(row, connections),
          createdAt: readStamp(row.createdAt),
          updatedAt: readStamp(row.updatedAt),
          // The code drives the Persian explanation on the page; it is a stable
          // diagnostic key, never a provider message or payload.
          errorCode: isNonEmptyString(row.errorCode) ? row.errorCode : null,
          subject,
          // payloadSnapshot is never read: it is request evidence, and only its
          // fingerprint is shown, to technical readers.
          technical: canViewTechnical
            ? {
                internalEntityId: row.internalEntityId ?? null,
                internalRevision: row.internalRevision ?? null,
                correlationId: row.correlationId ?? null,
                payloadFingerprint: row.payloadFingerprint ?? null,
              }
            : null,
        };
      }),
    };
  }

  // Search runs in one statement: the reference code and title on the ledger, plus
  // each entity family as an `IN (subquery)` built and permission-checked by that
  // object's role-scoped repository and matched only against its own operation kinds.
  // No id list is materialized, so there is no cap to truncate the result.
  private searchCondition(
    scope: WorkspaceTransactionScope,
    role: string,
    search: string,
    readable: Set<string>,
    ledger: WorkspaceRepository<SyncOperationRow>,
  ): SqlFragment {
    const pattern = escapeLikePattern(search);
    const clauses: string[] = [];
    const parameters: ObjectLiteral = { historySearchPattern: pattern };

    if (readable.has('externalDocumentId')) {
      clauses.push(
        `${quoted(HISTORY_ALIAS, 'externalDocumentId')} ILIKE :historySearchPattern`,
      );
    }

    if (accessFor(ledger, ['id', 'name']) !== 'DENIED') {
      clauses.push(
        `${quoted(HISTORY_ALIAS, 'name')} ILIKE :historySearchPattern`,
      );
    }

    if (readable.has('internalEntityId')) {
      const families: [keyof typeof KINDS_BY_FAMILY, (SqlFragment | null)[]][] =
        [
          [
            'ITEM',
            [
              this.matchSubquery(
                scope,
                role,
                'catalogItem',
                'item',
                [['name'], ['sku']],
                pattern,
              ),
            ],
          ],
          [
            'CUSTOMER',
            [
              this.matchSubquery(
                scope,
                role,
                'person',
                'person',
                [['nameFirstName', 'nameLastName']],
                pattern,
              ),
              this.matchSubquery(
                scope,
                role,
                'company',
                'company',
                [['name']],
                pattern,
              ),
            ],
          ],
          [
            'DOCUMENT',
            [
              this.matchSubquery(
                scope,
                role,
                'quotation',
                'document',
                [['quotationNumber'], ['name']],
                pattern,
              ),
            ],
          ],
        ];

      for (const [family, subqueries] of families) {
        const matches = subqueries.filter(
          (subquery): subquery is SqlFragment => subquery !== null,
        );

        if (matches.length === 0) {
          continue;
        }

        const kindsParameter = `historyKinds${family}`;

        parameters[kindsParameter] = [...KINDS_BY_FAMILY[family]];
        clauses.push(
          `(${quoted(HISTORY_ALIAS, 'kind')} IN (:...${kindsParameter}) AND (${matches
            .map(
              (match) =>
                `${quoted(HISTORY_ALIAS, 'internalEntityId')} IN (${match.sql})`,
            )
            .join(' OR ')}))`,
        );

        for (const match of matches) {
          Object.assign(parameters, match.parameters);
        }
      }
    }

    return {
      sql: clauses.length === 0 ? '1 = 0' : `(${clauses.join(' OR ')})`,
      parameters,
    };
  }

  // A subquery of matching ids for one object, or null when the role may not read the
  // object or any searchable field of it. Each field group is checked on its own, so a
  // hidden SKU does not disable searching by a readable name, and a restricted field
  // can never be used as a search oracle.
  private matchSubquery(
    scope: WorkspaceTransactionScope,
    role: string,
    objectName: string,
    aliasSuffix: string,
    fieldGroups: string[][],
    pattern: string,
  ): SqlFragment | null {
    const repository = scope.getRepository<ObjectLiteral>(objectName, {
      unionOf: [role],
    });
    const alias = `history_match_${aliasSuffix}`;
    const searchParameter = `historyMatch_${aliasSuffix}`;
    const conditions = fieldGroups
      .filter((columns) => accessFor(repository, ['id', ...columns]) !== 'DENIED')
      .map((columns) => {
        if (columns.length === 1) {
          return `${quoted(alias, columns[0])} ILIKE :${searchParameter}`;
        }

        // Full names match in either order: «علی رضایی» and «رضایی علی».
        const forward = `CONCAT_WS(' ', ${columns.map((column) => quoted(alias, column)).join(', ')})`;
        const reverse = `CONCAT_WS(' ', ${[...columns]
          .reverse()
          .map((column) => quoted(alias, column))
          .join(', ')})`;

        return `(${forward} ILIKE :${searchParameter} OR ${reverse} ILIKE :${searchParameter})`;
      });

    if (conditions.length === 0) {
      return null;
    }

    const subquery = repository
      .createQueryBuilder(alias)
      .select([])
      .addSelect(`CAST(${quoted(alias, 'id')} AS text)`, 'matchId')
      .withDeleted()
      .where(`(${conditions.join(' OR ')})`, { [searchParameter]: pattern });

    subquery.applyRowLevelPermissions();

    return { sql: subquery.getQuery(), parameters: subquery.getParameters() };
  }

  private subjectFor(
    row: SyncOperationRow,
    family: AccountingSyncHistorySubjectFamily,
    subjects: Awaited<ReturnType<AccountingSyncHistoryService['resolveSubjects']>> | null,
  ): {
    family: AccountingSyncHistorySubjectFamily;
    status: AccountingSyncHistorySubjectStatus;
    name: string | null;
  } {
    if (subjects === null) {
      return { family, status: 'UNAVAILABLE', name: null };
    }

    const entityId = readText(row.internalEntityId).toLowerCase();

    if (family === 'UNKNOWN' || !UUID_PATTERN.test(entityId)) {
      return { family, status: 'MISSING', name: null };
    }

    const subject = subjects.names.get(`${family}:${entityId}`);

    if (subject !== undefined) {
      return {
        family,
        status: subject.deleted ? 'DELETED' : 'FOUND',
        name: subject.name,
      };
    }

    return {
      family,
      status: subjects.confirmable.has(family) ? 'MISSING' : 'UNAVAILABLE',
      name: null,
    };
  }

  private connectionFor(
    row: SyncOperationRow,
    connections: ConnectionLookup | null,
  ): { status: AccountingSyncHistorySubjectStatus | 'NONE'; name: string | null } {
    if (connections === null) {
      return { status: 'UNAVAILABLE', name: null };
    }

    if (!isNonEmptyString(row.connectionId)) {
      return { status: 'NONE', name: null };
    }

    if (connections.access === 'DENIED') {
      return { status: 'UNAVAILABLE', name: null };
    }

    const connection = connections.byId.get(row.connectionId.toLowerCase());

    if (connection === undefined) {
      return {
        status: connections.access === 'OPEN' ? 'MISSING' : 'UNAVAILABLE',
        name: null,
      };
    }

    return {
      status: connection.deleted ? 'DELETED' : 'FOUND',
      name: connection.name,
    };
  }

  private async resolveSubjects(
    scope: WorkspaceTransactionScope,
    role: string,
    rows: SyncOperationRow[],
  ): Promise<{
    names: Map<string, SubjectName>;
    confirmable: Set<AccountingSyncHistorySubjectFamily>;
  }> {
    const idsFor = (family: AccountingSyncHistorySubjectFamily) => [
      ...new Set(
        rows
          .filter((row) => subjectFamilyForKind(row.kind) === family)
          .map((row) => readText(row.internalEntityId).toLowerCase())
          .filter((id) => UUID_PATTERN.test(id)),
      ),
    ];
    const names = new Map<string, SubjectName>();
    const confirmable = new Set<AccountingSyncHistorySubjectFamily>();
    const customerIds = idsFor('CUSTOMER');
    const items = await this.readNamed(scope, role, 'catalogItem', idsFor('ITEM'), [
      'id',
      'name',
      'deletedAt',
    ]);
    const people = await this.readNamed(scope, role, 'person', customerIds, [
      'id',
      'nameFirstName',
      'nameLastName',
      'deletedAt',
    ]);
    const companies = await this.readNamed(scope, role, 'company', customerIds, [
      'id',
      'name',
      'deletedAt',
    ]);
    const quotations = await this.readNamed(
      scope,
      role,
      'quotation',
      idsFor('DOCUMENT'),
      ['id', 'quotationNumber', 'name', 'deletedAt'],
    );
    const record = (
      family: AccountingSyncHistorySubjectFamily,
      named: NamedRow[],
      nameOf: (row: NamedRow) => string,
    ) => {
      for (const row of named) {
        names.set(`${family}:${row.id.toLowerCase()}`, {
          name: nameOf(row),
          deleted: row.deletedAt !== null && row.deletedAt !== undefined,
        });
      }
    };

    record('ITEM', items.rows, (row) => readText(row.name));
    // A customer id is either a person or a company. Each side is read under its own
    // permission, so a readable company keeps its name when people are hidden.
    record('CUSTOMER', [...people.rows, ...companies.rows], (row) =>
      personName(row) || readText(row.name),
    );
    record('DOCUMENT', quotations.rows, (row) =>
      readText(row.quotationNumber) || readText(row.name),
    );

    if (items.access === 'OPEN') {
      confirmable.add('ITEM');
    }

    if (people.access === 'OPEN' && companies.access === 'OPEN') {
      confirmable.add('CUSTOMER');
    }

    if (quotations.access === 'OPEN') {
      confirmable.add('DOCUMENT');
    }

    return { names, confirmable };
  }

  private async readNamed(
    scope: WorkspaceTransactionScope,
    role: string,
    objectName: string,
    ids: string[],
    columns: string[],
  ): Promise<{ access: ObjectAccess; rows: NamedRow[] }> {
    const repository = scope.getRepository<NamedRow>(objectName, {
      unionOf: [role],
    });
    const access = accessFor(repository, columns);

    if (access === 'DENIED' || ids.length === 0) {
      return { access, rows: [] };
    }

    const rows = await repository.find({
      where: { id: In(ids) },
      select: Object.fromEntries(columns.map((column) => [column, true])),
      withDeleted: true,
    });

    return { access, rows };
  }

  private async readConnections(
    scope: WorkspaceTransactionScope,
    role: string,
    rows: SyncOperationRow[],
  ): Promise<ConnectionLookup> {
    const repository = scope.getRepository<NamedRow>('accountingConnection', {
      unionOf: [role],
    });
    const access = accessFor(repository, ['id', 'name', 'deletedAt']);
    const ids = [
      ...new Set(
        rows
          .map((row) => readText(row.connectionId).toLowerCase())
          .filter((id) => UUID_PATTERN.test(id)),
      ),
    ];

    if (access === 'DENIED' || ids.length === 0) {
      return { access, byId: new Map() };
    }

    const connections = await repository.find({
      where: { id: In(ids) },
      select: { id: true, name: true, deletedAt: true },
      withDeleted: true,
    });

    return {
      access,
      byId: new Map(
        connections.map((connection) => [
          connection.id.toLowerCase(),
          {
            name: readText(connection.name),
            deleted:
              connection.deletedAt !== null && connection.deletedAt !== undefined,
          },
        ]),
      ),
    };
  }
}
