import { Injectable, Optional } from '@nestjs/common';
import { isDefined } from 'twenty-shared/utils';
import { In, IsNull } from 'typeorm';

import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import {
  QuotationQueryValidationException,
  QuotationQueryValidationExceptionCode,
} from 'src/modules/quotation/exceptions/quotation-query-validation.exception';
import { QuotationIssuerAuthorityService } from 'src/modules/quotation/services/quotation-issuer-authority.service';
import {
  QuotationSellerAuthorityService,
  formatWorkspaceMemberDisplayName,
} from 'src/modules/quotation/services/quotation-seller-authority.service';
import { resolveSalesRepresentativeInScope } from 'src/modules/quotation/utils/sales-representative-directory.util';
import {
  buildQuotationRevisionSnapshot,
  type SealedSalesRepresentative,
  hashQuotationRevision,
  type QuotationRevisionHeaderRow,
  type QuotationRevisionLineRow,
  type SealedQuotationCustomer,
} from 'src/modules/quotation/utils/quotation-revision-snapshot.util';
import { validateQuotationPriceProvenance } from 'src/modules/quotation/utils/quotation-price-provenance.util';
import { readSealedQuotation } from 'src/modules/quotation/utils/quotation-sealed-display.util';

type PartySealRow = {
  id: string;
  name?:
    | string
    | { firstName?: string | null; lastName?: string | null }
    | null;
  nationalCode?: string | null;
  economicCode?: string | null;
  registrationNumber?: string | null;
  accountingCode?: string | null;
  customerCode?: string | null;
  accountingMobile?: string | null;
  accountingPhone?: string | null;
  accountingSecondPhone?: string | null;
  accountingFax?: string | null;
  accountingEmail?: string | null;
  phones?: { primaryPhoneNumber?: string | null } | null;
  emails?: { primaryEmail?: string | null } | null;
  address?: Record<string, unknown> | null;
  accountingAddress?: Record<string, unknown> | null;
};

const optionalText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

const buildCustomerSeal = async (
  scope: WorkspaceTransactionScope,
  header: QuotationRevisionHeaderRow,
): Promise<SealedQuotationCustomer> => {
  const id = header.companyId ?? header.personId;
  if (!id || !!header.companyId === !!header.personId) {
    throw new QuotationQueryValidationException(
      'REVISION_MISMATCH: exactly one customer is required',
      QuotationQueryValidationExceptionCode.FORBIDDEN,
    );
  }
  const company = !!header.companyId;
  const row = await scope
    .getRepository<PartySealRow>(company ? 'company' : 'person', {
      shouldBypassPermissionChecks: true,
    })
    .findOne({ where: { id } });
  const nativeName =
    typeof row?.name === 'string'
      ? row.name
      : [row?.name?.firstName, row?.name?.lastName].filter(Boolean).join(' ');
  const name = optionalText(nativeName);
  if (!row || row.id !== id || !name) {
    throw new QuotationQueryValidationException(
      'REVISION_MISMATCH: customer identity is unavailable',
      QuotationQueryValidationExceptionCode.FORBIDDEN,
    );
  }
  const address = company ? row.address : row.accountingAddress;
  return {
    id,
    kind: company ? 'COMPANY' : 'PERSON',
    name,
    nationalCode: optionalText(row.nationalCode),
    economicCode: optionalText(row.economicCode),
    registrationNumber: company ? optionalText(row.registrationNumber) : null,
    accountingCode: optionalText(row.accountingCode),
    customerCode: optionalText(row.customerCode),
    mobile: optionalText(
      company ? row.accountingMobile : row.phones?.primaryPhoneNumber,
    ),
    phone: optionalText(row.accountingPhone),
    secondPhone: optionalText(row.accountingSecondPhone),
    fax: optionalText(row.accountingFax),
    email: optionalText(
      company ? row.accountingEmail : row.emails?.primaryEmail,
    ),
    address: {
      street1: optionalText(address?.addressStreet1),
      street2: optionalText(address?.addressStreet2),
      city: optionalText(address?.addressCity),
      state: optionalText(address?.addressState),
      postcode: optionalText(address?.addressPostcode),
      country: optionalText(address?.addressCountry),
    },
  };
};

type QuotationRevisionRow = {
  id: string;
  version: number | null;
  status: string | null;
};

type SealedRevision = {
  revisionId: string;
  version: number;
  snapshotHash: string;
};

// Sealing happens inside the same transaction that flips the status and allocates the
// number, so a quotation can never be observed as issued without the bytes the customer
// was shown.
//
// WHY "IF MISSING" AND NOT "ON EVERY APPROVAL": the content is frozen once issued, so a
// second revision for the same approved content would be a second identity for one
// document. The check also backfills quotations that were approved before revisions were
// written, the first time they move through an issued state.
@Injectable()
export class QuotationRevisionService {
  constructor(
    @Optional()
    // Kept in the signature for DI/test ordering; a draft's own issuer is what gets sealed.
    _quotationIssuerAuthorityService?: QuotationIssuerAuthorityService,
    @Optional()
    private readonly quotationSellerAuthorityService?: QuotationSellerAuthorityService,
  ) {}

  // Invoked before the version claim and number allocation. Existing seals
  // are historical authority and never depend on today's catalog or permissions.
  async assertPriceAuthorityBeforeFirstSeal({
    transactionScope,
    quotationId,
    pricingDay,
    resolveRoleId,
  }: {
    transactionScope: WorkspaceTransactionScope;
    quotationId: string;
    pricingDay: string;
    resolveRoleId: () => Promise<string | null>;
  }): Promise<void> {
    const revisions = await transactionScope
      .getRepository<QuotationRevisionRow>('quotationRevision', {
        shouldBypassPermissionChecks: true,
      })
      .find({ where: { quotationId }, select: { id: true, status: true } });
    if (revisions.some((revision) => revision.status === 'ISSUED')) return;
    const header = await transactionScope
      .getRepository<QuotationRevisionHeaderRow>('quotation', {
        shouldBypassPermissionChecks: true,
      })
      .findOne({
        where: { id: quotationId },
        select: {
          id: true,
          currencyCode: true,
          selectedPriceListId: true,
          selectedPriceListName: true,
        },
      });
    const refuse = () =>
      new QuotationQueryValidationException(
        'PRICE_PROVENANCE_INVALID: قیمت یا فهرست معتبر نیست؛ پیش‌نویس را بازبینی و ذخیره کنید.',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    if (!header) throw refuse();
    const lines = await transactionScope
      .getRepository<QuotationRevisionLineRow>('quotationLine', {
        shouldBypassPermissionChecks: true,
      })
      .find({
        where: { quotationId },
        select: {
          id: true,
          itemId: true,
          unitPriceExact: true,
          selectedPriceListId: true,
          selectedPriceId: true,
          selectedPriceValidFrom: true,
          priceSourceKind: true,
        },
      });
    const roleId =
      header.selectedPriceListId || lines.some((line) => !!line.itemId)
        ? await resolveRoleId()
        : null;
    const result = await validateQuotationPriceProvenance(
      transactionScope,
      header,
      lines,
      roleId,
      pricingDay,
    );
    if (!result.ok) throw refuse();
  }

  async sealIfMissing({
    transactionScope,
    quotationId,
    issuedBy,
    issuedAt,
  }: {
    transactionScope: WorkspaceTransactionScope;
    quotationId: string;
    issuedBy: string | null;
    issuedAt: Date;
  }): Promise<SealedRevision | null> {
    const revisionRepository =
      transactionScope.getRepository<QuotationRevisionRow>(
        'quotationRevision',
        {
          shouldBypassPermissionChecks: true,
        },
      );

    const existingRevisions = await revisionRepository.find({
      where: { quotationId },
      select: { id: true, version: true, status: true },
    });

    if (existingRevisions.some((revision) => revision.status === 'ISSUED')) {
      return null;
    }

    const headerRepository = transactionScope.getRepository<
      QuotationRevisionHeaderRow & { version: number | null }
    >('quotation', { shouldBypassPermissionChecks: true });

    const header = await headerRepository.findOne({
      where: { id: quotationId },
      select: {
        id: true,
        version: true,
        quotationNumber: true,
        name: true,
        expiresAt: true,
        taxPolicyRecordId: true,
        taxAccountingCode: true,
        quotationCurrencyRecordId: true,
        currencyAccountingCode: true,
        currencyCode: true,
        taxPolicy: true,
        taxRateBasisPoints: true,
        dutyRateBasisPoints: true,
        paymentTerms: true,
        paymentDueDate: true,
        deliveryTerms: true,
        documentNotes: true,
        issuerLegalName: true,
        issuerNationalId: true,
        issuerEconomicCode: true,
        issuerAddress: true,
        issuerPhone: true,
        visitorName: true,
        sellerWorkspaceMemberId: true,
        salesRepresentativeId: true,
        salesRepresentativeCode: true,
        salesRepresentativeConnectionId: true,
        selectedPriceListId: true,
        selectedPriceListName: true,
        grossExact: true,
        lineDiscountExact: true,
        documentDiscountExact: true,
        netExact: true,
        taxExact: true,
        dutyExact: true,
        roundingExact: true,
        roundingRuleCode: true,
        roundingRuleName: true,
        roundingStepRials: true,
        preRoundTotalExact: true,
        totalExact: true,
        personId: true,
        companyId: true,
      },
    });

    if (!isDefined(header)) {
      throw new QuotationQueryValidationException(
        'quotation not found while sealing its revision',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    const lineRepository =
      transactionScope.getRepository<QuotationRevisionLineRow>(
        'quotationLine',
        { shouldBypassPermissionChecks: true },
      );

    const lines = await lineRepository.find({
      where: { quotationId },
      select: {
        id: true,
        description: true,
        name: true,
        kind: true,
        itemId: true,
        taxPolicyRecordId: true,
        taxAccountingCode: true,
        unit: true,
        unitRecordId: true,
        unitCode: true,
        unitAccountingCode: true,
        quantityExact: true,
        unitPriceExact: true,
        grossExact: true,
        discountExact: true,
        documentDiscountExact: true,
        taxExact: true,
        totalExact: true,
        taxPolicy: true,
        taxRateBasisPoints: true,
        dutyRateBasisPoints: true,
        selectedPriceListId: true,
        selectedPriceId: true,
        selectedPriceValidFrom: true,
        priceSourceKind: true,
      },
      order: { sortOrder: 'ASC' },
    });

    // The status/version UPDATE has already executed in this transaction.
    const version = header.version ?? 0;
    const revisionVersion =
      existingRevisions.reduce(
        (highest, revision) => Math.max(highest, revision.version ?? 0),
        0,
      ) + 1;

    // Only new seals require the issuer identity. Previously sealed bytes and hashes
    // are never regenerated, and historical readers retain their legacy contract.
    if (!header.issuerLegalName?.trim()) {
      throw new QuotationQueryValidationException(
        'ISSUER_REQUIRED: configure the issuer legal name before issuing a quotation',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    let sellerSeal: { workspaceMemberId: string; name: string } | null = null;
    let salesRepresentativeSeal: SealedSalesRepresentative | null = null;
    const rawSellerMemberId = (header.sellerWorkspaceMemberId ?? '').trim();
    const rawRepresentativeId = (header.salesRepresentativeId ?? '').trim();

    if (rawRepresentativeId !== '') {
      // The code sent to accounting is fixed here, from the directory as it stands at
      // issue time; later directory edits never reach an issued document.
      const representative = await resolveSalesRepresentativeInScope(
        transactionScope,
        rawRepresentativeId,
        header.salesRepresentativeConnectionId,
      );

      if (!representative.ok || !representative.value.isActive) {
        throw new QuotationQueryValidationException(
          representative.ok
            ? 'SALES_REP_INACTIVE: the quotation sales representative is inactive'
            : `${representative.code}: ${representative.message}`,
          QuotationQueryValidationExceptionCode.FORBIDDEN,
        );
      }

      salesRepresentativeSeal = {
        id: representative.value.id,
        name: representative.value.name,
        accountingCode: representative.value.code,
        connectionId: representative.value.connectionId,
      };

      if (
        (header.visitorName ?? '').trim() !== salesRepresentativeSeal.name ||
        (header.salesRepresentativeCode ?? '').trim() !==
          salesRepresentativeSeal.accountingCode
      ) {
        await headerRepository.update({ id: quotationId }, {
          visitorName: salesRepresentativeSeal.name,
          salesRepresentativeCode: salesRepresentativeSeal.accountingCode,
        } as never);
        header.visitorName = salesRepresentativeSeal.name;
        header.salesRepresentativeCode = salesRepresentativeSeal.accountingCode;
      }
    } else if (rawSellerMemberId !== '') {
      if (this.quotationSellerAuthorityService) {
        const resolvedSeller =
          await this.quotationSellerAuthorityService.resolveActiveSellerInScope(
            {
              transactionScope,
              workspaceId: transactionScope.workspaceId,
              roleId: null,
              workspaceMemberId: rawSellerMemberId,
            },
          );

        if (!resolvedSeller) {
          throw new QuotationQueryValidationException(
            'SELLER_MEMBER_NOT_AVAILABLE: selected seller workspaceMember is not active in this workspace',
            QuotationQueryValidationExceptionCode.FORBIDDEN,
          );
        }

        sellerSeal = {
          workspaceMemberId: resolvedSeller.id,
          name: resolvedSeller.label,
        };
      } else {
        const memberRepo = transactionScope.getRepository<{
          id: string;
          deletedAt?: Date | string | null;
          userEmail?: string | null;
          nameFirstName?: string | null;
          nameLastName?: string | null;
        }>('workspaceMember', { shouldBypassPermissionChecks: true });
        const rawMember = await memberRepo.findOne({
          where: { id: rawSellerMemberId, deletedAt: IsNull() },
        });
        const label = rawMember
          ? formatWorkspaceMemberDisplayName(rawMember)
          : null;

        if (!rawMember || rawMember.deletedAt || !label) {
          throw new QuotationQueryValidationException(
            'SELLER_MEMBER_NOT_AVAILABLE: selected seller workspaceMember is not active in this workspace',
            QuotationQueryValidationExceptionCode.FORBIDDEN,
          );
        }

        sellerSeal = { workspaceMemberId: rawMember.id, name: label };
      }

      if ((header.visitorName ?? '').trim() !== sellerSeal.name) {
        await headerRepository.update({ id: quotationId }, {
          visitorName: sellerSeal.name,
        } as never);
        header.visitorName = sellerSeal.name;
      }
    }

    const customer = await buildCustomerSeal(transactionScope, header);
    const itemIds = [
      ...new Set(lines.flatMap((line) => (line.itemId ? [line.itemId] : []))),
    ];
    const items =
      itemIds.length === 0
        ? []
        : await transactionScope
            .getRepository<{
              id: string;
              sku: string | null;
              accountingCode: string | null;
            }>('catalogItem', { shouldBypassPermissionChecks: true })
            .find({
              where: { id: In(itemIds) },
              select: { id: true, sku: true, accountingCode: true },
            });
    const itemById = new Map(items.map((item) => [item.id, item]));
    if (itemIds.some((id) => !itemById.has(id))) {
      throw new QuotationQueryValidationException(
        'REVISION_MISMATCH: a referenced item is unavailable',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }
    // Newly issued documents require resolved units; historical issued seals are unchanged.
    if (
      lines.some(
        (line) =>
          !line.unitRecordId ||
          !line.unitCode?.trim() ||
          !line.unit?.trim() ||
          typeof line.unitAccountingCode !== 'string',
      )
    ) {
      throw new QuotationQueryValidationException(
        'UNIT_MAPPING_REQUIRED: save the draft with resolved unit references before issuing',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }
    const built = buildQuotationRevisionSnapshot({
      header,
      lines: lines.map((line) => {
        const item = line.itemId ? itemById.get(line.itemId) : undefined;
        return {
          ...line,
          itemSku: item?.sku ?? null,
          itemAccountingCode: item?.accountingCode ?? null,
        };
      }),
      version,
      issuedAt,
      identity: {
        revisionNumber: revisionVersion,
        customer,
        ...(sellerSeal ? { seller: sellerSeal } : {}),
        ...(salesRepresentativeSeal
          ? { salesRepresentative: salesRepresentativeSeal }
          : {}),
      },
    });

    if (!built.ok) {
      // Sealing inconsistent numbers would preserve a document nobody can reproduce, so
      // the transition is refused and the quotation stays as it was.
      throw new QuotationQueryValidationException(
        `${built.code}: ${built.detail}`,
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    const snapshotHash = hashQuotationRevision(built.snapshot);
    // Fail closed before write: the row that would be stored must already be a
    // readable sealed document (non-empty snapshot, issuedAt, matching hash).
    if (
      readSealedQuotation(
        built.snapshot,
        snapshotHash,
        quotationId,
        revisionVersion,
      ) === null
    ) {
      throw new QuotationQueryValidationException(
        'REVISION_MISMATCH: sealed snapshot failed readback validation',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    const inserted = await revisionRepository.insert({
      name: `${built.snapshot.quotationNumber} v${revisionVersion}`,
      version: revisionVersion,
      status: 'ISSUED',
      snapshotJson: built.snapshot,
      snapshotHash,
      // Record columns use exact decimal IRR; only the hashed seal uses integer micros.
      totalExact: header.totalExact as string,
      issuedAt,
      issuedBy,
      quotationId,
    });

    const revisionId = inserted.identifiers[0]?.id;

    if (typeof revisionId !== 'string') {
      throw new QuotationQueryValidationException(
        'revision was built but could not be stored',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    }

    return { revisionId, version: revisionVersion, snapshotHash };
  }
}
