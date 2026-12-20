import { Injectable, Optional } from '@nestjs/common';

import { ApplicationVariableEntity } from 'src/engine/core-modules/application/application-variable/application-variable.entity';
import {
  ApplicationVariableEntityException,
  ApplicationVariableEntityExceptionCode,
} from 'src/engine/core-modules/application/application-variable/application-variable.exception';
import { ApplicationVariableEntityService } from 'src/engine/core-modules/application/application-variable/application-variable.service';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { plaintextStringSchema } from 'src/engine/core-modules/secret-encryption/branded-strings/plaintext-string.type';
import { SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import { InjectWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/inject-workspace-scoped-repository.decorator';
import { WorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/workspace-scoped-repository';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import {
  EMPTY_QUOTATION_ISSUER_PROFILE,
  QUOTATION_APPLICATION_UNIVERSAL_IDENTIFIER,
  QUOTATION_ISSUER_VARIABLE_DEFINITIONS,
  QUOTATION_ISSUER_VARIABLE_KEYS,
  extractAllowlistedIssuerProfile,
  issuerProfileToVariableValues,
  parseQuotationIssuerProfileInput,
  type QuotationIssuerProfile,
} from 'src/modules/quotation/utils/quotation-issuer-profile.util';

export type QuotationIssuerProfileReadOutcome =
  | {
      kind: 'OK';
      profile: QuotationIssuerProfile;
      canManage: boolean;
    }
  | {
      kind: 'REFUSED';
      code: string;
      message: string;
    };

export type QuotationIssuerProfileSaveOutcome =
  | {
      kind: 'OK';
      profile: QuotationIssuerProfile;
      canManage: true;
      message: string;
    }
  | {
      kind: 'REFUSED';
      code: string;
      message: string;
    };

@Injectable()
export class QuotationIssuerAuthorityService {
  constructor(
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly applicationVariableEntityService: ApplicationVariableEntityService,
    private readonly workspaceOrmManager: WorkspaceOrmManager,
    private readonly quotationPermissionService: QuotationPermissionService,
    @Optional()
    @InjectWorkspaceScopedRepository(ApplicationVariableEntity)
    private readonly applicationVariableRepository?: WorkspaceScopedRepository<ApplicationVariableEntity>,
    @Optional()
    private readonly secretEncryptionService?: SecretEncryptionService,
  ) {}

  private async resolveInstalledApplicationId(
    workspaceId: string,
  ): Promise<string | null> {
    const { flatApplicationMaps } =
      await this.workspaceCacheService.getOrRecompute(workspaceId, [
        'flatApplicationMaps',
      ]);

    const installed = Object.values(flatApplicationMaps.byId).find(
      (app) =>
        app !== undefined &&
        !app.deletedAt &&
        app.universalIdentifier === QUOTATION_APPLICATION_UNIVERSAL_IDENTIFIER,
    );

    return installed?.id ?? null;
  }

  private async canReadWorkspaceProfile(
    authContext: WorkspaceAuthContext,
  ): Promise<boolean> {
    if (authContext.type === 'system') {
      return true;
    }

    if (authContext.type === 'application') {
      return (
        authContext.application.universalIdentifier ===
        QUOTATION_APPLICATION_UNIVERSAL_IDENTIFIER
      );
    }

    if (authContext.type === 'user' || authContext.type === 'apiKey') {
      const roleId =
        await this.quotationPermissionService.resolveRoleId(authContext);

      return roleId !== null;
    }

    return false;
  }

  async canManageProfile(authContext: WorkspaceAuthContext): Promise<boolean> {
    if (authContext.type !== 'user') {
      return false;
    }

    const authority =
      await this.quotationPermissionService.resolveSettingsAuthority(
        authContext,
        'taxPolicy',
      );

    return authority === 'SETTINGS_ROLE';
  }

  // Reads only the 5 allowlisted workspace-scoped issuer keys; never returns a raw env map.
  async readProfileForWorkspace(
    workspaceId: string,
  ): Promise<QuotationIssuerProfile> {
    const applicationId = await this.resolveInstalledApplicationId(workspaceId);

    if (applicationId === null) {
      return { ...EMPTY_QUOTATION_ISSUER_PROFILE };
    }

    const publicVariables =
      await this.applicationVariableEntityService.getPublicEnvVariables({
        workspaceId,
        applicationId,
      });

    return extractAllowlistedIssuerProfile(publicVariables);
  }

  async getProfile(
    authContext: WorkspaceAuthContext,
  ): Promise<QuotationIssuerProfileReadOutcome> {
    if (!(await this.canReadWorkspaceProfile(authContext))) {
      return {
        kind: 'REFUSED',
        code: 'PERMISSION_MISSING',
        message: 'مجوز خواندن مشخصات صادرکننده در این فضای کاری وجود ندارد.',
      };
    }

    const [profile, canManage] = await Promise.all([
      this.readProfileForWorkspace(authContext.workspace.id),
      this.canManageProfile(authContext),
    ]);

    return {
      kind: 'OK',
      profile,
      canManage,
    };
  }

  async saveProfile(
    rawInput: unknown,
    authContext: WorkspaceAuthContext,
  ): Promise<QuotationIssuerProfileSaveOutcome> {
    if (!(await this.canManageProfile(authContext))) {
      return {
        kind: 'REFUSED',
        code: 'ISSUER_SETTINGS_FORBIDDEN',
        message:
          'تغییر مشخصات حقوقی صادرکننده فقط برای مدیر تنظیمات فضای کاری مجاز است.',
      };
    }

    const parsed = parseQuotationIssuerProfileInput(rawInput);

    if (!parsed.ok) {
      return {
        kind: 'REFUSED',
        code: parsed.code,
        message: parsed.message,
      };
    }

    const workspaceId = authContext.workspace.id;
    const applicationId = await this.resolveInstalledApplicationId(workspaceId);

    if (applicationId === null) {
      return {
        kind: 'REFUSED',
        code: 'QUOTATION_APP_NOT_INSTALLED',
        message: 'اپ پیش‌فاکتور در این فضای کاری نصب نشده است.',
      };
    }

    const valuesByKey = issuerProfileToVariableValues(parsed.value);

    try {
      await this.workspaceOrmManager.executeInWorkspaceContext(
        () =>
          this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
            await scope.executeRawQuery(
              'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
              [JSON.stringify(['quotation-issuer-profile', workspaceId])],
            );

            for (const key of QUOTATION_ISSUER_VARIABLE_KEYS) {
              const plainTextValue = plaintextStringSchema.parse(
                valuesByKey[key],
              );

              try {
                await this.applicationVariableEntityService.update({
                  key,
                  plainTextValue,
                  applicationId,
                  workspaceId,
                });
              } catch (error) {
                if (
                  error instanceof ApplicationVariableEntityException &&
                  error.code ===
                    ApplicationVariableEntityExceptionCode.APPLICATION_VARIABLE_NOT_FOUND &&
                  this.applicationVariableRepository &&
                  this.secretEncryptionService
                ) {
                  const definition = QUOTATION_ISSUER_VARIABLE_DEFINITIONS[key];

                  await this.applicationVariableRepository.insert(workspaceId, {
                    key,
                    value: this.secretEncryptionService.encryptVersioned(
                      plainTextValue,
                      { workspaceId },
                    ),
                    description: definition.description,
                    isSecret: false,
                    universalIdentifier: definition.universalIdentifier,
                    applicationId,
                  });
                  await this.workspaceCacheService.invalidateAndRecompute(
                    workspaceId,
                    ['applicationVariableMaps'],
                  );
                } else {
                  throw error;
                }
              }
            }
          }),
        authContext,
      );
    } catch {
      return {
        kind: 'REFUSED',
        code: 'ISSUER_PROFILE_PERSIST_FAILED',
        message:
          'ذخیره مشخصات حقوقی صادرکننده انجام نشد؛ از به‌روز بودن اپ پیش‌فاکتور اطمینان حاصل کنید.',
      };
    }

    const refreshed = await this.readProfileForWorkspace(workspaceId);

    return {
      kind: 'OK',
      profile: refreshed,
      canManage: true,
      message: 'مشخصات حقوقی صادرکننده ذخیره شد.',
    };
  }
}
