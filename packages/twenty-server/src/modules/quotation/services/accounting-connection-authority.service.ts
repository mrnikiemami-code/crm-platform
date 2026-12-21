import { randomUUID } from 'node:crypto';
import { Injectable, Optional } from '@nestjs/common';
import { isNonEmptyString } from '@sniptt/guards';
import { ILike, In, IsNull, LessThanOrEqual, MoreThan, MoreThanOrEqual } from 'typeorm';
import { isDefined } from 'twenty-shared/utils';

import { type ActorMetadata, FieldActorSource } from 'twenty-shared/types';

import { buildCreatedByFromApiKey } from 'src/engine/core-modules/actor/utils/build-created-by-from-api-key.util';
import { buildCreatedByFromApplication } from 'src/engine/core-modules/actor/utils/build-created-by-from-application.util';
import { buildCreatedByFromFullNameMetadata } from 'src/engine/core-modules/actor/utils/build-created-by-from-full-name-metadata.util';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type WorkspaceRepository } from 'src/engine/twenty-orm/repository/workspace-repository';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { exactLong } from 'src/modules/quotation/services/accounting-customer-finance.service';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import { QuotationSellerAuthorityService } from 'src/modules/quotation/services/quotation-seller-authority.service';
import {
  type AccountingConnectionOutcome,
  type AccountingConnectionView,
  type AccountingHealthView,
  type SaveAccountingConnectionInput,
  type WorkspaceAccountingConnectionRow,
} from 'src/modules/quotation/types/accounting-connection.type';
import {
  accountingConnectionColumnsFromSettings,
  isKnownAccountingAdapterId,
  parseAccountingConnectionSettings,
  type AccountingConnectionSettings,
} from 'src/modules/quotation/utils/accounting-connection-settings.util';
import { accountingAdapterContract } from 'src/modules/quotation/utils/accounting-adapter-contract.util';
import { readPrivateDestinationAllowlist } from 'src/modules/quotation/utils/accounting-destination-policy.util';
import { AccountingDestinationProbeService } from 'src/modules/quotation/services/accounting-destination-probe.service';
import { type TaxSettingsAuthority } from 'src/modules/quotation/types/tax-policy.type';
import { acquireAccountingConnectionExclusiveLock } from 'src/modules/quotation/utils/accounting-connection-lock.util';
import { isValidWorkspaceDefaultConnection } from 'src/modules/quotation/utils/resolve-accounting-destination.util';
import { normalizePriceValidity } from 'src/modules/quotation/services/price-list-policy';
import { readPriceListVersions } from 'src/modules/quotation/utils/price-list-version-read.util';
import {
  resolveQuotationCatalogPrice,
  type QuotationPricingItem,
  type QuotationPricingList,
  type QuotationPricingMember,
} from 'src/modules/quotation/services/quotation-price-resolution.policy';
import {
  collectObservedTierAmounts,
  documentedSourceStatus,
  EMPTY_PRICE_TIER_MAPPING_DOCUMENT,
  hasInvalidTierSampleAmount,
  hasObservedTierSampleInput,
  isPriceTierMappingBindingStale,
  mergeFinancialSettingsWithPriceTierMapping,
  parsePriceTierMappingDocument,
  priceTierMappingRevision,
  readConnectionCommercialCurrency,
  readPriceTierMappingFromFinancialSettings,
  sourceTierKey,
  type PriceTierMappingDocument,
  type TierSampleObservationInput,
} from 'src/modules/quotation/utils/price-tier-mapping.util';
import {
  EMPTY_VISITOR_MAPPING_DOCUMENT,
  isVisitorMappingBindingStale,
  isVisitorMappingCrossDestination,
  mergeFinancialSettingsWithVisitorMapping,
  parseVisitorMappingDocument,
  readVisitorMappingFromFinancialSettings,
  visitorMappingRevision,
  type VisitorMappingDocument,
} from 'src/modules/quotation/utils/visitor-mapping.util';
import {
  belongsToConnection,
  isUuid,
  parseSalesRepresentativeEntries,
  readSalesRepresentativeDirectory,
  salesRepresentativeDirectoryRevision,
} from 'src/modules/quotation/utils/sales-representative-directory.util';

const CONNECTION_COLUMNS = {
  id: true,
  name: true,
  adapterId: true,
  adapterVersion: true,
  capabilities: true,
  isActive: true,
  isDefault: true,
  baseUrl: true,
  remoteUserId: true,
  defaultStorageId: true,
  moneyUnit: true,
  transportApproved: true,
  specialCodes: true,
  financialSettings: true,
  healthState: true,
  lastHealthCheckAt: true,
  lastHealthMessage: true,
  verificationState: true,
  datasetBindingId: true,
  priceGroupMappings: true,
} as const;

const refused = (
  code: string,
  message: string,
): AccountingConnectionOutcome => ({ kind: 'REFUSED', code, message });

const pricingDayStamp = (value: string | Date | null): string | null =>
  value instanceof Date ? value.toISOString().slice(0, 10) : value;

const isActiveCommercialList = (
  list: QuotationPricingList,
  currencyCode: string,
  pricingDay: string,
): boolean => {
  if (
    !list.isActive ||
    !list.code?.trim() ||
    list.currencyCode !== currencyCode
  ) {
    return false;
  }

  try {
    const validity = normalizePriceValidity(
      pricingDayStamp(list.validFrom),
      pricingDayStamp(list.validTo),
    );

    return (
      (validity.validFrom === null || validity.validFrom <= pricingDay) &&
      (validity.validTo === null || validity.validTo >= pricingDay)
    );
  } catch {
    return false;
  }
};

// A stored timestamp comes back as a Date from the ORM, and a legacy row may hold a
// value written before a column existed; neither may crash a read of the destination.
const readText = (value: unknown): string => {
  if (typeof value === 'string') {
    return value.trim();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  return '';
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readSpecialCodes = (
  value: unknown,
): AccountingConnectionSettings['specialCodes'] => {
  const raw = asRecord(value) ?? {};
  const mappings = asRecord(raw.taxPolicyMappings) ?? {};
  const rawRowCodes = asRecord(raw.specialItemCodes) ?? {};
  const specialItemCodes = Object.fromEntries(
    Object.entries(rawRowCodes).flatMap(([key, entry]) =>
      (key === 'discount' || key === 'duty' || key === 'tax') &&
      typeof entry === 'string' &&
      /^\d+$/.test(entry.trim())
        ? [[key, entry.trim()]]
        : [],
    ),
  );

  return {
    discount: raw.discount === true,
    duty: raw.duty === true,
    tax: raw.tax === true,
    ...(Object.keys(specialItemCodes).length === 0 ? {} : { specialItemCodes }),
    ...(Object.keys(mappings).length === 0
      ? {}
      : {
          taxPolicyMappings: Object.fromEntries(
            Object.entries(mappings).flatMap(([key, entry]) =>
              typeof entry === 'string' && entry.trim() !== ''
                ? [[key.trim(), entry.trim()]]
                : [],
            ),
          ),
        }),
  };
};

const readMoneyUnit = (
  value: string | null,
): AccountingConnectionSettings['moneyUnit'] =>
  value === 'RIAL' || value === 'TOMAN' ? value : 'UNCONFIRMED';

const readFinancialSettings = (
  value: unknown,
): AccountingConnectionSettings['financial'] => {
  const raw = asRecord(value) ?? {};
  const baseCurrency =
    typeof raw.baseCurrency === 'string' && /^[A-Z]{3}$/.test(raw.baseCurrency)
      ? raw.baseCurrency
      : 'IRR';
  const conversionRate =
    typeof raw.conversionRate === 'string' &&
    /^(0|[1-9]\d*)(\.\d{1,6})?$/.test(raw.conversionRate) &&
    Number(raw.conversionRate) > 0
      ? raw.conversionRate
      : '';
  const rawMappings = asRecord(raw.currencyMappings) ?? {};
  const currencyMappings = Object.fromEntries(
    Object.entries(rawMappings).flatMap(([key, entry]) =>
      typeof entry === 'string' && entry.trim() !== ''
        ? [[key.trim(), entry.trim()]]
        : [],
    ),
  );
  const profile = raw.mockProfile;

  return {
    baseCurrency,
    currencyMappings,
    conversionRate,
    mockProfile:
      profile === 'CODED' ||
      profile === 'AMOUNT' ||
      profile === 'AGGREGATE' ||
      profile === 'TAX_ONLY' ||
      profile === 'NO_TAX' ||
      profile === 'PARTY_UAT' ||
      profile === 'SIMPLE'
        ? profile
        : 'SIMPLE',
  };
};

const toView = (
  row: WorkspaceAccountingConnectionRow,
): AccountingConnectionView => ({
  recordId: row.id,
  name: readText(row.name) || readText(row.adapterId),
  adapterId: readText(row.adapterId),
  adapterVersion: readText(row.adapterVersion) || null,
  isActive: row.isActive !== false,
  // Default is opt-in only. A missing/legacy column reads as false so old workspaces never
  // silently gain a destination from row order.
  isDefault: row.isDefault === true,
  settings: {
    baseUrl: readText(row.baseUrl),
    remoteUserId: readText(row.remoteUserId),
    defaultStorageId: readText(row.defaultStorageId),
    moneyUnit: readMoneyUnit(row.moneyUnit),
    transportApproved: row.transportApproved === true,
    specialCodes: readSpecialCodes(row.specialCodes),
    financial: readFinancialSettings(row.financialSettings),
  },
  capabilities: row.capabilities ?? null,
  healthState: readText(row.healthState) || 'UNKNOWN',
  lastHealthCheckAt: readText(row.lastHealthCheckAt) || null,
  lastHealthMessage: readText(row.lastHealthMessage) || null,
  verificationState: readText(row.verificationState) || 'LIVE_UNVERIFIED',
});

const normalizeActor = (actor: ActorMetadata): ActorMetadata => {
  const name = (actor.name ?? '').trim();

  return {
    source: actor.source,
    name: name === '' ? actor.source : name,
    workspaceMemberId: actor.workspaceMemberId ?? null,
    context: actor.context ?? {},
  };
};

// The authority and the only writer for the workspace accounting destination.
//
// WHY THE WRITE LIVES ON THE SERVER: a destination address and an amount unit decide
// where money-bearing documents will later travel, so the decision to change them must
// be made where the caller's workspace role is provable — not in a browser panel and not
// in an app identity that any member's front component can borrow. The public GraphQL
// mutations are closed by the pre-query guard; a person's save arrives here, through the
// REST boundary, and an admin is the only person that boundary admits.
//
// Reads stay open to every authenticated member: seeing which destination the workspace
// is configured for is not a financial decision.
@Injectable()
export class AccountingConnectionAuthorityService {
  constructor(
    private readonly workspaceOrmManager: WorkspaceOrmManager,
    private readonly quotationPermissionService: QuotationPermissionService,
    private readonly destinationProbe: AccountingDestinationProbeService,
    @Optional()
    private readonly quotationSellerAuthorityService?: QuotationSellerAuthorityService,
  ) {}

  private connectionRepositoryForActor(
    scope: WorkspaceTransactionScope,
    _authContext: WorkspaceAuthContext,
    role: string,
  ) {
    return scope.getRepository<WorkspaceAccountingConnectionRow>(
      'accountingConnection',
      { unionOf: [role] },
    );
  }

  private clearedPriceTierFinancialSettings(
    financialSettings: unknown,
  ): Record<string, unknown> {
    const nowIso = new Date().toISOString();
    const withClearedTier = mergeFinancialSettingsWithPriceTierMapping(
      asRecord(financialSettings) ?? {},
      financialSettings,
      {
        ...EMPTY_PRICE_TIER_MAPPING_DOCUMENT,
        updatedAt: nowIso,
      },
    );

    return {
      ...mergeFinancialSettingsWithVisitorMapping(
        withClearedTier,
        withClearedTier,
        {
          ...EMPTY_VISITOR_MAPPING_DOCUMENT,
          updatedAt: nowIso,
        },
      ),
      priceTierMappingRevision: randomUUID(),
      visitorMappingRevision: randomUUID(),
    };
  }

  // `null` means "this caller did not prove settings authority". Nothing here falls
  // back to allowing: a failed role lookup is a refusal.
  async resolveAuthority(
    authContext: WorkspaceAuthContext,
  ): Promise<TaxSettingsAuthority | null> {
    return this.quotationPermissionService.resolveSettingsAuthority(
      authContext,
      'accountingConnection',
    );
  }

  async listConnections(
    authContext: WorkspaceAuthContext,
  ): Promise<AccountingConnectionOutcome> {
    return this.inWorkspace(authContext, async () => {
      const repository = this.repository();

      return {
        kind: 'OK',
        connections: await this.findAll(repository),
        message: 'اتصال‌های حسابداری خوانده شد',
      };
    });
  }

  async saveConnection(
    input: SaveAccountingConnectionInput,
    authContext: WorkspaceAuthContext,
  ): Promise<AccountingConnectionOutcome> {
    const authority = await this.resolveAuthority(authContext);

    if (authority === null) {
      return refused(
        'ACCOUNTING_SETTINGS_FORBIDDEN',
        'تغییر تنظیمات حسابداری فقط برای مدیر فضای کاری یا هویت برنامهٔ مجاز انجام می‌شود',
      );
    }

    const name = input.name.trim();
    const adapterId = input.adapterId.trim();

    if (name === '') {
      return refused('INVALID_INPUT', 'نام اتصال را وارد کنید');
    }

    // An adapter that does not exist cannot be "ready to send": storing its id would
    // advertise a destination nothing can talk to.
    if (!isKnownAccountingAdapterId(adapterId)) {
      return refused(
        'ADAPTER_UNKNOWN',
        'نرم‌افزار انتخاب‌شده آداپتور عملیاتی ندارد',
      );
    }

    const settings = parseAccountingConnectionSettings(input.settings, {
      privateDestinationAllowlist: readPrivateDestinationAllowlist(),
      adapterId,
    });

    if (!settings.ok) {
      return refused(settings.code, settings.message);
    }

    // Capabilities come from the adapter contract, never from the request: an authorized
    // caller must not be able to rewrite what the destination can do just by saving. A mock
    // may name one of the closed test profiles, and the profile is expanded here.
    const contract = accountingAdapterContract(adapterId, {
      mockProfile: settings.value.financial.mockProfile,
    });

    if (contract === null) {
      return refused(
        'ADAPTER_UNKNOWN',
        'نرم‌افزار انتخاب‌شده آداپتور عملیاتی ندارد',
      );
    }

    const actor = this.actorFor(authContext);

    return this.inWorkspace(authContext, () =>
      this.runLocked(async (scope) => {
        const repository =
          scope.getRepository<WorkspaceAccountingConnectionRow>(
            'accountingConnection',
            { shouldBypassPermissionChecks: true },
          );
        const existing =
          input.recordId === null
            ? null
            : await repository.findOne({
                where: { id: input.recordId },
                select: CONNECTION_COLUMNS,
              });

        if (input.recordId !== null && existing === null) {
          return refused(
            'ACCOUNTING_CONNECTION_NOT_FOUND',
            'اتصال حسابداری انتخاب‌شده پیدا نشد',
          );
        }

        // A bound connection owns its remote identities and its history. Repointing
        // it to another vendor or dataset would silently reinterpret every mapping.
        if (
          existing !== null &&
          (readText(existing.adapterId) !== adapterId ||
            readText(existing.baseUrl).replace(/\/+$/, '') !==
              settings.value.baseUrl ||
            (adapterId === 'asan' &&
              readText(existing.remoteUserId) !==
                settings.value.remoteUserId) ||
            (adapterId === 'mock' &&
              readFinancialSettings(existing.financialSettings).mockProfile !==
                settings.value.financial.mockProfile) ||
            (readMoneyUnit(existing.moneyUnit) !== 'UNCONFIRMED' &&
              readMoneyUnit(existing.moneyUnit) !== settings.value.moneyUnit))
        ) {
          if (readText(existing.datasetBindingId))
            return refused(
              'ACCOUNTING_DATASET_REBIND_REQUIRED',
              'هویت مجموعه داده این اتصال قفل شده است؛ اتصال جدید ایجاد کنید.',
            );
          for (const object of [
            'accountingItemLink',
            'accountingPartyLink',
            'accountingSyncOperation',
          ]) {
            const history = scope.getRepository<{
              id: string;
              connectionId: string;
            }>(object, { shouldBypassPermissionChecks: true });
            const linked = await history.findOne({
              where: { connectionId: existing.id },
              withDeleted: true,
              select: { id: true },
            });
            if (linked !== null) {
              return refused(
                'ACCOUNTING_DATASET_REBIND_REQUIRED',
                'این اتصال دارای سوابق است؛ برای تغییر مقصد، هویت داده یا واحد پول، اتصال جدید ایجاد کنید.',
              );
            }
          }
        }

        const affectedRecordId = existing?.id ?? randomUUID();
        const columns = accountingConnectionColumnsFromSettings(settings.value);
        const mappingIdentityUnchanged =
          existing === null ||
          (readText(existing.adapterVersion) === contract.contractVersion &&
            readText(existing.adapterId) === adapterId &&
            readText(existing.baseUrl).replace(/\/+$/, '') ===
              settings.value.baseUrl &&
            (adapterId !== 'asan' ||
              readText(existing.remoteUserId) ===
                settings.value.remoteUserId) &&
            (adapterId !== 'mock' ||
              readFinancialSettings(existing.financialSettings).mockProfile ===
                settings.value.financial.mockProfile) &&
            readMoneyUnit(existing.moneyUnit) === settings.value.moneyUnit &&
            readConnectionCommercialCurrency(existing.financialSettings) ===
              readConnectionCommercialCurrency(settings.value.financial));
        const nextFinancialSettings = mergeFinancialSettingsWithVisitorMapping(
          mergeFinancialSettingsWithPriceTierMapping(
            settings.value.financial as unknown as Record<string, unknown>,
            existing?.financialSettings ?? null,
          ),
          existing?.financialSettings ?? null,
        );
        // An identity or currency change invalidates old mappings without
        // discarding newly submitted settings or reinterpreting old amounts.
        columns.financialSettings = mappingIdentityUnchanged
          ? nextFinancialSettings
          : this.clearedPriceTierFinancialSettings(nextFinancialSettings);
        const values = {
          name,
          adapterId,
          adapterVersion: contract.contractVersion,
          capabilities: contract.capabilities,
          ...columns,
          // A live adapter has still not answered: only a real read from the vendor
          // turns "unverified" into "verified", never a save.
          verificationState: contract.isLive ? 'LIVE_UNVERIFIED' : 'MOCK',
        };

        if (existing === null) {
          await repository.insert({
            id: affectedRecordId,
            ...values,
            isActive: true,
            // New rows are never auto-promoted: an authorized set-default must opt in.
            isDefault: false,
            createdBy: actor,
            updatedBy: actor,
          } as never);
        } else {
          await repository.update({ id: existing.id }, {
            ...values,
            updatedBy: actor,
          } as never);
        }

        return {
          kind: 'OK' as const,
          connections: await this.findAll(repository),
          affectedRecordId,
          message:
            existing === null
              ? 'اتصال حسابداری ثبت شد؛ ارسال مالی همچنان غیرفعال است'
              : 'تنظیمات اتصال حسابداری ذخیره شد؛ ارسال مالی همچنان غیرفعال است',
        };
      }),
    );
  }

  // Exactly one active workspace default. Concurrent callers serialize under the advisory
  // lock so two set-default requests cannot leave two true flags. Inactive rows are refused;
  // old workspaces with every row false stay that way until this method runs.
  // Separate, explicit administrator attestation after independently approved G1
  // dataset verification. No network calls or automatic activation here.
  // The group identifier comes only from the stored vendor-owned observation.
  // A CRM price-list id is chosen explicitly by an authorized operator.
  private observedPriceGroup(sourceProfile: unknown): string | null {
    if (typeof sourceProfile !== 'string') return null;
    try {
      const group = JSON.parse(sourceProfile)?.sourceObservation;
      return group?.version === '1' &&
        typeof group.priceListId === 'string' &&
        /^(0|[1-9]\d{0,18})$/.test(group.priceListId)
        ? group.priceListId
        : null;
    } catch {
      return null;
    }
  }

  private parseGroupMappings(value: unknown): Record<string, string> | null {
    if (value == null) return {};
    if (typeof value !== 'object' || Array.isArray(value)) return null;
    const entries = Object.entries(value);
    if (
      entries.length > 1000 ||
      entries.some(
        ([key, id]) =>
          !/^(0|[1-9]\d{0,18})$/.test(key) ||
          typeof id !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            id,
          ),
      )
    )
      return null;
    return Object.fromEntries(entries) as Record<string, string>;
  }

  async resolveCustomerPriceList(
    input: {
      partyType: string;
      internalPartyId: string;
      connectionId?: string;
    },
    authContext: WorkspaceAuthContext,
  ) {
    if (authContext.type !== 'user' && authContext.type !== 'apiKey')
      return { success: false, code: 'FORBIDDEN' };
    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);
    if (
      !role ||
      !['PERSON', 'COMPANY'].includes(input.partyType) ||
      !input.internalPartyId
    )
      return { success: false, code: 'FORBIDDEN' };
    return this.inWorkspace(authContext, () =>
      this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
        const visible = await scope
          .getRepository<{ id: string }>(
            input.partyType === 'PERSON' ? 'person' : 'company',
            { unionOf: [role] },
          )
          .findOne({
            where: { id: input.internalPartyId },
            select: { id: true },
          });
        if (!visible) return { success: false, code: 'FORBIDDEN' };
        const destinations = await scope
          .getRepository<WorkspaceAccountingConnectionRow>(
            'accountingConnection',
            { shouldBypassPermissionChecks: true },
          )
          .find({
            where: input.connectionId
              ? { id: input.connectionId, isActive: true }
              : { isDefault: true, isActive: true },
            select: CONNECTION_COLUMNS,
            take: 2,
          });
        if (destinations.length > 1)
          return { success: false, code: 'ACCOUNTING_DESTINATION_REQUIRED' };
        const destination = destinations[0];
        if (!destination)
          return {
            success: true,
            groupId: null,
            priceListId: null,
            priceListName: null,
          };
        const links = await scope
          .getRepository<{
            id: string;
            sourceProfile: string;
            syncStatus: string;
            remoteVersion: string;
            deletedAt?: string | Date | null;
          }>('accountingPartyLink', { shouldBypassPermissionChecks: true })
          .find({
            where: {
              connectionId: destination.id,
              partyType: input.partyType,
              internalPartyId: input.internalPartyId,
            },
            withDeleted: true,
            take: 2,
          });
        if (
          links.length > 1 ||
          links[0]?.deletedAt ||
          (links[0] &&
            (links[0].syncStatus !== 'LINKED' || !links[0].remoteVersion))
        )
          return { success: false, code: 'ACCOUNTING_PARTY_IDENTITY_CONFLICT' };
        const groupId = this.observedPriceGroup(links[0]?.sourceProfile);
        const mappings = this.parseGroupMappings(
          destination.priceGroupMappings,
        );
        if (!mappings)
          return { success: false, code: 'PRICE_PROVENANCE_INVALID' };
        const listId = groupId === null ? null : (mappings[groupId] ?? null);
        if (!listId)
          return {
            success: true,
            groupId,
            priceListId: null,
            priceListName: null,
          };
        const currencyCode = readConnectionCommercialCurrency(
          destination.financialSettings,
        );
        if (!currencyCode)
          return { success: false, code: 'PRICE_COMMERCIAL_CURRENCY_MISSING' };
        const list = await scope
          .getRepository<QuotationPricingList & { name: string }>('priceList', {
            unionOf: [role],
          })
          .findOne({
            where: { id: listId, currencyCode, isActive: true },
            select: {
              id: true,
              name: true,
              code: true,
              currencyCode: true,
              isActive: true,
              validFrom: true,
              validTo: true,
            },
          });
        if (
          !list ||
          !isActiveCommercialList(
            list,
            currencyCode,
            new Date().toISOString().slice(0, 10),
          )
        )
          return { success: false, code: 'PRICE_PROVENANCE_INVALID' };
        return {
          success: true,
          groupId,
          priceListId: list.id,
          priceListName: list.name,
        };
      }),
    );
  }

  async mapCustomerPriceGroup(
    input: {
      connectionId: string;
      partyType: string;
      internalPartyId: string;
      priceListId: string;
      expectedGroupId: string;
    },
    authContext: WorkspaceAuthContext,
  ) {
    if (
      authContext.type !== 'user' ||
      (await this.resolveAuthority(authContext)) !== 'SETTINGS_ROLE'
    )
      return { success: false, code: 'FORBIDDEN' };
    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);
    if (
      !role ||
      !['PERSON', 'COMPANY'].includes(input.partyType) ||
      !input.internalPartyId ||
      !input.connectionId ||
      !input.priceListId
    )
      return { success: false, code: 'INVALID_INPUT' };
    return this.inWorkspace(authContext, () =>
      this.runLocked(async (scope) => {
        const visible = await scope
          .getRepository<{ id: string }>(
            input.partyType === 'PERSON' ? 'person' : 'company',
            { unionOf: [role] },
          )
          .findOne({
            where: { id: input.internalPartyId },
            select: { id: true },
          });
        if (!visible) return { success: false, code: 'FORBIDDEN' };
        const repository = this.connectionRepositoryForActor(
          scope,
          authContext,
          role,
        );
        const connection = await repository.findOne({
          where: { id: input.connectionId, isActive: true },
          select: CONNECTION_COLUMNS,
        });
        if (!connection) return { success: false, code: 'CONNECTION_INACTIVE' };
        const links = await scope
          .getRepository<{
            id: string;
            sourceProfile: string;
            syncStatus: string;
            remoteVersion: string;
            deletedAt?: string | Date | null;
          }>('accountingPartyLink', { shouldBypassPermissionChecks: true })
          .find({
            where: {
              connectionId: connection.id,
              internalPartyId: input.internalPartyId,
              partyType: input.partyType,
            },
            withDeleted: true,
            take: 2,
          });
        const groupId = this.observedPriceGroup(links[0]?.sourceProfile);
        if (
          links.length !== 1 ||
          links[0].deletedAt ||
          links[0].syncStatus !== 'LINKED' ||
          !links[0].remoteVersion ||
          groupId === null ||
          groupId !== input.expectedGroupId
        )
          return { success: false, code: 'RECONCILIATION_REQUIRED' };
        const currencyCode = readConnectionCommercialCurrency(
          connection.financialSettings,
        );
        if (!currencyCode)
          return { success: false, code: 'PRICE_COMMERCIAL_CURRENCY_MISSING' };
        const list = await scope
          .getRepository<QuotationPricingList & { name: string }>('priceList', {
            unionOf: [role],
          })
          .findOne({
            where: { id: input.priceListId, currencyCode, isActive: true },
            select: {
              id: true,
              name: true,
              code: true,
              currencyCode: true,
              isActive: true,
              validFrom: true,
              validTo: true,
            },
          });
        const mappings = this.parseGroupMappings(connection.priceGroupMappings);
        if (
          !list ||
          !isActiveCommercialList(
            list,
            currencyCode,
            new Date().toISOString().slice(0, 10),
          ) ||
          !mappings ||
          (Object.keys(mappings).length >= 1000 && !mappings[groupId])
        )
          return { success: false, code: 'PRICE_PROVENANCE_INVALID' };
        const changed = await repository.update({ id: connection.id }, {
          priceGroupMappings: { ...mappings, [groupId]: list.id },
          updatedBy: this.actorFor(authContext),
        } as never);
        return changed.affected === 1
          ? {
              success: true,
              groupId,
              priceListId: list.id,
              priceListName: list.name,
            }
          : { success: false, code: 'ACCOUNTING_CONNECTION_CHANGED' };
      }),
    );
  }

  // One row per accounting price group observed on linked customers. A group is mapped
  // once for the connection; every customer in it gets the same suggestion.
  async getPriceGroupMappings(
    input: { connectionId: unknown },
    authContext: WorkspaceAuthContext,
  ): Promise<Record<string, unknown>> {
    const connectionId = readText(input.connectionId).toLowerCase();
    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);

    if (role === null || !isUuid(connectionId)) {
      return { success: false, code: 'FORBIDDEN' };
    }

    const canManage =
      authContext.type === 'user' &&
      (await this.resolveAuthority(authContext)) === 'SETTINGS_ROLE';

    return this.inWorkspace(authContext, () =>
      this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
        const connection = await this.connectionRepositoryForActor(
          scope,
          authContext,
          role,
        ).findOne({
          where: { id: connectionId, isActive: true },
          select: CONNECTION_COLUMNS,
        });

        if (!connection) return { success: false, code: 'CONNECTION_INACTIVE' };

        const links = await scope
          .getRepository<{ sourceProfile: string | null }>(
            'accountingPartyLink',
            { shouldBypassPermissionChecks: true },
          )
          .find({
            where: { connectionId: connection.id, syncStatus: 'LINKED' },
            select: { sourceProfile: true },
            take: 50000,
          });
        const customerCountByGroup = new Map<string, number>();

        for (const link of links) {
          const groupId = this.observedPriceGroup(link.sourceProfile);

          if (groupId !== null) {
            customerCountByGroup.set(
              groupId,
              (customerCountByGroup.get(groupId) ?? 0) + 1,
            );
          }
        }

        const mappings =
          this.parseGroupMappings(connection.priceGroupMappings) ?? {};
        const currencyCode = readConnectionCommercialCurrency(
          connection.financialSettings,
        );
        const pricingDay = new Date().toISOString().slice(0, 10);
        const lists =
          currencyCode === null
            ? []
            : (
                await scope
                  .getRepository<QuotationPricingList & { name: string }>(
                    'priceList',
                    { unionOf: [role] },
                  )
                  .find({
                    where: { currencyCode, isActive: true },
                    select: {
                      id: true,
                      name: true,
                      code: true,
                      currencyCode: true,
                      isActive: true,
                      validFrom: true,
                      validTo: true,
                    },
                    order: { name: 'ASC' } as never,
                    take: 500,
                  })
              ).filter((list) =>
                isActiveCommercialList(list, currencyCode, pricingDay),
              );
        const listNameById = new Map(lists.map((list) => [list.id, list.name]));
        const groupIds = [
          ...new Set([...customerCountByGroup.keys(), ...Object.keys(mappings)]),
        ].sort((left, right) =>
          left.length === right.length
            ? left.localeCompare(right)
            : left.length - right.length,
        );

        return {
          success: true,
          canManage,
          currencyCode,
          priceLists: lists.map((list) => ({ id: list.id, name: list.name })),
          groups: groupIds.map((groupId) => {
            const priceListId = mappings[groupId] ?? null;

            return {
              groupId,
              customerCount: customerCountByGroup.get(groupId) ?? 0,
              priceListId,
              priceListName:
                priceListId === null
                  ? null
                  : (listNameById.get(priceListId) ?? null),
              mappingAvailable:
                priceListId === null || listNameById.has(priceListId),
            };
          }),
        };
      }),
    );
  }

  async savePriceGroupMapping(
    input: { connectionId: unknown; groupId: unknown; priceListId: unknown },
    authContext: WorkspaceAuthContext,
  ): Promise<Record<string, unknown>> {
    if (
      authContext.type !== 'user' ||
      (await this.resolveAuthority(authContext)) !== 'SETTINGS_ROLE'
    )
      return { success: false, code: 'FORBIDDEN' };
    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);
    const connectionId = readText(input.connectionId).toLowerCase();
    const groupId = readText(input.groupId);
    const priceListId = readText(input.priceListId).toLowerCase();

    if (
      !role ||
      !isUuid(connectionId) ||
      !/^(0|[1-9]\d{0,18})$/.test(groupId) ||
      (priceListId !== '' && !isUuid(priceListId))
    )
      return { success: false, code: 'INVALID_INPUT' };

    return this.inWorkspace(authContext, () =>
      this.runLocked(async (scope) => {
        const repository = this.connectionRepositoryForActor(
          scope,
          authContext,
          role,
        );
        const connection = await repository.findOne({
          where: { id: connectionId, isActive: true },
          select: CONNECTION_COLUMNS,
        });

        if (!connection) return { success: false, code: 'CONNECTION_INACTIVE' };

        const mappings = this.parseGroupMappings(connection.priceGroupMappings);

        if (!mappings) return { success: false, code: 'PRICE_PROVENANCE_INVALID' };

        if (priceListId === '') {
          const { [groupId]: _removed, ...rest } = mappings;
          const cleared = await repository.update({ id: connection.id }, {
            priceGroupMappings: rest,
            updatedBy: this.actorFor(authContext),
          } as never);

          return cleared.affected === 1
            ? { success: true, groupId, priceListId: null, priceListName: null }
            : { success: false, code: 'ACCOUNTING_CONNECTION_CHANGED' };
        }

        const currencyCode = readConnectionCommercialCurrency(
          connection.financialSettings,
        );

        if (!currencyCode)
          return { success: false, code: 'PRICE_COMMERCIAL_CURRENCY_MISSING' };

        const list = await scope
          .getRepository<QuotationPricingList & { name: string }>('priceList', {
            unionOf: [role],
          })
          .findOne({
            where: { id: priceListId, currencyCode, isActive: true },
            select: {
              id: true,
              name: true,
              code: true,
              currencyCode: true,
              isActive: true,
              validFrom: true,
              validTo: true,
            },
          });

        if (
          !list ||
          !isActiveCommercialList(
            list,
            currencyCode,
            new Date().toISOString().slice(0, 10),
          ) ||
          (Object.keys(mappings).length >= 1000 && !mappings[groupId])
        )
          return { success: false, code: 'PRICE_PROVENANCE_INVALID' };

        const changed = await repository.update({ id: connection.id }, {
          priceGroupMappings: { ...mappings, [groupId]: list.id },
          updatedBy: this.actorFor(authContext),
        } as never);

        return changed.affected === 1
          ? { success: true, groupId, priceListId: list.id, priceListName: list.name }
          : { success: false, code: 'ACCOUNTING_CONNECTION_CHANGED' };
      }),
    );
  }

  async getPriceTierMappings(
    input: {
      connectionId: string;
      mappedOnly?: boolean;
      listPage?: { search: unknown; offset: unknown };
    },
    authContext: WorkspaceAuthContext,
  ) {
    if (authContext.type !== 'user' && authContext.type !== 'apiKey') {
      return { success: false, code: 'FORBIDDEN' };
    }

    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);

    if (!role || !input.connectionId) {
      return { success: false, code: 'INVALID_INPUT' };
    }

    const page = input.listPage;
    if (
      page &&
      (typeof page.search !== 'string' ||
        page.search.length > 100 ||
        typeof page.offset !== 'number' ||
        !Number.isSafeInteger(page.offset) ||
        page.offset < 0 ||
        page.offset > 1_000_000)
    )
      return { success: false, code: 'INVALID_INPUT' };
    return this.inWorkspace(authContext, () =>
      this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
        const connectionRepository = this.connectionRepositoryForActor(
          scope,
          authContext,
          role,
        );
        let connection;
        try {
          connection = await connectionRepository.findOne({
            where: { id: input.connectionId, isActive: true },
            select: CONNECTION_COLUMNS,
          });
        } catch (error) {
          // Limited roles hit workspace ORM RLS here — refuse, do not 500.
          if (
            error instanceof Error &&
            error.message.includes('does not have permission')
          ) {
            return { success: false, code: 'PERMISSION_DENIED' };
          }
          throw error;
        }

        if (!connection) {
          return { success: false, code: 'CONNECTION_INACTIVE' };
        }

        const commercialCurrencyCode = readConnectionCommercialCurrency(
          connection.financialSettings,
        );
        const adapterVersion = readText(connection.adapterVersion) || null;
        const datasetBindingId = readText(connection.datasetBindingId) || null;
        const connectionBinding = { adapterVersion, datasetBindingId };
        const parsed = parsePriceTierMappingDocument(
          readPriceTierMappingFromFinancialSettings(
            connection.financialSettings,
          ),
        );

        if (!parsed.ok) {
          return { success: false, code: parsed.code, message: parsed.message };
        }

        // Never reuse stale positional mappings. Return a fresh, empty draft
        // with the current revision so the operator can explicitly rebuild it.
        const mappingStale = isPriceTierMappingBindingStale(
          parsed.value,
          connectionBinding,
        );

        const pricingDay = new Date().toISOString().slice(0, 10);
        const repository = scope.getRepository<
          QuotationPricingList & { name: string }
        >('priceList', { unionOf: [role] });
        const select = {
          id: true,
          name: true,
          code: true,
          currencyCode: true,
          isActive: true,
          validFrom: true,
          validTo: true,
        } as const;
        const mapping = mappingStale
          ? { ...EMPTY_PRICE_TIER_MAPPING_DOCUMENT, ...connectionBinding }
          : parsed.value;
        const mappedIds = [
          ...new Set(
            mapping.entries.flatMap((entry) =>
              entry.destinationKind === 'PRICE_LIST' && entry.priceListId
                ? [entry.priceListId]
                : [],
            ),
          ),
        ];
        let nextOffset: number | null = null;
        let listRows: (QuotationPricingList & { name: string })[] = [];
        if (commercialCurrencyCode !== null) {
          const base = { currencyCode: commercialCurrencyCode, isActive: true };
          if (page) {
            const search = (page.search as string).trim();
            // Escape LIKE wildcards: the search is literal and stays parameterized.
            const pattern =
              '%' +
              search.replace(/[\\%_]/g, (character) => '\\' + character) +
              '%';
            const searchClauses = search
              ? [{ name: ILike(pattern) }, { code: ILike(pattern) }]
              : [{}];
            const where = searchClauses.flatMap((clause) =>
              [IsNull(), LessThanOrEqual(pricingDay)].flatMap((validFrom) =>
                [IsNull(), MoreThanOrEqual(pricingDay)].map((validTo) => ({
                  ...base,
                  ...clause,
                  validFrom,
                  validTo,
                })),
              ),
            );
            const offset = page.offset as number;
            const rows = await repository.find({
              where,
              select,
              order: { name: 'ASC', id: 'ASC' },
              skip: offset,
              take: 201,
            });
            listRows = rows.slice(0, 200);
            nextOffset = rows.length > 200 ? offset + 200 : null;
          } else if (input.mappedOnly) {
            if (mappedIds.length)
              listRows = await repository.find({
                where: { ...base, id: In(mappedIds) },
                select,
                take: mappedIds.length,
              });
          } else {
            // Compatibility for existing non-picker callers.
            listRows = await repository.find({
              where: base,
              select,
              take: 500,
            });
          }
        }

        const lists =
          commercialCurrencyCode === null
            ? []
            : listRows.filter((row) =>
                isActiveCommercialList(row, commercialCurrencyCode, pricingDay),
              );

        return {
          success: true,
          connectionId: connection.id,
          adapterId: readText(connection.adapterId),
          adapterVersion,
          datasetBindingId,
          commercialCurrencyCode,
          documentedSourceKinds: ['SellPrice', 'SalesPrice', 'SalesPrice10'],
          mappingRevision: priceTierMappingRevision(
            connection.financialSettings,
          ),
          mappingStale,
          mapping: mappingStale
            ? { ...EMPTY_PRICE_TIER_MAPPING_DOCUMENT, ...connectionBinding }
            : parsed.value,
          ...(page ? { nextOffset } : {}),
          priceLists: lists.map((row) => ({
            id: row.id,
            name: row.name,
            code: row.code,
            currencyCode: row.currencyCode,
          })),
        };
      }),
    );
  }

  async savePriceTierMappings(
    input: {
      connectionId: string;
      mapping: unknown;
      expectedAdapterVersion?: string | null;
      expectedDatasetBindingId?: string | null;
      expectedMappingRevision?: string | null;
    },
    authContext: WorkspaceAuthContext,
  ) {
    if (
      authContext.type !== 'user' ||
      (await this.resolveAuthority(authContext)) !== 'SETTINGS_ROLE'
    ) {
      return { success: false, code: 'FORBIDDEN' };
    }

    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);

    if (!role || !input.connectionId) {
      return { success: false, code: 'INVALID_INPUT' };
    }

    if (
      input.expectedAdapterVersion === undefined ||
      input.expectedDatasetBindingId === undefined ||
      !/^[a-f0-9]{64}$/.test(readText(input.expectedMappingRevision))
    ) {
      return { success: false, code: 'INVALID_INPUT' };
    }

    const parsed = parsePriceTierMappingDocument(input.mapping);

    if (!parsed.ok) {
      return { success: false, code: parsed.code, message: parsed.message };
    }

    return this.inWorkspace(authContext, () =>
      this.runLocked(async (scope) => {
        const repository = this.connectionRepositoryForActor(
          scope,
          authContext,
          role,
        );
        const connection = await repository.findOne({
          where: { id: input.connectionId, isActive: true },
          select: CONNECTION_COLUMNS,
        });

        if (!connection) {
          return { success: false, code: 'CONNECTION_INACTIVE' };
        }

        const adapterVersion = readText(connection.adapterVersion) || null;
        const datasetBindingId = readText(connection.datasetBindingId) || null;
        const connectionBinding = { adapterVersion, datasetBindingId };
        const commercialCurrencyCode = readConnectionCommercialCurrency(
          connection.financialSettings,
        );
        const expectedAdapterVersion = readText(input.expectedAdapterVersion);
        const expectedDatasetBindingId = readText(
          input.expectedDatasetBindingId,
        );

        // Optimistic concurrency needs a real adapter stamp; empty===empty would
        // silently allow two clients to overwrite each other after a metadata-less get.
        if (!adapterVersion || expectedAdapterVersion === '') {
          return {
            success: false,
            code: 'VERSION_REQUIRED',
            message: 'نسخه اتصال حسابداری برای ذخیره نگاشت الزامی است',
          };
        }

        if (expectedAdapterVersion !== adapterVersion) {
          return { success: false, code: 'ACCOUNTING_CONNECTION_CHANGED' };
        }

        if (expectedDatasetBindingId !== (datasetBindingId ?? '')) {
          return { success: false, code: 'ACCOUNTING_CONNECTION_CHANGED' };
        }

        const storedMapping = parsePriceTierMappingDocument(
          readPriceTierMappingFromFinancialSettings(
            connection.financialSettings,
          ),
        );

        if (!storedMapping.ok) {
          return {
            success: false,
            code: storedMapping.code,
            message: storedMapping.message,
          };
        }

        // This compare is inside the same exclusive transaction as the write.
        if (
          input.expectedMappingRevision !==
          priceTierMappingRevision(connection.financialSettings)
        ) {
          return {
            success: false,
            code: 'PRICE_TIER_MAPPING_CHANGED',
            message:
              'نگاشت توسط کاربر دیگری تغییر کرده است؛ آن را دوباره بارگذاری کنید',
          };
        }

        if (isPriceTierMappingBindingStale(parsed.value, connectionBinding)) {
          return { success: false, code: 'PRICE_TIER_MAPPING_STALE' };
        }

        if (commercialCurrencyCode === null) {
          return {
            success: false,
            code: 'PRICE_COMMERCIAL_CURRENCY_MISSING',
            message: 'ارز عملیاتی اتصال مشخص نیست',
          };
        }

        const pricingDay = new Date().toISOString().slice(0, 10);

        for (const entry of parsed.value.entries) {
          if (entry.destinationKind === 'PRICE_LIST' && entry.priceListId) {
            const list = await scope
              .getRepository<QuotationPricingList>('priceList', {
                unionOf: [role],
              })
              .findOne({
                where: {
                  id: entry.priceListId,
                  currencyCode: commercialCurrencyCode,
                  isActive: true,
                },
                select: {
                  id: true,
                  code: true,
                  currencyCode: true,
                  isActive: true,
                  validFrom: true,
                  validTo: true,
                },
              });

            if (
              !list ||
              !isActiveCommercialList(list, commercialCurrencyCode, pricingDay)
            ) {
              return {
                success: false,
                code: 'PRICE_LIST_UNAVAILABLE',
                message: 'فهرست قیمت مقصد در دسترس نیست',
              };
            }
          }
        }

        const nextDocument: PriceTierMappingDocument = {
          ...parsed.value,
          datasetBindingId,
          adapterVersion,
          updatedAt: new Date().toISOString(),
        };
        const financial = {
          ...mergeFinancialSettingsWithPriceTierMapping(
            asRecord(connection.financialSettings) ?? {},
            connection.financialSettings,
            nextDocument,
          ),
          priceTierMappingRevision: randomUUID(),
        };
        const changed = await repository.update({ id: connection.id }, {
          financialSettings: financial,
          updatedBy: this.actorFor(authContext),
        } as never);

        if (changed.affected !== 1) {
          return { success: false, code: 'ACCOUNTING_CONNECTION_CHANGED' };
        }

        return {
          success: true,
          connectionId: connection.id,
          mapping: nextDocument,
          mappingRevision: priceTierMappingRevision(financial),
          wrotePrices: false,
        };
      }),
    );
  }

  async previewPriceTierMappings(
    input: {
      connectionId: string;
      mapping?: unknown;
      sampleItem?: TierSampleObservationInput & {
        currencyCode?: string | null;
        catalogItemId?: string | null;
      };
    },
    authContext: WorkspaceAuthContext,
  ) {
    if (authContext.type !== 'user' && authContext.type !== 'apiKey') {
      return { success: false, code: 'FORBIDDEN' };
    }

    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);

    if (!role || !input.connectionId) {
      return { success: false, code: 'INVALID_INPUT' };
    }

    return this.inWorkspace(authContext, () =>
      this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
        const connection = await this.connectionRepositoryForActor(
          scope,
          authContext,
          role,
        ).findOne({
          where: { id: input.connectionId, isActive: true },
          select: CONNECTION_COLUMNS,
        });

        if (!connection) {
          return { success: false, code: 'CONNECTION_INACTIVE' };
        }

        const adapterVersion = readText(connection.adapterVersion) || null;
        const datasetBindingId = readText(connection.datasetBindingId) || null;
        const connectionBinding = { adapterVersion, datasetBindingId };
        const commercialCurrencyCode = readConnectionCommercialCurrency(
          connection.financialSettings,
        );

        if (commercialCurrencyCode === null) {
          return {
            success: false,
            code: 'PRICE_COMMERCIAL_CURRENCY_MISSING',
            message: 'ارز عملیاتی اتصال مشخص نیست',
          };
        }

        const stored = parsePriceTierMappingDocument(
          readPriceTierMappingFromFinancialSettings(
            connection.financialSettings,
          ),
        );

        if (!stored.ok) {
          return { success: false, code: stored.code, message: stored.message };
        }

        if (
          input.mapping === undefined &&
          isPriceTierMappingBindingStale(stored.value, connectionBinding)
        ) {
          return { success: false, code: 'PRICE_TIER_MAPPING_STALE' };
        }

        const mappingParse =
          input.mapping === undefined
            ? stored
            : parsePriceTierMappingDocument(input.mapping);

        if (!mappingParse.ok) {
          return {
            success: false,
            code: mappingParse.code,
            message: mappingParse.message,
          };
        }

        if (
          isPriceTierMappingBindingStale(mappingParse.value, connectionBinding)
        ) {
          return { success: false, code: 'PRICE_TIER_MAPPING_STALE' };
        }

        const sample = input.sampleItem;
        if (
          sample?.currencyCode != null &&
          readText(sample.currencyCode).toUpperCase() !== commercialCurrencyCode
        ) {
          return {
            success: false,
            code: 'PRICE_COMMERCIAL_CURRENCY_MISMATCH',
            message: 'ارز نمونه با ارز عملیاتی اتصال هم‌خوان نیست',
          };
        }

        if (!hasObservedTierSampleInput(sample)) {
          return {
            success: false,
            code: 'SAMPLE_REQUIRED',
            message:
              'برای پیش‌نمایش، مشاهدهٔ واقعی سطح قیمت از کالای مقصد لازم است',
          };
        }

        if (hasInvalidTierSampleAmount(sample)) {
          return {
            success: false,
            code: 'SAMPLE_AMOUNT_INVALID',
            message: 'مبلغ نمونهٔ سطح قیمت باید عدد اعشاری معتبر باشد',
          };
        }

        const pricingDay = new Date().toISOString().slice(0, 10);
        const listRows = await scope
          .getRepository<QuotationPricingList & { name: string }>('priceList', {
            unionOf: [role],
          })
          .find({
            where: {
              currencyCode: commercialCurrencyCode,
              isActive: true,
            },
            select: {
              id: true,
              name: true,
              code: true,
              currencyCode: true,
              isActive: true,
              validFrom: true,
              validTo: true,
            },
            take: 500,
          });

        const lists = listRows.filter((row) =>
          isActiveCommercialList(row, commercialCurrencyCode, pricingDay),
        );

        const observed = collectObservedTierAmounts({
          sellPriceUnits: sample?.sellPriceUnits ?? null,
          salesPriceUnits: sample?.salesPriceUnits ?? null,
          priceUnitsByPosition: sample?.priceUnitsByPosition ?? null,
          currencyCode: commercialCurrencyCode,
        });

        let currentBaseAmountUnitsText: string | null = null;
        const currentListAmounts = new Map<string, string | null>();
        const catalogItemId =
          typeof sample?.catalogItemId === 'string' &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            sample.catalogItemId,
          )
            ? sample.catalogItemId
            : null;

        if (catalogItemId !== null) {
          const item = await scope
            .getRepository<QuotationPricingItem>('catalogItem', {
              unionOf: [role],
            })
            .findOne({
              where: { id: catalogItemId },
              select: {
                id: true,
                isActive: true,
                basePriceExact: true,
                basePriceCurrencyCode: true,
              },
            });

          const listIds = [
            ...new Set(
              mappingParse.value.entries.flatMap((entry) =>
                entry.destinationKind === 'PRICE_LIST' && entry.priceListId
                  ? [entry.priceListId]
                  : [],
              ),
            ),
          ];
          const priceRepository = scope.getRepository<QuotationPricingMember>(
            'price',
            { unionOf: [role] },
          );
          const memberQuery = {
            where: { itemId: catalogItemId, priceListId: In(listIds) },
            take: 500,
          };
          let members: QuotationPricingMember[] = [];
          let versions: Awaited<ReturnType<typeof readPriceListVersions>> =
            null;
          if (listIds.length > 0) {
            try {
              members = await priceRepository.find({
                ...memberQuery,
                select: {
                  id: true,
                  itemId: true,
                  priceListId: true,
                  unitPriceExact: true,
                  validFrom: true,
                  validTo: true,
                  priceListVersionId: true,
                },
              });
              versions = await readPriceListVersions(scope, listIds);
            } catch {
              members = await priceRepository.find({
                ...memberQuery,
                select: {
                  id: true,
                  itemId: true,
                  priceListId: true,
                  unitPriceExact: true,
                  validFrom: true,
                  validTo: true,
                },
              });
              versions = null;
            }
          }
          const listById = new Map(
            lists.map((row) => [row.id, row as QuotationPricingList]),
          );
          const pricingContextBase = {
            currencyCode: commercialCurrencyCode,
            priceListId: null as string | null,
            pricingDay,
          };

          if (item !== null) {
            const baseResolved = resolveQuotationCatalogPrice(
              pricingContextBase,
              item,
              null,
              [],
            );
            currentBaseAmountUnitsText =
              baseResolved.kind === 'UNAVAILABLE'
                ? null
                : baseResolved.unitPriceExact;
          }

          for (const entry of mappingParse.value.entries) {
            if (
              entry.destinationKind !== 'PRICE_LIST' ||
              !entry.priceListId ||
              item === null
            ) {
              continue;
            }

            const list = listById.get(entry.priceListId) ?? null;
            const history = members.filter(
              (member) => member.priceListId === entry.priceListId,
            );
            const resolved = resolveQuotationCatalogPrice(
              {
                currencyCode: commercialCurrencyCode,
                priceListId: entry.priceListId,
                pricingDay,
              },
              item,
              list,
              history,
              versions,
            );

            currentListAmounts.set(
              entry.priceListId,
              resolved.kind === 'UNAVAILABLE' ? null : resolved.unitPriceExact,
            );
          }
        }

        const listNameById = new Map(lists.map((row) => [row.id, row.name]));
        const observedByKey = new Map(
          observed.map((row) => [
            sourceTierKey(row.sourceKind, row.sourcePosition),
            row,
          ]),
        );

        const rows = mappingParse.value.entries.map((entry) => {
          const observedRow = observedByKey.get(
            sourceTierKey(entry.sourceKind, entry.sourcePosition),
          );
          const sourceStatus = documentedSourceStatus(entry.sourceKind);
          let validation:
            | 'OK'
            | 'REVIEW_REQUIRED'
            | 'MISSING_SOURCE'
            | 'UNMAPPED'
            | 'CONFLICT' = 'OK';

          if (sourceStatus === 'review-required') {
            validation = 'REVIEW_REQUIRED';
          } else if (!observedRow || observedRow.isMissing) {
            validation = 'MISSING_SOURCE';
          } else if (
            entry.destinationKind === 'PRICE_LIST' &&
            (!entry.priceListId || !listNameById.has(entry.priceListId))
          ) {
            validation = 'CONFLICT';
          }

          return {
            mappingId: entry.id,
            sourceKind: entry.sourceKind,
            sourcePosition: entry.sourcePosition,
            sourceStatus,
            sourceAmountUnitsText: observedRow?.amountUnitsText ?? null,
            sourceIsExplicitZero: observedRow?.isExplicitZero === true,
            sourceIsMissing: observedRow?.isMissing !== false,
            sourceCurrencyCode: observedRow?.currencyCode ?? null,
            destinationKind: entry.destinationKind,
            priceListId: entry.priceListId,
            priceListName: entry.priceListId
              ? (listNameById.get(entry.priceListId) ?? null)
              : null,
            currentCrmAmountUnitsText:
              entry.destinationKind === 'BASE'
                ? currentBaseAmountUnitsText
                : entry.priceListId
                  ? (currentListAmounts.get(entry.priceListId) ?? null)
                  : null,
            proposedAmountUnitsText: observedRow?.amountUnitsText ?? null,
            validation,
          };
        });

        return {
          success: true,
          connectionId: connection.id,
          wrotePrices: false,
          wroteCatalog: false,
          vendorMutations: false,
          mapping: mappingParse.value,
          rows,
          unmappedObserved: observed
            .filter(
              (row) =>
                !mappingParse.value.entries.some(
                  (entry) =>
                    sourceTierKey(entry.sourceKind, entry.sourcePosition) ===
                    sourceTierKey(row.sourceKind, row.sourcePosition),
                ),
            )
            .map((row) => ({
              sourceKind: row.sourceKind,
              sourcePosition: row.sourcePosition,
              amountUnitsText: row.amountUnitsText,
              status: 'review-required' as const,
            })),
        };
      }),
    );
  }

  async getVisitorMappings(
    input: {
      connectionId: unknown;
      search?: unknown;
      offset?: unknown;
      limit?: unknown;
      selectedId?: unknown;
      includeMemberPage?: unknown;
    },
    authContext: WorkspaceAuthContext,
  ): Promise<Record<string, unknown>> {
    const connectionId = readText(input.connectionId);
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(connectionId)) {
      return {
        success: false,
        code: 'INVALID_INPUT',
        message: 'شناسه اتصال حسابداری معتبر نیست.',
      };
    }

    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);

    if (role === null) {
      return {
        success: false,
        code: 'FORBIDDEN',
        message:
          'دسترسی مشاهده تنظیمات نگاشت فروشندگان در این فضای کاری مجاز نیست.',
      };
    }

    const canManage =
      authContext.type === 'user' &&
      (await this.resolveAuthority(authContext)) === 'SETTINGS_ROLE';

    let memberPagePayload: {
      items: Array<{ id: string; label: string }>;
      nextOffset: number | null;
      selectedOption: { id: string; label: string } | null;
    } | null = null;

    if (
      input.includeMemberPage === true &&
      this.quotationSellerAuthorityService
    ) {
      const pageOutcome =
        await this.quotationSellerAuthorityService.listActiveSellersPage(
          {
            search: input.search,
            offset: input.offset,
            limit: input.limit,
            selectedId: input.selectedId,
          },
          authContext,
        );

      if (!pageOutcome.success) {
        return {
          success: false,
          code: pageOutcome.code,
          message: pageOutcome.message,
        };
      }

      memberPagePayload = {
        items: pageOutcome.options.map((item) => ({
          id: item.id,
          label: item.label,
        })),
        nextOffset: pageOutcome.nextOffset,
        selectedOption: pageOutcome.selectedOption
          ? {
              id: pageOutcome.selectedOption.id,
              label: pageOutcome.selectedOption.label,
            }
          : null,
      };
    }

    return this.inWorkspace(authContext, () =>
      this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
        const connectionRepo = this.connectionRepositoryForActor(
          scope,
          authContext,
          role,
        );

        const connection = await connectionRepo
          .findOne({
            where: {
              id: connectionId,
              isActive: true,
              deletedAt: IsNull(),
            } as never,
            select: CONNECTION_COLUMNS,
          })
          .catch(() => null);

        if (!connection) {
          return {
            success: false,
            code: 'CONNECTION_NOT_FOUND',
            message: 'اتصال حسابداری فعال در این فضای کاری یافت نشد.',
          };
        }

        const rawMapping = readVisitorMappingFromFinancialSettings(
          connection.financialSettings,
        );
        const parsed = parseVisitorMappingDocument(rawMapping);
        const document: VisitorMappingDocument = parsed.ok
          ? parsed.value
          : { ...EMPTY_VISITOR_MAPPING_DOCUMENT };
        const adapterVersion = readText(connection.adapterVersion) || null;
        const datasetBindingId = readText(connection.datasetBindingId) || null;
        const crossDestination =
          parsed.ok &&
          isVisitorMappingCrossDestination(document, connection.id);
        const mappingStale =
          !parsed.ok ||
          crossDestination ||
          isVisitorMappingBindingStale(document, {
            connectionId: connection.id,
            adapterVersion,
            datasetBindingId,
          });

        const resolvedMembers: Record<
          string,
          { id: string; label: string; isActive: boolean }
        > = {};

        if (
          document.entries.length > 0 &&
          this.quotationSellerAuthorityService !== undefined
        ) {
          const activeById =
            await this.quotationSellerAuthorityService.resolveActiveSellersByIdsInScope(
              {
                transactionScope: scope,
                workspaceId: authContext.workspace.id,
                roleId: role,
                workspaceMemberIds: document.entries.map(
                  (entry) => entry.workspaceMemberId,
                ),
              },
            );

          for (const entry of document.entries) {
            const active = activeById.get(entry.workspaceMemberId);

            if (active) {
              resolvedMembers[entry.workspaceMemberId] = {
                id: active.id,
                label: active.label,
                isActive: true,
              };
            } else {
              resolvedMembers[entry.workspaceMemberId] = {
                id: entry.workspaceMemberId,
                label: entry.label ?? entry.workspaceMemberId,
                isActive: false,
              };
            }
          }
        }

        return {
          success: true,
          connectionId: connection.id,
          connectionName: readText(connection.name),
          adapterId: readText(connection.adapterId),
          adapterVersion,
          datasetBindingId,
          canManage,
          mapping: document,
          mappingValid: parsed.ok && !crossDestination,
          mappingStale,
          mappingRevision: visitorMappingRevision(connection.financialSettings),
          resolvedMembers,
          ...(memberPagePayload ? { memberPage: memberPagePayload } : {}),
        };
      }),
    );
  }

  async saveVisitorMappings(
    input: {
      connectionId: unknown;
      mapping: unknown;
      expectedAdapterVersion?: unknown;
      expectedDatasetBindingId?: unknown;
      expectedMappingRevision?: unknown;
    },
    authContext: WorkspaceAuthContext,
  ): Promise<Record<string, unknown>> {
    if (
      authContext.type !== 'user' ||
      (await this.resolveAuthority(authContext)) !== 'SETTINGS_ROLE'
    ) {
      return {
        success: false,
        code: 'FORBIDDEN',
        message:
          'ذخیره نگاشت فروشندگان به کد ویزیتور فقط با مجوز تنظیمات امکان‌پذیر است.',
      };
    }

    const connectionId = readText(input.connectionId);
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(connectionId)) {
      return {
        success: false,
        code: 'INVALID_INPUT',
        message: 'شناسه اتصال حسابداری معتبر نیست.',
      };
    }

    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);

    if (role === null) {
      return {
        success: false,
        code: 'FORBIDDEN',
        message: 'نقش کاربر در این فضای کاری شناسایی نشد.',
      };
    }

    if (
      typeof input.expectedMappingRevision !== 'string' ||
      input.expectedMappingRevision.trim() === ''
    ) {
      return {
        success: false,
        code: 'VISITOR_MAPPING_REVISION_REQUIRED',
        message:
          'نسخه فعلی نگاشت فروشندگان ارسال نشده است؛ صفحه را بازخوانی کنید.',
      };
    }

    const parsed = parseVisitorMappingDocument(input.mapping);

    if (!parsed.ok) {
      return {
        success: false,
        code: parsed.code,
        message: parsed.message,
      };
    }

    if (isVisitorMappingCrossDestination(parsed.value, connectionId)) {
      return {
        success: false,
        code: 'SELLER_MAPPING_CROSS_DESTINATION',
        message: 'نگاشت ارسالی متعلق به اتصال حسابداری دیگری است.',
      };
    }

    if (
      !this.quotationSellerAuthorityService &&
      parsed.value.entries.length > 0
    ) {
      return {
        success: false,
        code: 'SELLER_AUTHORITY_UNAVAILABLE',
        message: 'سرویس اعتبارسنجی اعضای فضای کاری در دسترس نیست.',
      };
    }

    return this.inWorkspace(authContext, () =>
      this.runLocked(async (scope) => {
        const activeSellers =
          parsed.value.entries.length > 0 &&
          this.quotationSellerAuthorityService
            ? await this.quotationSellerAuthorityService.resolveActiveSellersByIdsInScope(
                {
                  transactionScope: scope,
                  workspaceId: authContext.workspace.id,
                  roleId: role,
                  workspaceMemberIds: parsed.value.entries.map(
                    (entry) => entry.workspaceMemberId,
                  ),
                },
              )
            : new Map<
                string,
                { id: string; label: string; detail: string | null }
              >();

        for (const entry of parsed.value.entries) {
          if (!activeSellers.has(entry.workspaceMemberId)) {
            return {
              success: false,
              code: 'SELLER_MEMBER_NOT_AVAILABLE',
              message:
                'فقط اعضای فعال و قابل‌مشاهده این فضای کاری می‌توانند به کد ویزیتور مقصد نگاشت شوند.',
            };
          }
        }

        const connectionRepo =
          scope.getRepository<WorkspaceAccountingConnectionRow>(
            'accountingConnection',
            { shouldBypassPermissionChecks: true },
          );

        const connection = await connectionRepo.findOne({
          where: {
            id: connectionId,
            isActive: true,
            deletedAt: IsNull(),
          } as never,
          select: CONNECTION_COLUMNS,
        });

        if (!connection) {
          return {
            success: false,
            code: 'CONNECTION_NOT_FOUND',
            message: 'اتصال حسابداری فعال یافت نشد.',
          };
        }

        const currentAdapter = readText(connection.adapterVersion) || null;
        const currentDataset = readText(connection.datasetBindingId) || null;
        const expectedAdapter =
          input.expectedAdapterVersion === undefined
            ? currentAdapter
            : readText(input.expectedAdapterVersion) || null;
        const expectedDataset =
          input.expectedDatasetBindingId === undefined
            ? currentDataset
            : readText(input.expectedDatasetBindingId) || null;

        if (
          expectedAdapter !== currentAdapter ||
          expectedDataset !== currentDataset ||
          input.expectedMappingRevision !==
            visitorMappingRevision(connection.financialSettings)
        ) {
          return {
            success: false,
            code: 'VISITOR_MAPPING_CHANGED',
            message:
              'تنظیمات اتصال یا نگاشت فروشندگان تغییر کرده است؛ لطفاً بازخوانی و دوباره ذخیره کنید.',
          };
        }

        const nowIso = new Date().toISOString();
        const stampedEntries = parsed.value.entries.map((entry) => {
          const resolved = activeSellers.get(entry.workspaceMemberId);

          return {
            id: entry.id,
            workspaceMemberId: entry.workspaceMemberId,
            visitorId: entry.visitorId,
            label: resolved?.label ?? entry.label,
          };
        });

        const nextDocument: VisitorMappingDocument = {
          connectionId: connection.id.toLowerCase(),
          datasetBindingId: currentDataset,
          adapterVersion: currentAdapter,
          entries: stampedEntries,
          updatedAt: nowIso,
        };

        const mergedSettings = {
          ...mergeFinancialSettingsWithVisitorMapping(
            asRecord(connection.financialSettings) ?? {},
            connection.financialSettings,
            nextDocument,
          ),
          visitorMappingRevision: randomUUID(),
        };

        const updated = await connectionRepo.update({ id: connection.id }, {
          financialSettings: mergedSettings,
          updatedBy: this.actorFor(authContext),
        } as never);

        if (updated.affected !== 1) {
          return {
            success: false,
            code: 'ACCOUNTING_CONNECTION_CHANGED',
            message: 'ذخیره نگاشت فروشندگان تأیید نشد.',
          };
        }

        return {
          success: true,
          connectionId: connection.id,
          adapterVersion: currentAdapter,
          datasetBindingId: currentDataset,
          mapping: nextDocument,
          mappingStale: false,
          mappingRevision: visitorMappingRevision(mergedSettings),
          message: 'نگاشت فروشندگان به کد ویزیتور مقصد ذخیره شد.',
        };
      }),
    );
  }

  async getSalesRepresentatives(
    input: { connectionId: unknown },
    authContext: WorkspaceAuthContext,
  ): Promise<Record<string, unknown>> {
    const connectionId = readText(input.connectionId).toLowerCase();

    if (!isUuid(connectionId)) {
      return {
        success: false,
        code: 'INVALID_INPUT',
        message: 'شناسه اتصال حسابداری معتبر نیست.',
      };
    }

    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);

    if (role === null) {
      return {
        success: false,
        code: 'FORBIDDEN',
        message: 'دسترسی مشاهده مسئولان فروش در این فضای کاری مجاز نیست.',
      };
    }

    const canManage =
      authContext.type === 'user' &&
      (await this.resolveAuthority(authContext)) === 'SETTINGS_ROLE';

    return this.inWorkspace(authContext, () =>
      this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
        const connection = await this.connectionRepositoryForActor(
          scope,
          authContext,
          role,
        )
          .findOne({
            where: { id: connectionId, isActive: true } as never,
            select: CONNECTION_COLUMNS,
          })
          .catch(() => null);

        if (!connection) {
          return {
            success: false,
            code: 'CONNECTION_NOT_FOUND',
            message: 'اتصال حسابداری فعال در این فضای کاری یافت نشد.',
          };
        }

        const directory = readSalesRepresentativeDirectory(
          connection.financialSettings,
        );
        const valid =
          directory.ok && belongsToConnection(directory.value, connection.id);

        return {
          success: true,
          connectionId: connection.id,
          connectionName: readText(connection.name),
          canManage,
          directoryValid: valid,
          entries: valid && directory.ok ? directory.value.entries : [],
          revision: salesRepresentativeDirectoryRevision(
            connection.financialSettings,
          ),
          ...(valid
            ? {}
            : {
                message:
                  'فهرست ذخیره‌شده مسئولان فروش خوانا نیست؛ با ذخیرهٔ دوباره بازسازی می‌شود.',
              }),
        };
      }),
    );
  }

  // Whole-directory replace guarded by a revision: two administrators editing at once
  // cannot silently overwrite each other. A referenced row can only be deactivated.
  async saveSalesRepresentatives(
    input: { connectionId: unknown; entries: unknown; expectedRevision: unknown },
    authContext: WorkspaceAuthContext,
  ): Promise<Record<string, unknown>> {
    if (
      authContext.type !== 'user' ||
      (await this.resolveAuthority(authContext)) !== 'SETTINGS_ROLE'
    ) {
      return {
        success: false,
        code: 'FORBIDDEN',
        message: 'ویرایش مسئولان فروش فقط با مجوز تنظیمات امکان‌پذیر است.',
      };
    }

    const connectionId = readText(input.connectionId).toLowerCase();

    if (!isUuid(connectionId)) {
      return {
        success: false,
        code: 'INVALID_INPUT',
        message: 'شناسه اتصال حسابداری معتبر نیست.',
      };
    }

    if (readText(input.expectedRevision) === '') {
      return {
        success: false,
        code: 'SALES_REP_REVISION_REQUIRED',
        message: 'نسخهٔ فعلی فهرست ارسال نشده است؛ صفحه را بازخوانی کنید.',
      };
    }

    const parsed = parseSalesRepresentativeEntries(input.entries);

    if (!parsed.ok) {
      return { success: false, code: parsed.code, message: parsed.message };
    }

    return this.inWorkspace(authContext, () =>
      this.runLocked(async (scope) => {
        const repository = scope.getRepository<WorkspaceAccountingConnectionRow>(
          'accountingConnection',
          { shouldBypassPermissionChecks: true },
        );
        const connection = await repository.findOne({
          where: { id: connectionId, isActive: true } as never,
          select: CONNECTION_COLUMNS,
        });

        if (!connection) {
          return {
            success: false,
            code: 'CONNECTION_NOT_FOUND',
            message: 'اتصال حسابداری فعال یافت نشد.',
          };
        }

        if (
          readText(input.expectedRevision) !==
          salesRepresentativeDirectoryRevision(connection.financialSettings)
        ) {
          return {
            success: false,
            code: 'SALES_REP_DIRECTORY_CHANGED',
            message:
              'فهرست مسئولان فروش هم‌زمان تغییر کرده است؛ بازخوانی کنید و دوباره ذخیره کنید.',
          };
        }

        const current = readSalesRepresentativeDirectory(
          connection.financialSettings,
        );
        const submittedIds = new Set(parsed.value.map((entry) => entry.id));

        if (!current.ok || !belongsToConnection(current.value, connection.id)) {
          return {
            success: false,
            code: 'SALES_REP_DIRECTORY_INVALID',
            message: 'فهرست مسئولان فروش معتبر نیست؛ ابتدا آن را بازخوانی کنید.',
          };
        }

        const removedIds = current.value.entries
          .filter((entry) => !submittedIds.has(entry.id))
          .map((entry) => entry.id);

        // Under the same exclusive workspace connection lock that protects the directory.
        // Include deleted drafts and historical revisions; a sealed document is never edited.
        if (removedIds.length > 0 && await this.hasSalesRepresentativeReferences(scope, removedIds)) {
          return {
            success: false,
            code: 'SALES_REP_REMOVAL_FORBIDDEN',
            message: 'این مسئول فروش در پیش‌فاکتور استفاده شده است؛ امکان حذف وجود ندارد. می‌توانید او را غیرفعال کنید.',
          };
        }

        const financialSettings = {
          ...(asRecord(connection.financialSettings) ?? {}),
          salesRepresentatives: {
            connectionId: connection.id.toLowerCase(),
            entries: parsed.value,
            updatedAt: new Date().toISOString(),
          },
          salesRepresentativeRevision: randomUUID(),
        };
        const updated = await repository.update({ id: connection.id }, {
          financialSettings,
          updatedBy: this.actorFor(authContext),
        } as never);

        if (updated.affected !== 1) {
          return {
            success: false,
            code: 'ACCOUNTING_CONNECTION_CHANGED',
            message: 'ذخیرهٔ فهرست مسئولان فروش تأیید نشد.',
          };
        }

        return {
          success: true,
          connectionId: connection.id,
          entries: parsed.value,
          revision: salesRepresentativeDirectoryRevision(financialSettings),
          message: 'فهرست مسئولان فروش ذخیره شد.',
        };
      }),
    );
  }

  // The quotation picker: active representatives of the workspace default connection.
  // The selected row is returned even when inactive so a saved draft still shows its name.
  async listSalesRepresentativesPage(
    input: { search?: unknown; offset?: unknown; limit?: unknown; selectedId?: unknown },
    authContext: WorkspaceAuthContext,
  ): Promise<Record<string, unknown>> {
    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);

    if (role === null) {
      return {
        success: false,
        code: 'FORBIDDEN',
        message: 'دسترسی مشاهده مسئولان فروش مجاز نیست.',
      };
    }

    const search = readText(input.search).toLocaleLowerCase();
    const offset =
      typeof input.offset === 'number' &&
      Number.isSafeInteger(input.offset) &&
      input.offset >= 0
        ? input.offset
        : 0;
    const limit =
      typeof input.limit === 'number' &&
      Number.isSafeInteger(input.limit) &&
      input.limit > 0
        ? Math.min(input.limit, 100)
        : 50;
    const selectedId = readText(input.selectedId).toLowerCase();

    return this.inWorkspace(authContext, () =>
      this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
        const connections = await scope
          .getRepository<WorkspaceAccountingConnectionRow>(
            'accountingConnection',
            { shouldBypassPermissionChecks: true },
          )
          .find({
            where: { isDefault: true, isActive: true },
            select: CONNECTION_COLUMNS,
            take: 2,
          });

        if (connections.length !== 1) {
          return {
            success: true,
            items: [],
            nextOffset: null,
            selectedOption: null,
            connectionAvailable: false,
          };
        }

        const directory = readSalesRepresentativeDirectory(
          connections[0].financialSettings,
        );
        const entries =
          directory.ok && belongsToConnection(directory.value, connections[0].id)
            ? directory.value.entries
            : [];
        const matching = entries.filter(
          (entry) =>
            entry.isActive &&
            (search === '' ||
              `${entry.name} ${entry.code}`
                .toLocaleLowerCase()
                .includes(search)),
        );
        const selected =
          selectedId === ''
            ? undefined
            : entries.find((entry) => entry.id === selectedId);

        return {
          success: true,
          connectionAvailable: true,
          items: matching
            .slice(offset, offset + limit)
            .map((entry) => ({ id: entry.id, label: entry.name, code: entry.code })),
          nextOffset: offset + limit < matching.length ? offset + limit : null,
          selectedOption:
            selected === undefined
              ? null
              : {
                  id: selected.id,
                  label: selected.name,
                  code: selected.code,
                  isActive: selected.isActive,
                },
        };
      }),
    );
  }

  // Customers eligible for a financial report: exactly one live link on this
  // connection, and readable through the caller's own role.
  async listLinkedCustomersPage(
    input: {
      connectionId?: unknown;
      search?: unknown;
      offset?: unknown;
      limit?: unknown;
    },
    authContext: WorkspaceAuthContext,
  ): Promise<Record<string, unknown>> {
    if (
      authContext.type !== 'user' ||
      (await this.resolveAuthority(authContext)) !== 'SETTINGS_ROLE'
    ) {
      return { success: false, code: 'FORBIDDEN' };
    }

    const role =
      await this.quotationPermissionService.resolveRoleId(authContext);
    const connectionId = readText(input.connectionId).toLowerCase();

    if (role === null || !isUuid(connectionId)) {
      return { success: false, code: 'INVALID_INPUT' };
    }

    const search = readText(input.search).toLocaleLowerCase();
    const offset =
      typeof input.offset === 'number' &&
      Number.isSafeInteger(input.offset) &&
      input.offset >= 0
        ? input.offset
        : 0;
    const limit =
      typeof input.limit === 'number' &&
      Number.isSafeInteger(input.limit) &&
      input.limit > 0
        ? Math.min(input.limit, 100)
        : 50;

    return this.inWorkspace(authContext, () =>
      this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
        const links = await scope
          .getRepository<{
            internalPartyId: string | null;
            partyType: string | null;
            externalPartyId: string | null;
            externalCode: string | null;
            syncStatus: string | null;
            remoteVersion: string | null;
            deletedAt: Date | string | null;
          }>('accountingPartyLink', { shouldBypassPermissionChecks: true })
          .find({
            where: { connectionId },
            select: {
              internalPartyId: true,
              partyType: true,
              externalPartyId: true,
              externalCode: true,
              syncStatus: true,
              remoteVersion: true,
              deletedAt: true,
            },
            // The finance read refuses a customer with any second link row,
            // including a retired one, so the picker must count those too.
            withDeleted: true,
            take: 20000,
          });
        const linkCountByParty = new Map<string, number>();
        const linkCountByExternalParty = new Map<string, number>();

        for (const link of links) {
          const key = `${link.partyType}:${link.internalPartyId}`;

          linkCountByParty.set(key, (linkCountByParty.get(key) ?? 0) + 1);
          linkCountByExternalParty.set(
            link.externalPartyId ?? '',
            (linkCountByExternalParty.get(link.externalPartyId ?? '') ?? 0) + 1,
          );
        }

        // Mirrors the finance read's identity checks so the picker never
        // offers a customer whose report would be refused.
        const eligible = links.filter(
          (link) =>
            !isDefined(link.deletedAt) &&
            link.syncStatus === 'LINKED' &&
            isNonEmptyString(link.remoteVersion) &&
            exactLong(link.externalPartyId) &&
            linkCountByExternalParty.get(link.externalPartyId) === 1 &&
            isUuid(link.internalPartyId ?? '') &&
            (link.partyType === 'PERSON' || link.partyType === 'COMPANY') &&
            linkCountByParty.get(`${link.partyType}:${link.internalPartyId}`) ===
              1,
        );
        const personIds = eligible
          .filter((link) => link.partyType === 'PERSON')
          .map((link) => link.internalPartyId as string);
        const companyIds = eligible
          .filter((link) => link.partyType === 'COMPANY')
          .map((link) => link.internalPartyId as string);
        const names = new Map<string, string>();

        if (personIds.length > 0) {
          const people = await scope
            .getRepository<{
              id: string;
              name?: {
                firstName?: string | null;
                lastName?: string | null;
              } | null;
              nameFirstName?: string | null;
              nameLastName?: string | null;
            }>('person', { unionOf: [role] })
            // A person has no `name` column; the ORM only reads the composite
            // sub-columns and re-assembles them into `name`.
            .find({
              where: { id: In(personIds) },
              select: { id: true, nameFirstName: true, nameLastName: true },
            });

          for (const person of people) {
            const fullName = [
              person.name?.firstName ?? person.nameFirstName,
              person.name?.lastName ?? person.nameLastName,
            ]
              .filter(isNonEmptyString)
              .join(' ')
              .trim();

            names.set(`PERSON:${person.id}`, fullName);
          }
        }

        if (companyIds.length > 0) {
          const companies = await scope
            .getRepository<{ id: string; name: string | null }>('company', {
              unionOf: [role],
            })
            .find({ where: { id: In(companyIds) }, select: { id: true, name: true } });

          for (const company of companies) {
            names.set(`COMPANY:${company.id}`, company.name ?? '');
          }
        }

        const rows = eligible
          .flatMap((link) => {
            const key = `${link.partyType}:${link.internalPartyId}`;
            const name = names.get(key);

            if (name === undefined) return [];

            const code = link.externalCode || link.externalPartyId || '';

            return [
              {
                id: link.internalPartyId as string,
                partyType: link.partyType,
                label: name === '' ? `مشتری ${code}` : name,
                code,
              },
            ];
          })
          .filter(
            (row) =>
              search === '' ||
              `${row.label} ${row.code}`.toLocaleLowerCase().includes(search),
          )
          .sort((left, right) => left.label.localeCompare(right.label, 'fa'));

        return {
          success: true,
          items: rows.slice(offset, offset + limit),
          nextOffset: offset + limit < rows.length ? offset + limit : null,
        };
      }),
    );
  }

  async bindDataset(
    input: {
      recordId: string;
      datasetId: string;
      expectedBaseUrl: string;
      expectedRemoteUserId: string;
      confirmed: boolean;
    },
    authContext: WorkspaceAuthContext,
  ): Promise<AccountingConnectionOutcome> {
    if (
      authContext.type !== 'user' ||
      (await this.resolveAuthority(authContext)) !== 'SETTINGS_ROLE'
    )
      return refused(
        'FORBIDDEN',
        'تأیید هویت مقصد فقط با مجوز مدیر تنظیمات امکان‌پذیر است.',
      );
    if (
      !input.confirmed ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(input.datasetId) ||
      !input.recordId ||
      !input.expectedBaseUrl
    )
      return refused(
        'INVALID_INPUT',
        'هویت مجموعه داده و تأیید صریح بررسی مقصد الزامی است.',
      );
    return this.inWorkspace(authContext, () =>
      this.runLocked(async (scope) => {
        const repository =
          scope.getRepository<WorkspaceAccountingConnectionRow>(
            'accountingConnection',
            { shouldBypassPermissionChecks: true },
          );
        const row = await repository.findOne({
          where: { id: input.recordId },
          select: CONNECTION_COLUMNS,
        });
        if (
          !row ||
          row.adapterId !== 'asan' ||
          row.isActive !== true ||
          readText(row.baseUrl).replace(/\/+$/, '') !==
            input.expectedBaseUrl.replace(/\/+$/, '') ||
          readText(row.remoteUserId) !== input.expectedRemoteUserId
        )
          return refused(
            'ACCOUNTING_CONNECTION_CHANGED',
            'مقصد یا کاربر اتصال تغییر کرده است.',
          );
        const bound = readText(row.datasetBindingId);
        if (bound && bound !== input.datasetId)
          return refused(
            'ACCOUNTING_DATASET_REBIND_REQUIRED',
            'تغییر هویت مقصد مجاز نیست؛ اتصال جدید ایجاد کنید.',
          );
        if (!bound) {
          for (const object of [
            'accountingItemLink',
            'accountingPartyLink',
            'accountingSyncOperation',
          ]) {
            const history = await scope
              .getRepository<{ id: string; connectionId: string }>(object, {
                shouldBypassPermissionChecks: true,
              })
              .findOne({
                where: { connectionId: row.id },
                withDeleted: true,
                select: { id: true },
              });
            if (history)
              return refused(
                'ACCOUNTING_DATASET_REBIND_REQUIRED',
                'اتصال دارای سابقه بدون هویت تأییدشده است؛ ابتدا سوابق را مستقل بررسی کنید.',
              );
          }
          const changed = await repository.update({ id: row.id }, {
            datasetBindingId: input.datasetId,
            financialSettings: this.clearedPriceTierFinancialSettings(
              row.financialSettings,
            ),
            updatedBy: this.actorFor(authContext),
          } as never);
          if (changed.affected !== 1)
            return refused(
              'ACCOUNTING_CONNECTION_CHANGED',
              'ثبت هویت مقصد تأیید نشد.',
            );
        }
        return {
          kind: 'OK',
          connections: await this.findAll(repository),
          affectedRecordId: row.id,
          message: 'هویت مقصد ثبت شد؛ مجوز مستقل اتصال واقعی همچنان لازم است.',
        };
      }),
    );
  }

  async setDefaultConnection(
    recordId: string,
    authContext: WorkspaceAuthContext,
  ): Promise<AccountingConnectionOutcome> {
    const authority = await this.resolveAuthority(authContext);

    if (authority === null) {
      return refused(
        'ACCOUNTING_SETTINGS_FORBIDDEN',
        'تغییر مقصد پیش‌فرض حسابداری فقط برای مدیر فضای کاری یا هویت برنامهٔ مجاز انجام می‌شود',
      );
    }

    const id = recordId.trim();

    if (id === '') {
      return refused('INVALID_INPUT', 'اتصال حسابداری را انتخاب کنید');
    }

    const actor = this.actorFor(authContext);

    return this.inWorkspace(authContext, () =>
      this.runLocked(async (scope) => {
        const repository =
          scope.getRepository<WorkspaceAccountingConnectionRow>(
            'accountingConnection',
            { shouldBypassPermissionChecks: true },
          );
        const rows = await this.findAll(repository);
        const chosen = rows.find((row) => row.recordId === id);

        if (chosen === undefined) {
          return refused(
            'ACCOUNTING_CONNECTION_NOT_FOUND',
            'اتصال حسابداری انتخاب‌شده پیدا نشد',
          );
        }

        if (chosen.isActive !== true) {
          return refused(
            'ACCOUNTING_CONNECTION_DEFAULT_MUST_BE_ACTIVE',
            'اتصال غیرفعال را نمی‌توان به‌عنوان پیش‌فرض فضای کاری تنظیم کرد',
          );
        }

        await this.clearDefaults(repository, rows, id, actor);
        await repository.update({ id }, {
          isDefault: true,
          updatedBy: actor,
        } as never);
        const repaired = await this.enforceSingleActiveDefault(
          repository,
          actor,
        );

        return {
          kind: 'OK' as const,
          connections: await this.findAll(repository),
          message: repaired
            ? 'مقصد پیش‌فرض تغییر کرد؛ وضعیت ناسازگار به یک پیش‌فرض فعال واحد بازگردانده شد'
            : 'مقصد پیش‌فرض فضای کاری تغییر کرد',
        };
      }),
    );
  }

  // Soft retire: isActive=false. History, mappings and settings stay on the row. If the
  // row was the workspace default, isDefault is cleared in the same locked transaction and
  // no other connection is auto-promoted.
  async deactivateConnection(
    recordId: string,
    authContext: WorkspaceAuthContext,
  ): Promise<AccountingConnectionOutcome> {
    const authority = await this.resolveAuthority(authContext);

    if (authority === null) {
      return refused(
        'ACCOUNTING_SETTINGS_FORBIDDEN',
        'بازنشسته‌کردن اتصال حسابداری فقط برای مدیر فضای کاری یا هویت برنامهٔ مجاز انجام می‌شود',
      );
    }

    const id = recordId.trim();

    if (id === '') {
      return refused('INVALID_INPUT', 'اتصال حسابداری را انتخاب کنید');
    }

    const actor = this.actorFor(authContext);

    return this.inWorkspace(authContext, () =>
      this.runLocked(async (scope) => {
        const repository =
          scope.getRepository<WorkspaceAccountingConnectionRow>(
            'accountingConnection',
            { shouldBypassPermissionChecks: true },
          );
        const rows = await this.findAll(repository);
        const chosen = rows.find((row) => row.recordId === id);

        if (chosen === undefined) {
          return refused(
            'ACCOUNTING_CONNECTION_NOT_FOUND',
            'اتصال حسابداری انتخاب‌شده پیدا نشد',
          );
        }

        if (chosen.isActive !== true) {
          return {
            kind: 'OK' as const,
            connections: rows,
            message: 'این اتصال از قبل بازنشسته است',
          };
        }

        const wasDefault = chosen.isDefault === true;

        await repository.update({ id }, {
          isActive: false,
          // Retiring the default must not leave an inactive default badge, and must not
          // invent a replacement — the workspace stays without a default until set-default.
          ...(wasDefault ? { isDefault: false } : {}),
          updatedBy: actor,
        } as never);
        const repaired = await this.enforceSingleActiveDefault(
          repository,
          actor,
        );

        return {
          kind: 'OK' as const,
          connections: await this.findAll(repository),
          message: wasDefault
            ? repaired
              ? 'اتصال بازنشسته شد و پیش‌فرض فضای کاری برداشته شد؛ وضعیت ناسازگار نیز اصلاح شد'
              : 'اتصال بازنشسته شد و پیش‌فرض فضای کاری برداشته شد؛ مقصد پیش‌فرض دیگری خودکار انتخاب نشد'
            : 'اتصال حسابداری بازنشسته شد؛ سوابق و نگاشت‌ها حفظ شدند',
        };
      }),
    );
  }

  // Bring a retired connection back for new work. Reactivation never restores or invents
  // workspace default — that requires an explicit set-default after the row is active again.
  async reactivateConnection(
    recordId: string,
    authContext: WorkspaceAuthContext,
  ): Promise<AccountingConnectionOutcome> {
    const authority = await this.resolveAuthority(authContext);

    if (authority === null) {
      return refused(
        'ACCOUNTING_SETTINGS_FORBIDDEN',
        'فعال‌سازی مجدد اتصال حسابداری فقط برای مدیر فضای کاری یا هویت برنامهٔ مجاز انجام می‌شود',
      );
    }

    const id = recordId.trim();

    if (id === '') {
      return refused('INVALID_INPUT', 'اتصال حسابداری را انتخاب کنید');
    }

    const actor = this.actorFor(authContext);

    return this.inWorkspace(authContext, () =>
      this.runLocked(async (scope) => {
        const repository =
          scope.getRepository<WorkspaceAccountingConnectionRow>(
            'accountingConnection',
            { shouldBypassPermissionChecks: true },
          );
        const rows = await this.findAll(repository);
        const chosen = rows.find((row) => row.recordId === id);

        if (chosen === undefined) {
          return refused(
            'ACCOUNTING_CONNECTION_NOT_FOUND',
            'اتصال حسابداری انتخاب‌شده پیدا نشد',
          );
        }

        if (chosen.isActive === true) {
          return {
            kind: 'OK' as const,
            connections: rows,
            message: 'این اتصال از قبل فعال است',
          };
        }

        await repository.update({ id }, {
          isActive: true,
          // Explicit false: a corrupt inactive+default row must not come back as default.
          isDefault: false,
          updatedBy: actor,
        } as never);
        await this.enforceSingleActiveDefault(repository, actor);

        return {
          kind: 'OK' as const,
          connections: await this.findAll(repository),
          message:
            'اتصال دوباره فعال شد؛ برای استفاده به‌عنوان مقصد رسمی، پیش‌فرض فضای کاری را جداگانه تنظیم کنید',
        };
      }),
    );
  }

  // A health record is evidence, not configuration. The probe runs here, in the trusted
  // process, against an address that is resolved and validated for this request; only its
  // result is stored. The caller supplies neither a state, a time nor a message, so a
  // forged "OK" cannot exist.
  async testConnection(
    recordId: string,
    authContext: WorkspaceAuthContext,
  ): Promise<AccountingConnectionOutcome> {
    const authority = await this.resolveAuthority(authContext);

    if (authority === null) {
      return refused(
        'ACCOUNTING_SETTINGS_FORBIDDEN',
        'ثبت نتیجهٔ آزمایش اتصال برای این کاربر مجاز نیست',
      );
    }

    const id = recordId.trim();

    if (id === '') {
      return refused('INVALID_INPUT', 'اتصال حسابداری را انتخاب کنید');
    }

    return this.inWorkspace(authContext, async () => {
      const repository = this.repository();
      const existing = await repository.findOne({
        where: { id },
        select: CONNECTION_COLUMNS,
      });

      if (existing === null) {
        return refused(
          'ACCOUNTING_CONNECTION_NOT_FOUND',
          'اتصال حسابداری انتخاب‌شده پیدا نشد',
        );
      }

      const contract = accountingAdapterContract(readText(existing.adapterId));

      if (contract === null) {
        return refused(
          'ADAPTER_UNKNOWN',
          'نرم‌افزار اتصال آداپتور عملیاتی ندارد',
        );
      }

      const probe = await this.destinationProbe.probe(
        {
          adapterId: readText(existing.adapterId),
          isLive: contract.isLive,
          healthProbe: contract.healthProbe,
          baseUrl: readText(existing.baseUrl),
          transportApproved: existing.transportApproved === true,
          allowlist: readPrivateDestinationAllowlist(),
        },
        authContext,
        existing.id,
      );

      // A live vendor is not "verified" because it answered a read: nothing here proves
      // an accepted write or a mapped document, so the state stays LIVE_UNVERIFIED.
      const verificationState = contract.isLive ? 'LIVE_UNVERIFIED' : 'MOCK';
      // A mock's success is a simulated success. Saying "connection established" would
      // report a network event that never happened.
      const message =
        probe.healthState === 'OK'
          ? contract.isLive
            ? 'پاسخ سرور حسابداری دریافت شد؛ ارسال مالی همچنان غیرفعال است و اتصال واقعی تأیید نشده است'
            : 'آزمایش شبیه‌سازی‌شده موفق بود؛ هیچ تماس واقعی با نرم‌افزار حسابداری انجام نشد'
          : 'آزمایش اتصال ناموفق بود؛ هیچ سندی به مقصد ارسال نشد';
      const health: AccountingHealthView = {
        healthState: probe.healthState,
        message,
        detail: probe.detail,
        checkedAt: probe.checkedAt,
        latencyMs: probe.latencyMs,
      };
      const actor = this.actorFor(authContext);

      const stored = await this.runLocked(async (scope) => {
        const transactionalRepository =
          scope.getRepository<WorkspaceAccountingConnectionRow>(
            'accountingConnection',
            { shouldBypassPermissionChecks: true },
          );

        const current = await transactionalRepository.findOne({
          where: { id: existing.id },
          select: CONNECTION_COLUMNS,
        });
        if (
          current === null ||
          readText(current.adapterId) !== readText(existing.adapterId) ||
          readText(current.baseUrl) !== readText(existing.baseUrl) ||
          readText(current.adapterVersion) !==
            readText(existing.adapterVersion) ||
          current.transportApproved !== existing.transportApproved ||
          current.isActive !== existing.isActive ||
          readText(current.moneyUnit) !== readText(existing.moneyUnit) ||
          readText(current.lastHealthCheckAt) !==
            readText(existing.lastHealthCheckAt) ||
          readText(current.lastHealthMessage) !==
            readText(existing.lastHealthMessage)
        )
          return false;

        await transactionalRepository.update({ id: existing.id }, {
          healthState: probe.healthState,
          lastHealthMessage: probe.detail.slice(0, 2_000),
          lastHealthCheckAt: probe.checkedAt,
          verificationState,
          updatedBy: actor,
        } as never);
        return true;
      });

      if (!stored)
        return refused(
          'ACCOUNTING_CONNECTION_CHANGED',
          'تنظیمات اتصال هنگام آزمایش تغییر کرد؛ آزمایش را دوباره انجام دهید.',
        );
      return {
        kind: 'OK' as const,
        connections: await this.findAll(repository),
        message,
        health,
      };
    });
  }

  private inWorkspace<T>(
    authContext: WorkspaceAuthContext,
    work: () => Promise<T>,
  ): Promise<T> {
    return this.workspaceOrmManager.executeInWorkspaceContext(
      work,
      authContext,
    );
  }

  private async hasSalesRepresentativeReferences(
    scope: WorkspaceTransactionScope,
    removedIds: string[],
  ): Promise<boolean> {
    const quotation = await scope.getRepository<{ id: string; salesRepresentativeId: string | null }>('quotation', {
      shouldBypassPermissionChecks: true,
    }).findOne({
      where: { salesRepresentativeId: In(removedIds) } as never,
      select: { id: true },
      withDeleted: true,
    });

    if (quotation !== null) return true;

    // RAW_JSON is a Workspace ORM field. Page through only the historical snapshots,
    // not whole quotation objects, with a bounded keyset cursor.
    const revisions = scope.getRepository<{ id: string; snapshotJson: unknown }>('quotationRevision', {
      shouldBypassPermissionChecks: true,
    });
    const removed = new Set(removedIds);
    let after: string | null = null;
    for (;;) {
      const rows: { id: string; snapshotJson: unknown }[] = await revisions.find({
        ...(after === null ? {} : { where: { id: MoreThan(after) } as never }),
        select: { id: true, snapshotJson: true },
        order: { id: 'ASC' },
        take: 200,
        withDeleted: true,
      });
      for (const row of rows) {
        const snapshot = asRecord(row.snapshotJson);
        // An undecodable historical snapshot cannot establish that the rep is unused.
        if (snapshot === null) return true;
        const id = readText(asRecord(snapshot.salesRepresentativeSnapshot)?.id).toLowerCase();
        if (removed.has(id)) return true;
      }
      if (rows.length < 200) return false;
      const next = rows[rows.length - 1].id;
      if (next === after) return true;
      after = next;
    }
  }

  private runLocked<T>(
    work: (scope: WorkspaceTransactionScope) => Promise<T>,
  ): Promise<T> {
    return this.workspaceOrmManager.runInWorkspaceTransaction(async (scope) => {
      await acquireAccountingConnectionExclusiveLock(scope);

      return work(scope);
    });
  }

  private repository(): WorkspaceRepository<WorkspaceAccountingConnectionRow> {
    return this.workspaceOrmManager.getRepository<WorkspaceAccountingConnectionRow>(
      'accountingConnection',
      { shouldBypassPermissionChecks: true },
    );
  }

  private async findAll(
    repository: WorkspaceRepository<WorkspaceAccountingConnectionRow>,
  ): Promise<AccountingConnectionView[]> {
    const rows = await repository.find({
      select: CONNECTION_COLUMNS,
      order: { createdAt: 'ASC' },
    });

    return rows.map(toView);
  }

  private async clearDefaults(
    repository: WorkspaceRepository<WorkspaceAccountingConnectionRow>,
    rows: AccountingConnectionView[],
    keepRecordId: string,
    actor: ActorMetadata,
  ): Promise<void> {
    for (const row of rows) {
      if (row.isDefault && row.recordId !== keepRecordId) {
        await repository.update({ id: row.recordId }, {
          isDefault: false,
          updatedBy: actor,
        } as never);
      }
    }
  }

  // Repairs corruption (two defaults, or an inactive default) without inventing a default
  // when none exists. Returning true means a repair write happened.
  private async enforceSingleActiveDefault(
    repository: WorkspaceRepository<WorkspaceAccountingConnectionRow>,
    actor: ActorMetadata,
  ): Promise<boolean> {
    const rows = await this.findAll(repository);
    const validDefaults = rows.filter((row) =>
      isValidWorkspaceDefaultConnection({
        recordId: row.recordId,
        isActive: row.isActive,
        isDefault: row.isDefault,
      }),
    );
    let repaired = false;

    for (const row of rows) {
      if (row.isDefault && row.isActive !== true) {
        await repository.update({ id: row.recordId }, {
          isDefault: false,
          updatedBy: actor,
        } as never);
        repaired = true;
      }
    }

    if (validDefaults.length <= 1) {
      return repaired;
    }

    const keepId = validDefaults[0].recordId;

    for (const row of validDefaults.slice(1)) {
      await repository.update({ id: row.recordId }, {
        isDefault: false,
        updatedBy: actor,
      } as never);
      repaired = true;
    }

    // keepId is already true; silence unused if the slice emptied nothing else.
    void keepId;

    return repaired;
  }

  private actorFor(authContext: WorkspaceAuthContext): ActorMetadata {
    if (authContext.type === 'user') {
      return normalizeActor(
        buildCreatedByFromFullNameMetadata({
          fullNameMetadata: authContext.workspaceMember.name,
          workspaceMemberId: authContext.workspaceMemberId,
        }),
      );
    }

    if (authContext.type === 'apiKey') {
      return normalizeActor(
        buildCreatedByFromApiKey({ apiKey: authContext.apiKey }),
      );
    }

    if (authContext.type === 'application') {
      return normalizeActor(
        buildCreatedByFromApplication({
          application: authContext.application,
        }),
      );
    }

    return {
      source: FieldActorSource.SYSTEM,
      name: 'System',
      workspaceMemberId: null,
      context: {},
    };
  }
}
