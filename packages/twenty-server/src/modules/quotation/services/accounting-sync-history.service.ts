import { Injectable } from '@nestjs/common';
import { isNonEmptyString } from '@sniptt/guards';
import {
  Between,
  ILike,
  In,
  LessThanOrEqual,
  MoreThanOrEqual,
  type FindOptionsWhere,
} from 'typeorm';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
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

const PAGE_SIZES = [25, 50, 100];
const MAX_SEARCH_LENGTH = 100;
const MAX_PAGE = 100_000;
const SEARCH_MATCH_LIMIT = 200;
const CONNECTION_LIMIT = 200;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type AccountingSyncHistorySubjectFamily =
  | 'ITEM'
  | 'CUSTOMER'
  | 'DOCUMENT'
  | 'UNKNOWN';

// FOUND and DELETED carry a real name; MISSING means the record no longer exists at all;
// UNAVAILABLE means the caller's role may not read that object.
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

type SyncOperationRow = {
  id: string;
  kind: string | null;
  state: string | null;
  attempts: number | null;
  externalDocumentId: string | null;
  errorCode: string | null;
  correlationId: string | null;
  internalEntityId: string | null;
  internalRevision: number | null;
  payloadFingerprint: string | null;
  connectionId: string | null;
  createdAt: Date | string | null;
  updatedAt: Date | string | null;
};

type NamedRow = {
  id: string;
  deletedAt?: Date | string | null;
  name?: unknown;
  nameFirstName?: string | null;
  nameLastName?: string | null;
  quotationNumber?: string | null;
};

type SubjectName = {
  name: string;
  deleted: boolean;
};

const SYNC_OPERATION_COLUMNS = {
  id: true,
  kind: true,
  state: true,
  attempts: true,
  externalDocumentId: true,
  errorCode: true,
  correlationId: true,
  internalEntityId: true,
  internalRevision: true,
  payloadFingerprint: true,
  connectionId: true,
  createdAt: true,
  updatedAt: true,
} as const;

const readText = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

const readStamp = (value: Date | string | null): string | null => {
  if (value instanceof Date) {
    return value.toISOString();
  }

  return isNonEmptyString(value) ? value : null;
};

const readDate = (value: unknown): Date | null | undefined => {
  const text = readText(value);

  if (text === '') {
    return null;
  }

  const parsed = new Date(text);

  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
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

export const parseAccountingSyncHistoryQuery = (input: {
  search?: unknown;
  kinds?: unknown;
  states?: unknown;
  connectionId?: unknown;
  createdFrom?: unknown;
  createdTo?: unknown;
  page?: unknown;
  pageSize?: unknown;
}): AccountingSyncHistoryQuery | null => {
  if (
    (input.search !== undefined && typeof input.search !== 'string') ||
    [input.connectionId, input.createdFrom, input.createdTo].some(
      (value) => value !== undefined && value !== null && typeof value !== 'string',
    )
  ) {
    return null;
  }

  const search = readText(input.search);
  const kinds = readEnumList(input.kinds, ACCOUNTING_SYNC_HISTORY_KINDS);
  const states = readEnumList(input.states, ACCOUNTING_SYNC_HISTORY_STATES);
  const connectionId = readText(input.connectionId).toLowerCase();
  const createdFrom = readDate(input.createdFrom);
  const createdTo = readDate(input.createdTo);
  const page = input.page === undefined ? 1 : input.page;
  const pageSize = input.pageSize === undefined ? 25 : input.pageSize;

  if (
    search.length > MAX_SEARCH_LENGTH ||
    kinds === null ||
    states === null ||
    (connectionId !== '' && !UUID_PATTERN.test(connectionId)) ||
    createdFrom === undefined ||
    createdTo === undefined ||
    (createdFrom !== null &&
      createdTo !== null &&
      createdFrom.getTime() > createdTo.getTime()) ||
    typeof page !== 'number' ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > MAX_PAGE ||
    typeof pageSize !== 'number' ||
    !PAGE_SIZES.includes(pageSize)
  ) {
    return null;
  }

  return {
    search,
    kinds,
    states,
    connectionId: connectionId === '' ? null : connectionId,
    createdFrom,
    createdTo,
    page,
    pageSize,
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
  error instanceof Error && error.message.includes('does not have permission');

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
// technical title and an untyped entity id, so names are resolved here at read time with
// one batched query per object type instead of rewriting history or adding relations.
// Every read runs under the caller's own role: an operation or a name the role may not
// read is refused or reported as unavailable, never borrowed through a bypass.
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

    const query = parseAccountingSyncHistoryQuery(input);

    if (query === null) {
      return { success: false, code: 'INVALID_INPUT' };
    }

    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);

    if (role === null) {
      return { success: false, code: 'FORBIDDEN' };
    }

    return this.workspaceOrmManager.executeInWorkspaceContext(
      () =>
        this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
          try {
            return await this.readPage(scope, role, query);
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

  private async readPage(
    scope: WorkspaceTransactionScope,
    role: string,
    query: AccountingSyncHistoryQuery,
  ): Promise<Record<string, unknown>> {
    const ledger = scope.getRepository<SyncOperationRow>(
      'accountingSyncOperation',
      { unionOf: [role] },
    );
    const base: FindOptionsWhere<SyncOperationRow> = {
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
    const where =
      query.search === ''
        ? base
        : await this.searchClauses(scope, role, query.search).then(
            (clauses) => clauses.map((clause) => ({ ...base, ...clause })),
          );
    const rows = await ledger.find({
      where,
      select: SYNC_OPERATION_COLUMNS,
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    const total = await ledger.count({ where });
    const subjects = await this.resolveSubjects(scope, role, rows);
    const connections = await this.readConnections(scope, role);
    const connectionNames = new Map(
      connections.map((connection) => [connection.id, connection.name]),
    );

    return {
      success: true,
      total,
      page: query.page,
      pageSize: query.pageSize,
      kinds: ACCOUNTING_SYNC_HISTORY_KINDS,
      states: ACCOUNTING_SYNC_HISTORY_STATES,
      connections,
      operations: rows.map((row) => {
        const family = subjectFamilyForKind(row.kind);
        const subject = subjects.names.get(`${family}:${row.internalEntityId}`);
        const status: AccountingSyncHistorySubjectStatus = !isNonEmptyString(
          row.internalEntityId,
        )
          ? 'MISSING'
          : subjects.unavailable.has(family) && subject === undefined
            ? 'UNAVAILABLE'
            : subject === undefined
              ? 'MISSING'
              : subject.deleted
                ? 'DELETED'
                : 'FOUND';

        return {
          id: row.id,
          kind: row.kind,
          state: row.state,
          attempts: row.attempts ?? 0,
          referenceCode: isNonEmptyString(row.externalDocumentId)
            ? row.externalDocumentId
            : null,
          connectionId: row.connectionId,
          connectionName:
            row.connectionId === null
              ? null
              : (connectionNames.get(row.connectionId) ?? null),
          createdAt: readStamp(row.createdAt),
          updatedAt: readStamp(row.updatedAt),
          errorCode: isNonEmptyString(row.errorCode) ? row.errorCode : null,
          subject: {
            family,
            status,
            name:
              status === 'FOUND' || status === 'DELETED'
                ? (subject?.name ?? null)
                : null,
          },
          // payloadSnapshot is deliberately not read: it is request evidence, and the
          // register shows its fingerprint only.
          technical: {
            internalEntityId: row.internalEntityId,
            internalRevision: row.internalRevision,
            correlationId: row.correlationId,
            payloadFingerprint: row.payloadFingerprint,
          },
        };
      }),
    };
  }

  // Name search cannot run on the ledger alone: its title is technical. The matching
  // entity ids are collected first (bounded per object type) and joined back as an IN.
  private async searchClauses(
    scope: WorkspaceTransactionScope,
    role: string,
    search: string,
  ): Promise<FindOptionsWhere<SyncOperationRow>[]> {
    const pattern = escapeLikePattern(search);
    const searches: [string, Record<string, unknown>[]][] = [
      ['catalogItem', [{ name: ILike(pattern) }, { sku: ILike(pattern) }]],
      [
        'person',
        [{ nameFirstName: ILike(pattern) }, { nameLastName: ILike(pattern) }],
      ],
      ['company', [{ name: ILike(pattern) }]],
      [
        'quotation',
        [{ quotationNumber: ILike(pattern) }, { name: ILike(pattern) }],
      ],
    ];
    const entityIds = new Set<string>();

    for (const [objectName, where] of searches) {
      for (const id of await this.matchIds(scope, role, objectName, where)) {
        entityIds.add(id);
      }
    }

    return [
      { externalDocumentId: ILike(pattern) },
      { name: ILike(pattern) },
      ...(entityIds.size === 0
        ? []
        : [{ internalEntityId: In([...entityIds]) }]),
    ] as FindOptionsWhere<SyncOperationRow>[];
  }

  private async matchIds(
    scope: WorkspaceTransactionScope,
    role: string,
    objectName: string,
    where: Record<string, unknown>[],
  ): Promise<string[]> {
    try {
      const rows = await scope
        .getRepository<{ id: string }>(objectName, { unionOf: [role] });
      const ids: string[] = [];
      for (let skip = 0; ; skip += SEARCH_MATCH_LIMIT) {
        const batch = await rows.find({
          where: where as FindOptionsWhere<{ id: string }>[],
          select: { id: true },
          withDeleted: true,
          order: { id: 'ASC' },
          skip,
          take: SEARCH_MATCH_LIMIT,
        });
        ids.push(...batch.map((row) => row.id));
        if (batch.length < SEARCH_MATCH_LIMIT) break;
      }
      return ids;
    } catch (error) {
      if (isPermissionError(error)) {
        return [];
      }

      throw error;
    }
  }

  private async resolveSubjects(
    scope: WorkspaceTransactionScope,
    role: string,
    rows: SyncOperationRow[],
  ): Promise<{
    names: Map<string, SubjectName>;
    unavailable: Set<AccountingSyncHistorySubjectFamily>;
  }> {
    const idsFor = (family: AccountingSyncHistorySubjectFamily) => [
      ...new Set(
        rows
          .filter(
            (row) =>
              subjectFamilyForKind(row.kind) === family &&
              isNonEmptyString(row.internalEntityId) &&
              UUID_PATTERN.test(row.internalEntityId.toLowerCase()),
          )
          .map((row) => row.internalEntityId as string),
      ),
    ];
    const names = new Map<string, SubjectName>();
    const unavailable = new Set<AccountingSyncHistorySubjectFamily>();
    const itemIds = idsFor('ITEM');
    const customerIds = idsFor('CUSTOMER');
    const documentIds = idsFor('DOCUMENT');
    const items = await this.readNamed(scope, role, 'catalogItem', itemIds, {
      id: true,
      name: true,
      deletedAt: true,
    });
    const people = await this.readNamed(scope, role, 'person', customerIds, {
      id: true,
      nameFirstName: true,
      nameLastName: true,
      deletedAt: true,
    });
    const companies = await this.readNamed(
      scope,
      role,
      'company',
      customerIds,
      { id: true, name: true, deletedAt: true },
    );
    const quotations = await this.readNamed(
      scope,
      role,
      'quotation',
      documentIds,
      { id: true, quotationNumber: true, name: true, deletedAt: true },
    );
    const record = (
      family: AccountingSyncHistorySubjectFamily,
      named: NamedRow[] | null,
      nameOf: (row: NamedRow) => string,
    ) => {
      if (named === null) {
        unavailable.add(family);

        return;
      }

      for (const row of named) {
        names.set(`${family}:${row.id}`, {
          name: nameOf(row),
          deleted: row.deletedAt !== null && row.deletedAt !== undefined,
        });
      }
    };

    record('ITEM', items, (row) => readText(row.name));
    // A customer id is either a person (composite name) or a company (text name).
    record(
      'CUSTOMER',
      [...(people ?? []), ...(companies ?? [])],
      (row) => personName(row) || readText(row.name),
    );
    if (people === null || companies === null) {
      unavailable.add('CUSTOMER');
    }
    record('DOCUMENT', quotations, (row) =>
      readText(row.quotationNumber) || readText(row.name),
    );

    return { names, unavailable };
  }

  private async readNamed(
    scope: WorkspaceTransactionScope,
    role: string,
    objectName: string,
    ids: string[],
    select: Record<string, true>,
  ): Promise<NamedRow[] | null> {
    if (ids.length === 0) {
      return [];
    }

    try {
      return await scope
        .getRepository<NamedRow>(objectName, { unionOf: [role] })
        .find({
          where: { id: In(ids) },
          select,
          withDeleted: true,
        });
    } catch (error) {
      if (isPermissionError(error)) {
        return null;
      }

      throw error;
    }
  }

  private async readConnections(
    scope: WorkspaceTransactionScope,
    role: string,
  ): Promise<{ id: string; name: string }[]> {
    const rows = await scope
      .getRepository<{ id: string; name: string | null; adapterId: string | null }>(
        'accountingConnection',
        { unionOf: [role] },
      )
      .find({
        select: { id: true, name: true, adapterId: true },
        order: { createdAt: 'ASC' },
        withDeleted: true,
        take: CONNECTION_LIMIT,
      });

    return rows.map((row) => ({
      id: row.id,
      name: readText(row.name) || readText(row.adapterId),
    }));
  }
}
