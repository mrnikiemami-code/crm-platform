/* @license Enterprise */

import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import * as crypto from 'crypto';

import { isNonEmptyString } from '@sniptt/guards';
import { isDefined } from 'twenty-shared/utils';
import { IsNull, Repository } from 'typeorm';
import { v4 } from 'uuid';

import {
  AppTokenEntity,
  AppTokenType,
} from 'src/engine/core-modules/app-token/app-token.entity';
import {
  ENTERPRISE_JWT_DEV_PUBLIC_KEY,
  ENTERPRISE_JWT_PUBLIC_KEY,
} from 'src/engine/core-modules/enterprise/constants/enterprise-public-key.constant';
import {
  type EnterpriseKeyPayload,
  type EnterpriseLicenseInfo,
  type EnterpriseValidityPayload,
} from 'src/engine/core-modules/enterprise/types/organization-key-payload.type';
import { CRM_ENTERPRISE_ENABLED } from 'src/engine/core-modules/twenty-config/constants/crm-enterprise-distribution.constant';
import { NodeEnvironment } from 'src/engine/core-modules/twenty-config/interfaces/node-environment.interface';
import {
  ConfigVariableException,
  ConfigVariableExceptionCode,
} from 'src/engine/core-modules/twenty-config/twenty-config.exception';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { UserWorkspaceEntity } from 'src/engine/core-modules/user-workspace/user-workspace.entity';

@Injectable()
export class EnterprisePlanService implements OnModuleInit {
  private readonly logger = new Logger(EnterprisePlanService.name);
  private cachedValidityPayload: EnterpriseValidityPayload | null = null;
  private cachedKeyPayload: EnterpriseKeyPayload | null = null;

  static readonly ENTERPRISE_KEY_BOUND_TO_ANOTHER_SERVER_CODE =
    'ENTERPRISE_KEY_BOUND_TO_ANOTHER_SERVER';

  static readonly ENTERPRISE_VALIDITY_TOKEN_RATE_LIMITED_CODE =
    'ENTERPRISE_VALIDITY_TOKEN_RATE_LIMITED';

  constructor(
    private readonly twentyConfigService: TwentyConfigService,
    @InjectRepository(AppTokenEntity)
    private readonly appTokenRepository: Repository<AppTokenEntity>,
    @InjectRepository(UserWorkspaceEntity)
    private readonly userWorkspaceRepository: Repository<UserWorkspaceEntity>,
  ) {}

  async onModuleInit() {
    if (!CRM_ENTERPRISE_ENABLED) {
      return;
    }

    this.refreshKeyPayload();
    await this.loadValidityToken();
  }

  private refreshKeyPayload(): void {
    const enterpriseKey = this.twentyConfigService.get('ENTERPRISE_KEY');

    if (!enterpriseKey) {
      this.cachedKeyPayload = null;

      return;
    }

    const payload = this.verifyJwt<EnterpriseKeyPayload>(enterpriseKey);

    this.cachedKeyPayload = payload;
  }

  private async loadValidityToken(): Promise<void> {
    try {
      const dbToken = await this.appTokenRepository.findOne({
        where: {
          type: AppTokenType.EnterpriseValidityToken,
          userId: IsNull(),
          workspaceId: IsNull(),
          revokedAt: IsNull(),
        },
        order: { createdAt: 'DESC' },
      });

      const tokenValue =
        dbToken?.value ??
        this.twentyConfigService.get('ENTERPRISE_VALIDITY_TOKEN');

      if (!tokenValue) {
        this.cachedValidityPayload = null;

        return;
      }

      const payload = this.verifyJwt<EnterpriseValidityPayload>(tokenValue);

      if (payload && payload.status === 'valid') {
        this.cachedValidityPayload = payload;
      } else {
        this.cachedValidityPayload = null;
      }
    } catch (error) {
      this.logger.warn(
        `Failed to load validity token: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      this.cachedValidityPayload = null;
    }
  }

  // LOCAL TESTING ONLY - never commit. The Enterprise license permits
  // modification for development and testing without a subscription;
  // production use requires a valid Commercial Subscription.
  private isDevelopmentTestingOverrideEnabled(): boolean {
    return false;
  }

  hasValidSignedEnterpriseKey(): boolean {
    if (!CRM_ENTERPRISE_ENABLED) {
      return false;
    }

    if (this.isDevelopmentTestingOverrideEnabled()) {
      return true;
    }

    this.refreshKeyPayload();
    return isDefined(this.cachedKeyPayload);
  }

  hasValidEnterpriseValidityToken(): boolean {
    if (!CRM_ENTERPRISE_ENABLED) {
      return false;
    }

    if (this.isDevelopmentTestingOverrideEnabled()) {
      return true;
    }

    if (isDefined(this.cachedValidityPayload)) {
      const now = Math.floor(Date.now() / 1000);

      return this.cachedValidityPayload.exp > now;
    }

    return false;
  }

  isValid(): boolean {
    return this.hasValidEnterpriseValidityToken();
  }

  isValidEnterpriseKeyFormat(key: string): boolean {
    return this.verifyJwt<EnterpriseKeyPayload>(key) !== null;
  }

  async getLicenseInfo(): Promise<EnterpriseLicenseInfo> {
    if (CRM_ENTERPRISE_ENABLED) {
      this.refreshKeyPayload();
      await this.loadValidityToken();
    }

    if (CRM_ENTERPRISE_ENABLED && isDefined(this.cachedValidityPayload)) {
      const now = Math.floor(Date.now() / 1000);

      return {
        isValid: this.cachedValidityPayload.exp > now,
        licensee: this.cachedKeyPayload?.licensee ?? null,
        expiresAt: new Date(this.cachedValidityPayload.exp * 1000),
        subscriptionId: this.cachedValidityPayload.sub,
      };
    }

    return {
      isValid: false,
      licensee: null,
      expiresAt: null,
      subscriptionId: null,
    };
  }

  async setEnterpriseKey(enterpriseKey: string): Promise<void> {
    if (!CRM_ENTERPRISE_ENABLED) {
      throw new ConfigVariableException(
        'Enterprise is disabled in this distribution.',
        ConfigVariableExceptionCode.VALIDATION_FAILED,
      );
    }

    try {
      await this.twentyConfigService.set('ENTERPRISE_KEY', enterpriseKey);
    } catch (error) {
      if (
        error instanceof ConfigVariableException &&
        error.code === ConfigVariableExceptionCode.DATABASE_CONFIG_DISABLED
      ) {
        throw new ConfigVariableException(
          'IS_CONFIG_VARIABLES_IN_DB_ENABLED is false on your server. ' +
            'Please add ENTERPRISE_KEY to your .env file manually.',
          ConfigVariableExceptionCode.DATABASE_CONFIG_DISABLED,
        );
      }

      throw error;
    }
  }

  // This distribution has no remote Enterprise client. Legacy configuration
  // cannot re-enable outbound checks. Local signature and expiry rules still
  // apply, and a missing renewal must never count as a successful refresh.
  getLastRefreshRejectionCode(): string | null {
    return null;
  }

  async refreshValidityToken(): Promise<boolean> {
    return false;
  }

  // Self-hosted pricing is per user: a user who belongs to several workspaces
  // on the same instance only counts as one seat.
  async getBillableSeatCount(): Promise<number> {
    const result = await this.userWorkspaceRepository
      .createQueryBuilder('userWorkspace')
      .select('COUNT(DISTINCT "userWorkspace"."userId")', 'distinctUserCount')
      .where('"userWorkspace"."deletedAt" IS NULL')
      .getRawOne<{ distinctUserCount: string }>();

    return Math.max(1, Number(result?.distinctUserCount ?? 0));
  }

  async reportSeats(_seatCount: number): Promise<boolean> {
    return false;
  }

  async releaseServerBinding(): Promise<boolean> {
    return false;
  }

  async getSubscriptionStatus(): Promise<{
    status: string;
    licensee: string | null;
    expiresAt: Date | null;
    cancelAt: Date | null;
    currentPeriodEnd: Date | null;
    isCancellationScheduled: boolean;
  } | null> {
    return null;
  }

  async getPortalUrl(_returnUrl?: string): Promise<string | null> {
    return null;
  }

  async getCheckoutUrl(
    _billingInterval: 'monthly' | 'yearly' = 'monthly',
    _seatCount: number,
  ): Promise<string | null> {
    return null;
  }

  async getOrCreateServerId(): Promise<string | null> {
    const existingServerId = this.twentyConfigService.get('SERVER_ID');

    if (isNonEmptyString(existingServerId)) {
      return existingServerId;
    }

    const newServerId = v4();

    try {
      await this.twentyConfigService.set('SERVER_ID', newServerId);

      return newServerId;
    } catch (error) {
      this.logger.warn(
        `Could not persist a generated SERVER_ID: ${error instanceof Error ? error.message : 'Unknown error'}. Set SERVER_ID in your .env file.`,
      );

      return null;
    }
  }

  // In development and Jest integration tests, tries both keys so production keys
  // work locally
  private getPublicKeysToTry(): string[] {
    const nodeEnv = this.twentyConfigService.get('NODE_ENV');

    if (
      nodeEnv === NodeEnvironment.DEVELOPMENT ||
      nodeEnv === NodeEnvironment.TEST
    ) {
      return [ENTERPRISE_JWT_PUBLIC_KEY, ENTERPRISE_JWT_DEV_PUBLIC_KEY];
    }

    return [ENTERPRISE_JWT_PUBLIC_KEY];
  }

  private verifyJwt<T extends Record<string, unknown>>(
    token: string,
  ): T | null {
    try {
      const parts = token.split('.');

      if (parts.length !== 3) {
        return null;
      }

      const [encodedHeader, encodedPayload, signature] = parts;
      const signingInput = `${encodedHeader}.${encodedPayload}`;

      const signatureBuffer = Buffer.from(
        signature.replace(/-/g, '+').replace(/_/g, '/') +
          '='.repeat((4 - (signature.length % 4)) % 4),
        'base64',
      );

      const publicKeys = this.getPublicKeysToTry();

      for (const publicKey of publicKeys) {
        const isValid = crypto.verify(
          'sha256',
          Buffer.from(signingInput),
          {
            key: publicKey,
            padding: crypto.constants.RSA_PKCS1_PADDING,
          },
          signatureBuffer,
        );

        if (isValid) {
          const payloadStr = Buffer.from(
            encodedPayload.replace(/-/g, '+').replace(/_/g, '/') +
              '='.repeat((4 - (encodedPayload.length % 4)) % 4),
            'base64',
          ).toString('utf-8');

          return JSON.parse(payloadStr) as T;
        }
      }

      return null;
    } catch {
      return null;
    }
  }
}
