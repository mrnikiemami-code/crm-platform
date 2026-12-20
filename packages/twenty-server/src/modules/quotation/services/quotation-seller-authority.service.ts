import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, In, IsNull, Repository } from 'typeorm';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { UserWorkspaceEntity } from 'src/engine/core-modules/user-workspace/user-workspace.entity';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import { QUOTATION_APPLICATION_UNIVERSAL_IDENTIFIER } from 'src/modules/quotation/utils/quotation-issuer-profile.util';

export type SellerWorkspaceMemberOption = {
  id: string;
  label: string;
  detail: string | null;
};

type WorkspaceMemberRow = {
  id: string;
  userId?: string | null;
  deletedAt?: Date | string | null;
  userEmail?: string | null;
  jobTitle?: string | null;
  name?: {
    firstName?: string | null;
    lastName?: string | null;
  } | null;
  nameFirstName?: string | null;
  nameLastName?: string | null;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEFAULT_PAGE_LIMIT = 20;
const MAX_PAGE_LIMIT = 25;
const CHUNK_SCAN_SIZE = 100;

const trimText = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

export const formatWorkspaceMemberDisplayName = (
  member: WorkspaceMemberRow,
): string | null => {
  const firstName =
    trimText(member.name?.firstName) || trimText(member.nameFirstName);
  const lastName =
    trimText(member.name?.lastName) || trimText(member.nameLastName);
  const fullName = `${firstName} ${lastName}`.trim();

  if (fullName !== '') {
    return fullName;
  }

  const email = trimText(member.userEmail);

  return email === '' ? null : email;
};

export const formatWorkspaceMemberDetail = (
  member: WorkspaceMemberRow,
  displayName: string,
): string | null => {
  const jobTitle = trimText(member.jobTitle);
  const email = trimText(member.userEmail);

  if (jobTitle !== '' && email !== '' && email !== displayName) {
    return `${jobTitle} · ${email}`;
  }

  if (jobTitle !== '') {
    return jobTitle;
  }

  if (email !== '' && email !== displayName) {
    return email;
  }

  return null;
};

const matchesAllSearchTokens = (
  member: WorkspaceMemberRow,
  tokens: readonly string[],
): boolean => {
  if (tokens.length === 0) {
    return true;
  }

  const firstName = (
    trimText(member.name?.firstName) || trimText(member.nameFirstName)
  ).toLocaleLowerCase();
  const lastName = (
    trimText(member.name?.lastName) || trimText(member.nameLastName)
  ).toLocaleLowerCase();
  const email = trimText(member.userEmail).toLocaleLowerCase();
  const jobTitle = trimText(member.jobTitle).toLocaleLowerCase();
  const haystack = `${firstName} ${lastName} ${email} ${jobTitle}`;

  return tokens.every((token) => haystack.includes(token));
};

@Injectable()
export class QuotationSellerAuthorityService {
  constructor(
    @InjectRepository(UserWorkspaceEntity)
    private readonly userWorkspaceRepository: Repository<UserWorkspaceEntity>,
    private readonly workspaceOrmManager: WorkspaceOrmManager,
    private readonly quotationPermissionService: QuotationPermissionService,
  ) {}

  private async resolveEffectiveRoleId(
    authContext: WorkspaceAuthContext,
  ): Promise<string | null> {
    if (authContext.type === 'application') {
      if (
        authContext.application.universalIdentifier !==
        QUOTATION_APPLICATION_UNIVERSAL_IDENTIFIER
      ) {
        return null;
      }

      return authContext.application.defaultRoleId ?? null;
    }

    return this.quotationPermissionService.resolveRoleId(authContext);
  }

  private async filterActiveUserIds(
    workspaceId: string,
    candidateUserIds: readonly string[],
  ): Promise<Set<string>> {
    const uniqueIds = [
      ...new Set(candidateUserIds.filter((id) => UUID_PATTERN.test(id))),
    ];

    if (uniqueIds.length === 0) {
      return new Set();
    }

    const rows = await this.userWorkspaceRepository.find({
      where: {
        workspaceId,
        userId: In(uniqueIds),
        deletedAt: IsNull(),
      },
      select: { userId: true },
    });

    return new Set(rows.map((row) => row.userId));
  }

  private toSellerOption(
    member: WorkspaceMemberRow,
  ): SellerWorkspaceMemberOption | null {
    if (member.deletedAt !== null && member.deletedAt !== undefined) {
      return null;
    }

    const label = formatWorkspaceMemberDisplayName(member);

    if (label === null) {
      return null;
    }

    return {
      id: member.id,
      label,
      detail: formatWorkspaceMemberDetail(member, label),
    };
  }

  async resolveActiveSellerInScope({
    transactionScope,
    workspaceId,
    roleId,
    workspaceMemberId,
  }: {
    transactionScope: WorkspaceTransactionScope;
    workspaceId: string;
    roleId: string | null;
    workspaceMemberId: string;
  }): Promise<SellerWorkspaceMemberOption | null> {
    const trimmedId = trimText(workspaceMemberId);

    if (!UUID_PATTERN.test(trimmedId)) {
      return null;
    }

    const repository = transactionScope.getRepository<WorkspaceMemberRow>(
      'workspaceMember',
      roleId ? { unionOf: [roleId] } : { shouldBypassPermissionChecks: true },
    );

    let member: WorkspaceMemberRow | null = null;

    try {
      member = await repository.findOne({
        where: { id: trimmedId, deletedAt: IsNull() },
        select: {
          id: true,
          userId: true,
          deletedAt: true,
          nameFirstName: true,
          nameLastName: true,
          userEmail: true,
          jobTitle: true,
        },
      });
    } catch {
      return null;
    }

    if (!member || member.deletedAt) {
      return null;
    }

    const userId = trimText(member.userId);

    if (!UUID_PATTERN.test(userId)) {
      return null;
    }

    const activeUserIds = await this.filterActiveUserIds(workspaceId, [userId]);

    if (!activeUserIds.has(userId)) {
      return null;
    }

    return this.toSellerOption(member);
  }

  async resolveActiveSellersByIdsInScope({
    transactionScope,
    workspaceId,
    roleId,
    workspaceMemberIds,
  }: {
    transactionScope: WorkspaceTransactionScope;
    workspaceId: string;
    roleId: string | null;
    workspaceMemberIds: readonly string[];
  }): Promise<Map<string, SellerWorkspaceMemberOption>> {
    const validIds = [
      ...new Set(
        workspaceMemberIds
          .map((id) => trimText(id))
          .filter((id) => UUID_PATTERN.test(id)),
      ),
    ];

    if (validIds.length === 0) {
      return new Map();
    }

    const repository = transactionScope.getRepository<WorkspaceMemberRow>(
      'workspaceMember',
      roleId ? { unionOf: [roleId] } : { shouldBypassPermissionChecks: true },
    );

    let rows: WorkspaceMemberRow[] = [];

    try {
      rows = await repository.find({
        where: { id: In(validIds), deletedAt: IsNull() },
        select: {
          id: true,
          userId: true,
          deletedAt: true,
          nameFirstName: true,
          nameLastName: true,
          userEmail: true,
          jobTitle: true,
        },
        take: validIds.length,
      });
    } catch {
      return new Map();
    }

    const activeUserIds = await this.filterActiveUserIds(
      workspaceId,
      rows.map((row) => trimText(row.userId)),
    );

    const map = new Map<string, SellerWorkspaceMemberOption>();

    for (const row of rows) {
      const userId = trimText(row.userId);

      if (!activeUserIds.has(userId)) {
        continue;
      }

      const option = this.toSellerOption(row);

      if (option !== null) {
        map.set(option.id, option);
      }
    }

    return map;
  }

  async listActiveSellersPage(
    input: {
      search?: unknown;
      offset?: unknown;
      limit?: unknown;
      selectedId?: unknown;
    },
    authContext: WorkspaceAuthContext,
  ): Promise<
    | {
        success: true;
        options: SellerWorkspaceMemberOption[];
        nextOffset: number | null;
        selectedOption: SellerWorkspaceMemberOption | null;
      }
    | {
        success: false;
        code: string;
        message: string;
      }
  > {
    const roleId = await this.resolveEffectiveRoleId(authContext);

    if (!roleId) {
      return {
        success: false,
        code: 'PERMISSION_MISSING',
        message: 'مجوز دسترسی به فهرست فروشندگان فضای کاری وجود ندارد.',
      };
    }

    const searchRaw =
      typeof input.search === 'string' ? input.search.trim() : '';

    if (searchRaw.length > 100) {
      return {
        success: false,
        code: 'INVALID_INPUT',
        message: 'عبارت جست‌وجوی فروشنده بیش از حد طولانی است.',
      };
    }

    const offset =
      input.offset === undefined || input.offset === null
        ? 0
        : typeof input.offset === 'number' &&
            Number.isSafeInteger(input.offset) &&
            input.offset >= 0 &&
            input.offset <= 10_000
          ? input.offset
          : -1;

    if (offset < 0) {
      return {
        success: false,
        code: 'INVALID_INPUT',
        message: 'پارامتر صفحه‌بندی فروشندگان معتبر نیست.',
      };
    }

    const limit =
      input.limit === undefined || input.limit === null
        ? DEFAULT_PAGE_LIMIT
        : typeof input.limit === 'number' &&
            Number.isSafeInteger(input.limit) &&
            input.limit >= 1 &&
            input.limit <= MAX_PAGE_LIMIT
          ? input.limit
          : -1;

    if (limit < 1) {
      return {
        success: false,
        code: 'INVALID_INPUT',
        message: 'اندازه صفحه فهرست فروشندگان معتبر نیست.',
      };
    }

    const selectedIdRaw = trimText(input.selectedId);
    const workspaceId = authContext.workspace.id;
    const tokens = searchRaw
      .toLocaleLowerCase()
      .split(/\s+/)
      .filter((token) => token !== '');
    const firstToken = tokens[0] ?? '';
    const escapedFirst =
      '%' + firstToken.replace(/[\\%_]/g, (ch) => '\\' + ch) + '%';

    return this.workspaceOrmManager.executeInWorkspaceContext(
      () =>
        this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
          const repository = scope.getRepository<WorkspaceMemberRow>(
            'workspaceMember',
            { unionOf: [roleId] },
          );

          const where =
            firstToken === ''
              ? { deletedAt: IsNull() }
              : [
                  { deletedAt: IsNull(), nameFirstName: ILike(escapedFirst) },
                  { deletedAt: IsNull(), nameLastName: ILike(escapedFirst) },
                  { deletedAt: IsNull(), userEmail: ILike(escapedFirst) },
                  { deletedAt: IsNull(), jobTitle: ILike(escapedFirst) },
                ];

          const matched: SellerWorkspaceMemberOption[] = [];
          const neededCount = offset + limit + 1;
          let scanSkip = 0;

          while (matched.length < neededCount && scanSkip < 2_000) {
            let chunk: WorkspaceMemberRow[];

            try {
              chunk = await repository.find({
                where,
                select: {
                  id: true,
                  userId: true,
                  deletedAt: true,
                  nameFirstName: true,
                  nameLastName: true,
                  userEmail: true,
                  jobTitle: true,
                },
                order: {
                  nameFirstName: 'ASC',
                  nameLastName: 'ASC',
                  id: 'ASC',
                },
                skip: scanSkip,
                take: CHUNK_SCAN_SIZE,
              });
            } catch {
              return {
                success: false as const,
                code: 'PERMISSION_DENIED',
                message: 'دسترسی به اعضای فضای کاری مجاز نیست.',
              };
            }

            if (chunk.length === 0) {
              break;
            }

            const activeUserIds = await this.filterActiveUserIds(
              workspaceId,
              chunk.map((row) => trimText(row.userId)),
            );

            for (const row of chunk) {
              const userId = trimText(row.userId);

              if (!activeUserIds.has(userId)) {
                continue;
              }

              if (!matchesAllSearchTokens(row, tokens)) {
                continue;
              }

              const option = this.toSellerOption(row);

              if (option !== null) {
                matched.push(option);
              }

              if (matched.length >= neededCount) {
                break;
              }
            }

            if (chunk.length < CHUNK_SCAN_SIZE) {
              break;
            }

            scanSkip += CHUNK_SCAN_SIZE;
          }

          const page = matched.slice(offset, offset + limit);
          const hasMore = matched.length > offset + limit;
          const selectedOption = UUID_PATTERN.test(selectedIdRaw)
            ? await this.resolveActiveSellerInScope({
                transactionScope: scope,
                workspaceId,
                roleId,
                workspaceMemberId: selectedIdRaw,
              })
            : null;

          return {
            success: true as const,
            options: page,
            nextOffset: hasMore ? offset + page.length : null,
            selectedOption,
          };
        }),
      authContext,
    );
  }
}
