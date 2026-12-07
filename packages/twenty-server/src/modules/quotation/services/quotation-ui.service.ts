import { Injectable } from '@nestjs/common';
import { Raw } from 'typeorm';
import { isDefined } from 'twenty-shared/utils';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import {
  QuotationQueryValidationException,
  QuotationQueryValidationExceptionCode,
} from 'src/modules/quotation/exceptions/quotation-query-validation.exception';
import { QuotationImmutabilityService } from 'src/modules/quotation/services/quotation-immutability.service';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import {
  canEditQuotationContent,
  findQuotationTransition,
  isQuotationStatusTerminal,
  parseQuotationVersion,
  type QuotationPermission,
} from 'src/modules/quotation/utils/quotation-immutability.util';
import {
  extractQuotationErrorCode,
  persianMessageForQuotationCode,
} from 'src/modules/quotation/utils/quotation-ui-messages.util';

type QuotationLifecycleRow = {
  id: string;
  status: string;
  version: number | null;
  name: string | null;
  quotationNumber: string | null;
};

const DOCUMENT_PAGE_SIZE = 8;
const DOCUMENT_MAX_PAGE_SIZE = 100;
const DOCUMENT_STATUSES = new Set([
  'ALL', 'DRAFT', 'PENDING_INTERNAL_APPROVAL', 'READY_TO_SEND', 'SENT',
  'CUSTOMER_ACCEPTED', 'CUSTOMER_REJECTED', 'EXPIRED', 'CANCELLED', 'CONVERTED',
]);
const DOCUMENT_SORTS = new Set(['DATE_DESC', 'DATE_ASC', 'AMOUNT_DESC', 'AMOUNT_ASC']);

export type QuotationDocumentPage = {
  documents: QuotationDocumentListRow[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
};

type DocumentListQuery = {
  search?: unknown;
  status?: unknown;
  type?: unknown;
  sort?: unknown;
  page?: unknown;
  pageSize?: unknown;
};

const invalidDocumentQuery = () => new QuotationQueryValidationException(
  'INVALID_INPUT: invalid accounting document query',
  QuotationQueryValidationExceptionCode.FORBIDDEN,
);

const parseDocumentQuery = (query: DocumentListQuery) => {
  const { search = '', status = 'ALL', type = 'ALL', sort = 'DATE_DESC',
    page = 1, pageSize = DOCUMENT_PAGE_SIZE } = query;
  if (typeof search !== 'string' || search.length > 200 ||
    typeof status !== 'string' || !DOCUMENT_STATUSES.has(status) ||
    (type !== 'ALL' && type !== 'QUOTATION') ||
    typeof sort !== 'string' || !DOCUMENT_SORTS.has(sort) ||
    typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1 ||
    typeof pageSize !== 'number' || !Number.isSafeInteger(pageSize) ||
    pageSize < 1 || pageSize > DOCUMENT_MAX_PAGE_SIZE) {
    throw invalidDocumentQuery();
  }
  return { search: search.trim().toLowerCase(), status, sort, page, pageSize };
};

type QuotationDocumentRow = {
  id: string;
  status: string | null;
  version: number | null;
  quotationNumber: string | null;
  currencyCode: string | null;
  totalExact: string | null;
  expiresAt: Date | string | null;
  sentAt: Date | string | null;
  createdAt: Date | string | null;
  issuerLegalName: string | null;
};

export type QuotationDocumentListRow = {
  id: string;
  typeId: 'QUOTATION';
  status: string;
  number: string | null;
  customerLabel: string | null;
  currencyCode: string | null;
  totalExact: string | null;
  expiresAt: string | null;
  issueDate: string | null;
  issuerLabel: string | null;
  version: number | null;
};

const toIsoOrNull = (value: Date | string | null): string | null => {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
};

export type QuotationLifecycleAction = {
  toStatus: string;
  label: string;
  requiredPermission: QuotationPermission;
  enabled: boolean;
};

type QuotationRevisionHistoryRow = {
  id: string;
  name: string;
  version: number;
  status: string;
  issuedAt: Date | string | null;
  snapshotHash: string;
};

export type QuotationLifecycleSnapshot = {
  quotationId: string;
  status: string;
  version: number;
  name: string | null;
  quotationNumber: string | null;
  contentEditable: boolean;
  contentLocked: boolean;
  isTerminal: boolean;
  heldPermissions: QuotationPermission[];
  actions: QuotationLifecycleAction[];
  // SENT means "send recorded" — no outbound channel is claimed here.
  sentMeansRecordOnly: true;
  revisionHistory: Array<Omit<QuotationRevisionHistoryRow, 'issuedAt'> & { issuedAt: string | null }>;
};

const ACTION_LABELS: Record<string, string> = {
  'DRAFT->PENDING_INTERNAL_APPROVAL': 'ارسال برای تأیید',
  'PENDING_INTERNAL_APPROVAL->DRAFT': 'بازگرداندن برای اصلاح',
  'PENDING_INTERNAL_APPROVAL->READY_TO_SEND': 'تأیید و آماده ارسال',
  'READY_TO_SEND->SENT': 'ثبت ارسال به مشتری',
  'SENT->CUSTOMER_ACCEPTED': 'ثبت پذیرش مشتری',
  'SENT->CUSTOMER_REJECTED': 'ثبت رد مشتری',
  'DRAFT->CANCELLED': 'لغو',
  'PENDING_INTERNAL_APPROVAL->CANCELLED': 'لغو',
  'READY_TO_SEND->CANCELLED': 'لغو',
  'SENT->CANCELLED': 'لغو',
};

const LEGAL_TARGETS_BY_FROM: Record<string, string[]> = {
  DRAFT: ['PENDING_INTERNAL_APPROVAL', 'CANCELLED'],
  PENDING_INTERNAL_APPROVAL: ['DRAFT', 'READY_TO_SEND', 'CANCELLED'],
  READY_TO_SEND: ['SENT', 'CANCELLED'],
  SENT: ['CUSTOMER_ACCEPTED', 'CUSTOMER_REJECTED', 'CANCELLED'],
};

@Injectable()
export class QuotationUiService {
  constructor(
    private readonly workspaceOrmManager: WorkspaceOrmManager,
    private readonly quotationPermissionService: QuotationPermissionService,
    private readonly quotationImmutabilityService: QuotationImmutabilityService,
  ) {}

  async getLifecycle({
    authContext,
    quotationId,
  }: {
    authContext: WorkspaceAuthContext;
    quotationId: string;
  }): Promise<QuotationLifecycleSnapshot> {
    const [row, heldPermissions] = await Promise.all([
      this.readRow(authContext, quotationId),
      this.quotationPermissionService.resolveHeldPermissions(authContext),
    ]);

    const version = parseQuotationVersion(row.version);

    if (version === null) {
      throw new QuotationQueryValidationException(
        'QUOTATION_VERSION_REQUIRED: version is unreadable; reload and retry',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    const contentEditable = canEditQuotationContent(row.status);
    const actions = this.buildActions(row.status, heldPermissions);
    const revisionHistory = contentEditable || row.status === 'PENDING_INTERNAL_APPROVAL'
      ? []
      : await this.readRevisionHistory(authContext, row.id);

    return {
      quotationId: row.id,
      status: row.status,
      version,
      name: row.name,
      quotationNumber: row.quotationNumber,
      contentEditable,
      contentLocked: !contentEditable,
      isTerminal: isQuotationStatusTerminal(row.status),
      heldPermissions: [...heldPermissions],
      actions,
      sentMeansRecordOnly: true,
      revisionHistory,
    };
  }

  async transition({
    authContext,
    quotationId,
    toStatus,
    version,
  }: {
    authContext: WorkspaceAuthContext;
    quotationId: string;
    toStatus: string;
    version: number;
  }): Promise<{
    quotationId: string;
    status: string;
    version: number;
    message: string;
  }> {
    const row = await this.readRow(authContext, quotationId);
    const observedVersion = parseQuotationVersion(version);

    if (observedVersion === null) {
      throw new QuotationQueryValidationException(
        'QUOTATION_VERSION_REQUIRED: version is required when changing a quotation; reload and retry',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    // Same-status posts must not look like a successful transition: they neither
    // change the document nor mint a revision, and a client retry must see refusal.
    if (row.status === toStatus) {
      throw new QuotationQueryValidationException(
        `TRANSITION_NOT_ALLOWED: ${row.status} -> ${toStatus} is not a legal transition`,
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    const patch: Record<string, unknown> = {
      status: toStatus,
      version: observedVersion,
    };

    if (toStatus === 'SENT' && row.status === 'READY_TO_SEND') {
      patch.sentAt = new Date().toISOString();
    }

    if (
      (toStatus === 'CUSTOMER_ACCEPTED' || toStatus === 'CUSTOMER_REJECTED') &&
      row.status === 'SENT'
    ) {
      patch.decidedAt = new Date().toISOString();
    }

    await this.quotationImmutabilityService.assertQuotationUpdateAllowed({
      authContext,
      quotationId,
      patch,
      enforceActorRecordAuthority: true,
    });

    const refreshed = await this.readRow(authContext, quotationId);
    const nextVersion = parseQuotationVersion(refreshed.version);

    if (nextVersion === null) {
      throw new QuotationQueryValidationException(
        'QUOTATION_VERSION_REQUIRED: version is unreadable after transition',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    const actionKey = `${row.status}->${toStatus}`;
    const label = ACTION_LABELS[actionKey] ?? 'تغییر وضعیت';

    return {
      quotationId,
      status: refreshed.status,
      version: nextVersion,
      message: `${label} انجام شد.`,
    };
  }

  toPersianFailure(error: unknown): {
    success: false;
    code: string;
    message: string;
  } {
    if (error instanceof QuotationQueryValidationException) {
      const code =
        extractQuotationErrorCode(error.message) ??
        String(error.code ?? 'FORBIDDEN');

      return {
        success: false,
        code,
        message: persianMessageForQuotationCode(code, error.message),
      };
    }

    if (error instanceof Error) {
      const code = extractQuotationErrorCode(error.message) ?? 'UNEXPECTED';

      return {
        success: false,
        code,
        message: persianMessageForQuotationCode(code, error.message),
      };
    }

    return {
      success: false,
      code: 'UNEXPECTED',
      message: persianMessageForQuotationCode('UNEXPECTED'),
    };
  }

  private buildActions(
    fromStatus: string,
    heldPermissions: readonly QuotationPermission[],
  ): QuotationLifecycleAction[] {
    const targets = LEGAL_TARGETS_BY_FROM[fromStatus] ?? [];

    return targets.flatMap((toStatus) => {
      const transition = findQuotationTransition(fromStatus, toStatus);

      if (!isDefined(transition)) {
        return [];
      }

      const key = `${fromStatus}->${toStatus}`;

      return [
        {
          toStatus,
          label: ACTION_LABELS[key] ?? toStatus,
          requiredPermission: transition.requiredPermission,
          enabled: heldPermissions.includes(transition.requiredPermission),
        },
      ];
    });
  }

  async listCustomerDocuments({
    authContext,
    personId,
    companyId,
    query = {},
  }: {
    authContext: WorkspaceAuthContext;
    personId: string | null;
    companyId: string | null;
    query?: DocumentListQuery;
  }): Promise<QuotationDocumentPage> {
    const request = parseDocumentQuery(query);
    const person = typeof personId === 'string' ? personId.trim() : '';
    const company = typeof companyId === 'string' ? companyId.trim() : '';

    // A document belongs to exactly one party. Accepting both would silently widen
    // the list to another customer's records.
    if ((person === '') === (company === '')) {
      throw new QuotationQueryValidationException(
        'QUOTATION_CUSTOMER_REQUIRED: exactly one of personId or companyId is required',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    // A caller-supplied party ID is not proof of record access. Resolve the
    // original actor's role, exactly as the accounting record-read dispatcher does.
    const roleId = await this.quotationPermissionService.resolveRoleId(authContext);

    if (!roleId) {
      throw new QuotationQueryValidationException(
        'FORBIDDEN: document list requires a workspace actor role',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    return this.workspaceOrmManager.executeInWorkspaceContext(async () => {
      const permissionOptions = { unionOf: [roleId] };
      // A person has no single `name` column: its name is the composite first and
      // last name fields, while a company stores `name`. Selecting both shapes on
      // every party made the person branch fail with "column name does not exist".
      // The ORM formats the selected composite columns back into `name`, so the
      // Person label is read from that object, not from the flat column names.
      const isPerson = person !== '';
      const party = await this.workspaceOrmManager
        .getRepository<{
          id: string;
          name?: string | { firstName?: string | null; lastName?: string | null } | null;
        }>(
          isPerson ? 'person' : 'company',
          permissionOptions,
        )
        .findOne({
          where: { id: isPerson ? person : company },
          select: isPerson
            ? { id: true, nameFirstName: true, nameLastName: true }
            : { id: true, name: true },
        });

      if (!party) {
        throw new QuotationQueryValidationException(
          'FORBIDDEN: customer is not readable',
          QuotationQueryValidationExceptionCode.FORBIDDEN,
        );
      }

      const repository =
        this.workspaceOrmManager.getRepository<QuotationDocumentRow>(
          'quotation',
          permissionOptions,
        );
      const customerLabel = typeof party.name === 'string'
        ? party.name
        : [party.name?.firstName, party.name?.lastName].filter(Boolean).join(' ');
      // Search on the authorised party name or the actual document number.
      // Parameter binding and strpos avoid wildcard interpretation of user input.
      const where = {
        ...(person !== '' ? { personId: person } : { companyId: company }),
        ...(request.status === 'ALL' ? {} : { status: request.status }),
        ...(request.search === '' || customerLabel.toLowerCase().includes(request.search)
          ? {}
          : { quotationNumber: Raw(
              (column) => `strpos(lower(coalesce(${column}, '')), :documentSearch) > 0`,
              { documentSearch: request.search },
            ) }),
      };
      const select = {
          id: true,
          status: true,
          version: true,
          quotationNumber: true,
          currencyCode: true,
          totalExact: true,
          expiresAt: true,
          sentAt: true,
          createdAt: true,
          issuerLegalName: true,
      };
      // The amount is stored as exact text, so a lexical sort is incorrect.
      // The expression is static; malformed historic values sort last, never cast.
      const orderExpression = request.sort.startsWith('AMOUNT')
        ? `CASE WHEN "quotation"."totalExact" ~ '^[0-9]+([.][0-9]{1,6})?$' THEN CAST("quotation"."totalExact" AS numeric) ELSE NULL END`
        : 'COALESCE("quotation"."sentAt", "quotation"."createdAt")';
      const direction = request.sort.endsWith('_ASC') ? 'ASC' : 'DESC';
      const total = await repository.count({ where, select });
      const pageCount = Math.max(1, Math.ceil(total / request.pageSize));
      const page = Math.min(request.page, pageCount);
      const rows = await repository.find({
        where,
        select,
        order: { [orderExpression]: { order: direction, nulls: 'NULLS LAST' }, id: 'ASC' },
        skip: (page - 1) * request.pageSize,
        take: request.pageSize,
      });

      const documents: QuotationDocumentListRow[] = rows.flatMap((row) => {
        if (!isDefined(row) || typeof row.id !== 'string') {
          return [];
        }

        return [
          {
            id: row.id,
            typeId: 'QUOTATION',
            status: typeof row.status === 'string' ? row.status : 'DRAFT',
            number: row.quotationNumber ?? null,
            customerLabel: customerLabel || null,
            currencyCode: row.currencyCode ?? null,
            totalExact: row.totalExact ?? null,
            expiresAt: toIsoOrNull(row.expiresAt),
            issueDate: toIsoOrNull(row.sentAt) ?? toIsoOrNull(row.createdAt),
            // Register column "صادرکننده" reads this; a hard-coded null hid every
            // saved issuer and made no-reload UAT look like a refresh failure.
            issuerLabel:
              typeof row.issuerLegalName === 'string' && row.issuerLegalName.trim() !== ''
                ? row.issuerLegalName.trim()
                : null,
            version: parseQuotationVersion(row.version),
          },
        ];
      });
      return { documents, total, page, pageCount, pageSize: request.pageSize };
    }, authContext);
  }

  // Public UI actions must not turn an arbitrary record ID into privileged
  // lifecycle, PDF, sharing or draft access. The existing commercial services
  // still own lifecycle/field validation and transactional mutation semantics.
  async assertDocumentActionAccess(
    authContext: WorkspaceAuthContext,
    quotationId: string,
    requireUpdate: boolean,
  ): Promise<void> {
    const roleId = await this.quotationPermissionService.resolveRoleId(authContext);
    const forbidden = () => new QuotationQueryValidationException(
      'PERMISSION_MISSING: quotation record access is required',
      QuotationQueryValidationExceptionCode.FORBIDDEN,
    );
    if (!roleId) throw forbidden();

    await this.workspaceOrmManager.executeInWorkspaceContext(async () => {
      const permissions = { unionOf: [roleId] };
      const repository = this.workspaceOrmManager.getRepository<{
        id: string; personId: string | null; companyId: string | null;
      }>('quotation', permissions);
      const row = await repository.findOne({
        where: { id: quotationId },
        select: { id: true, personId: true, companyId: true },
      });
      if (!row) throw forbidden();

      // Native policy controls both the financial record and any attached party.
      for (const [objectName, id] of [
        ['person', row.personId], ['company', row.companyId],
      ] as const) {
        if (id && !await this.workspaceOrmManager
          .getRepository<{ id: string }>(objectName, permissions)
          .findOne({ where: { id }, select: { id: true } })) {
          throw forbidden();
        }
      }

      if (requireUpdate) {
        // Use the native UPDATE row policy as well as the read policy already
        // checked above; a shared read-only record is not a mutation grant.
        const query = repository.createQueryBuilder()
          .setFindOptions({ select: { id: true } })
          .where({ id: quotationId });
        repository.applyWriteRowLevelPermissions(query, 'update');
        if (!await query.getOne()) throw forbidden();
      }
    }, authContext);
  }

  private async readRevisionHistory(
    authContext: WorkspaceAuthContext,
    quotationId: string,
  ): Promise<QuotationLifecycleSnapshot['revisionHistory']> {
    // The lifecycle boundary already checks quotation and customer access.
    // Revision rows additionally use the original actor's native READ policy.
    const roleId = await this.quotationPermissionService.resolveRoleId(authContext);
    if (!roleId) {
      throw new QuotationQueryValidationException(
        'PERMISSION_MISSING: quotation revision access requires an actor role',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }
    return this.workspaceOrmManager.executeInWorkspaceContext(async () => {
      const rows = await this.workspaceOrmManager
        .getRepository<QuotationRevisionHistoryRow>('quotationRevision', { unionOf: [roleId] })
        .find({
          where: { quotationId },
          select: { id: true, name: true, version: true, status: true, issuedAt: true, snapshotHash: true },
          order: { version: 'DESC', id: 'ASC' },
        });
      return rows.map((row) => ({ ...row, issuedAt: toIsoOrNull(row.issuedAt) }));
    }, authContext);
  }

  private async readRow(
    authContext: WorkspaceAuthContext,
    quotationId: string,
  ): Promise<QuotationLifecycleRow> {
    const roleId = await this.quotationPermissionService.resolveRoleId(authContext);
    if (!roleId) {
      throw new QuotationQueryValidationException(
        'PERMISSION_MISSING: quotation record access is required',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }
    return this.workspaceOrmManager.executeInWorkspaceContext(async () => {
      const repository =
        this.workspaceOrmManager.getRepository<QuotationLifecycleRow>(
          'quotation',
          { unionOf: [roleId] },
        );
      const row = await repository.findOne({
        where: { id: quotationId },
        select: {
          id: true,
          status: true,
          version: true,
          name: true,
          quotationNumber: true,
        },
      });

      if (!isDefined(row) || typeof row.status !== 'string') {
        throw new QuotationQueryValidationException(
          'QUOTATION_NOT_FOUND: quotation not found',
          QuotationQueryValidationExceptionCode.FORBIDDEN,
        );
      }

      return row;
    }, authContext);
  }
}

