import { Injectable, Logger } from '@nestjs/common';
import { isNonEmptyString } from '@sniptt/guards';
import { isDefined } from 'twenty-shared/utils';

import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { QuotationPermissionService } from 'src/modules/quotation/services/quotation-permission.service';
import {
  QuotationQueryValidationException,
  QuotationQueryValidationExceptionCode,
} from 'src/modules/quotation/exceptions/quotation-query-validation.exception';
import {
  type QuotationPdfInput,
  type QuotationPdfLine,
} from 'src/modules/quotation/pdf/quotation-pdf-document';
import { renderQuotationPdf } from 'src/modules/quotation/pdf/render-quotation-pdf';
import {
  formatExactAmountWithCurrency,
  formatExactAmountForDisplay,
  formatBasisPointsAsPersianPercent,
  formatJalaliDateFromInstant,
  isSignificantExactAmount,
  resolveCurrencyLabel,
  subtractExactAmounts,
  toPersianDigits,
} from 'src/modules/quotation/utils/quotation-pdf-display.util';

import {
  decodeRevisionLine,
  formatSealedMicros,
  readSealedQuotation,
} from 'src/modules/quotation/utils/quotation-sealed-display.util';

type QuotationPdfRow = {
  status: string;
  customerName: string | null;
  expiresAt: string | Date | null;
  identityNote?: string;
  customerDetails?: string[];
  id: string;
  name: string | null;
  quotationNumber: string | null;
  grossExact: string | null;
  lineDiscountExact: string | null;
  documentDiscountExact: string | null;
  netExact: string | null;
  taxExact: string | null;
  taxRateBasisPoints: string | null;
  dutyExact: string | null;
  dutyRateBasisPoints: string | null;
  roundingExact: string | null;
  roundingStepRials: string | null;
  totalExact: string | null;
  paymentTerms: string | null;
  paymentDueDate?: string | Date | null;
  deliveryTerms?: string | null;
  documentNotes?: string | null;
  issuerLegalName?: string | null;
  issuerNationalId?: string | null;
  issuerEconomicCode?: string | null;
  issuerAddress?: string | null;
  issuerPhone?: string | null;
  visitorName?: string | null;
  selectedPriceListName?: string | null;
  currencyCode: string | null;
  personId: string | null;
  companyId: string | null;
  sentAt: string | Date | null;
  customerType: string | null;
};

type QuotationLinePdfRow = {
  unit: string | null;
  id: string;
  name: string | null;
  description: string | null;
  quantityExact: string | null;
  unitPriceExact: string | null;
  discountExact: string | null;
  taxExact: string | null;
  totalExact: string | null;
  sortOrder: number | null;
};

type PersonNameRow = {
  id: string;
  name: { firstName: string | null; lastName: string | null } | null;
};

type CompanyNameRow = {
  id: string;
  name: string | null;
};

export type QuotationPdfResult = {
  buffer: Buffer;
  fileName: string;
};

const LINE_DESCRIPTION_FALLBACK = '—';

@Injectable()
export class QuotationPdfService {
  private readonly logger = new Logger(QuotationPdfService.name);

  constructor(
    private readonly workspaceOrmManager: WorkspaceOrmManager,
    private readonly quotationPermissionService: QuotationPermissionService,
  ) {}

  async generateQuotationPdf({
    authContext,
    quotationId,
  }: {
    authContext: WorkspaceAuthContext;
    quotationId: string;
  }): Promise<QuotationPdfResult> {
    let stage = 'load';
    try {
      const { quotation, lines, customerName } =
        await this.loadQuotationContext(authContext, quotationId);

      stage = 'format';
      const currencyLabel = resolveCurrencyLabel(quotation.currencyCode);
      const pdfInput = this.buildPdfInput({
        quotation,
        lines,
        customerName,
        currencyLabel,
      });
      stage = 'render';
      const buffer = await renderQuotationPdf(pdfInput);
      const fileName = this.buildFileName(quotation);

      return { buffer, fileName };
    } catch (error) {
      // No document content, customer data, credentials, messages or raw stack.
      const kind =
        error instanceof QuotationQueryValidationException
          ? 'Validation'
          : error instanceof TypeError
            ? 'TypeError'
            : error instanceof RangeError
              ? 'RangeError'
              : error instanceof Error
                ? 'Error'
                : 'Unknown';
      this.logger.warn('Quotation PDF failed at ' + stage + ' (' + kind + ')');
      throw error;
    }
  }

  private async loadQuotationContext(
    authContext: WorkspaceAuthContext,
    quotationId: string,
  ): Promise<{
    quotation: QuotationPdfRow;
    lines: QuotationLinePdfRow[];
    customerName: string;
  }> {
    const roleId =
      await this.quotationPermissionService.resolveRoleId(authContext);
    const forbidden = () =>
      new QuotationQueryValidationException(
        'PERMISSION_MISSING: full quotation document read access is required',
        QuotationQueryValidationExceptionCode.FORBIDDEN,
      );
    if (!roleId) throw forbidden();
    const permissions = { unionOf: [roleId] };

    return this.workspaceOrmManager.executeInWorkspaceContext(async () => {
      const quotationRepository =
        this.workspaceOrmManager.getRepository<QuotationPdfRow>(
          'quotation',
          permissions,
        );
      const quotation = await quotationRepository.findOne({
        where: { id: quotationId },
        select: {
          id: true,
          status: true,
          customerName: true,
          expiresAt: true,
          name: true,
          quotationNumber: true,
          grossExact: true,
          lineDiscountExact: true,
          documentDiscountExact: true,
          netExact: true,
          taxExact: true,
          taxRateBasisPoints: true,
          dutyExact: true,
          dutyRateBasisPoints: true,
          roundingExact: true,
          roundingStepRials: true,
          totalExact: true,
          paymentTerms: true,
          currencyCode: true,
          personId: true,
          companyId: true,
          sentAt: true,
          customerType: true,
        },
      });

      if (!isDefined(quotation)) {
        throw new QuotationQueryValidationException(
          'quotation not found',
          QuotationQueryValidationExceptionCode.FORBIDDEN,
        );
      }

      // Issued documents require quotation and revision ACL, not a live master
      // lookup. A historical customer may have been deleted or changed.
      const revisionWhere = { quotationId, status: 'ISSUED' };
      // A privileged count is used only as a completeness guard; no hidden
      // revision or count is returned to the caller. Do not fall back to an
      // editable draft PDF when a sealed revision exists but is not readable.
      const expectedRevisionCount = await this.workspaceOrmManager
        .getRepository('quotationRevision', {
          shouldBypassPermissionChecks: true,
        })
        .count({ where: revisionWhere });
      if (expectedRevisionCount > 1) throw forbidden();
      const revisions =
        expectedRevisionCount === 0
          ? []
          : await this.workspaceOrmManager
              .getRepository<{
                id: string;
                version: number | null;
                snapshotJson: unknown;
                snapshotHash: string;
              }>('quotationRevision', permissions)
              .find({
                where: revisionWhere,
                select: {
                  id: true,
                  version: true,
                  snapshotJson: true,
                  snapshotHash: true,
                },
                take: 2,
              });
      if (revisions.length !== expectedRevisionCount) throw forbidden();
      if (
        revisions.length > 0 ||
        !['DRAFT', 'PENDING_INTERNAL_APPROVAL', 'CANCELLED'].includes(
          quotation.status,
        )
      ) {
        const row = revisions.length === 1 ? revisions[0] : undefined;
        const sealed =
          row &&
          readSealedQuotation(
            row.snapshotJson,
            row.snapshotHash,
            quotationId,
            row.version,
          );
        if (!sealed) {
          throw new QuotationQueryValidationException(
            'REVISION_MISMATCH: issued PDF requires one valid sealed revision',
            QuotationQueryValidationExceptionCode.FORBIDDEN,
          );
        }
        let lineDiscount = BigInt(0);
        let documentDiscount = BigInt(0);
        const lines = sealed.lines.map((line, index): QuotationLinePdfRow => {
          const decoded = decodeRevisionLine(line);
          if (!decoded.ok)
            throw new QuotationQueryValidationException(
              'TOTALS_INCONSISTENT: invalid sealed line',
              QuotationQueryValidationExceptionCode.FORBIDDEN,
            );
          const value = decoded.value;
          lineDiscount += value.lineDiscount;
          documentDiscount += value.documentDiscount;
          return {
            id: line.lineId,
            name: line.name ?? null,
            description: [
              line.name,
              line.description === line.name ? null : line.description,
              line.itemSku ? 'کد کالا: ' + line.itemSku : null,
            ]
              .filter(Boolean)
              .join(' — '),
            unit: line.unit,
            quantityExact: formatSealedMicros(value.quantity),
            unitPriceExact: formatSealedMicros(value.unitPrice),
            discountExact: formatSealedMicros(
              value.lineDiscount + value.documentDiscount,
            ),
            taxExact: formatSealedMicros(value.tax),
            totalExact: formatSealedMicros(value.total),
            sortOrder: index,
          };
        });
        const exact = (value: string | undefined) =>
          formatSealedMicros(BigInt(value ?? '0'));
        const customer = sealed.customerSnapshot;
        const customerDetails = customer
          ? [
              customer.nationalCode
                ? 'شناسه/کد ملی: ' + customer.nationalCode
                : '',
              customer.economicCode
                ? 'کد اقتصادی: ' + customer.economicCode
                : '',
              customer.registrationNumber
                ? 'شماره ثبت: ' + customer.registrationNumber
                : '',
              [
                customer.address?.state,
                customer.address?.city,
                customer.address?.street1,
                customer.address?.street2,
                customer.address?.postcode,
              ]
                .filter(Boolean)
                .join('، '),
            ].filter(Boolean)
          : [];
        return {
          quotation: {
            ...quotation,
            name: sealed.documentTitle ?? 'پیش‌فاکتور',
            quotationNumber: sealed.quotationNumber,
            currencyCode: sealed.currencyCode,
            paymentTerms: sealed.paymentTerms,
            paymentDueDate: sealed.paymentDueDate ?? null,
            deliveryTerms: sealed.deliveryTerms ?? null,
            documentNotes: sealed.documentNotes ?? null,
            visitorName:
              sealed.sellerSnapshot?.name ?? sealed.visitorName ?? null,
            selectedPriceListName: sealed.selectedPriceListName ?? null,
            issuerLegalName: sealed.issuerSnapshot?.legalName ?? null,
            issuerNationalId: sealed.issuerSnapshot?.nationalId ?? null,
            issuerEconomicCode: sealed.issuerSnapshot?.economicCode ?? null,
            issuerAddress: sealed.issuerSnapshot?.address ?? null,
            issuerPhone: sealed.issuerSnapshot?.phone ?? null,
            sentAt: sealed.issuedAt,
            expiresAt: sealed.expiresAt ?? null,
            grossExact: exact(sealed.totals.grossMicros),
            lineDiscountExact: formatSealedMicros(lineDiscount),
            documentDiscountExact: formatSealedMicros(documentDiscount),
            netExact: exact(sealed.totals.netMicros),
            taxExact: exact(sealed.totals.taxMicros),
            dutyExact: exact(sealed.totals.dutyMicros),
            roundingExact: exact(sealed.totals.roundingMicros),
            totalExact: exact(sealed.totals.totalMicros),
            taxRateBasisPoints: sealed.taxRateBasisPoints,
            dutyRateBasisPoints: sealed.dutyRateBasisPoints ?? null,
            roundingStepRials: sealed.roundingStepRials ?? null,
            customerDetails,
            identityNote: customer
              ? undefined
              : 'نسخه قدیمی: مشخصات مشتری در نسخه قطعی ثبت نشده است.',
          },
          lines,
          customerName: customer?.name ?? '—',
        };
      }

      // Only an editable document uses the current customer and its ACL.
      const liveCustomerName = await this.tryResolveCustomerName(
        quotation,
        roleId,
      );
      if (liveCustomerName === null) {
        throw new QuotationQueryValidationException(
          'PERMISSION_MISSING: quotation customer is not readable',
          QuotationQueryValidationExceptionCode.FORBIDDEN,
        );
      }

      const lineRepository =
        this.workspaceOrmManager.getRepository<QuotationLinePdfRow>(
          'quotationLine',
          permissions,
        );
      const expectedLineCount = await this.workspaceOrmManager
        .getRepository('quotationLine', { shouldBypassPermissionChecks: true })
        .count({ where: { quotationId } });
      if (expectedLineCount > 200) throw forbidden();
      const lines = await lineRepository.find({
        where: { quotationId },
        select: {
          id: true,
          name: true,
          description: true,
          unit: true,
          quantityExact: true,
          unitPriceExact: true,
          discountExact: true,
          taxExact: true,
          totalExact: true,
          sortOrder: true,
        },
        order: { sortOrder: 'ASC' },
        take: 200,
      });
      if (lines.length !== expectedLineCount) throw forbidden();

      return { quotation, lines, customerName: liveCustomerName };
    }, authContext);
  }

  private async tryResolveCustomerName(
    quotation: QuotationPdfRow,
    roleId: string,
  ): Promise<string | null> {
    const permissions = { unionOf: [roleId] };
    if (isNonEmptyString(quotation.companyId)) {
      const company = await this.workspaceOrmManager
        .getRepository<CompanyNameRow>('company', permissions)
        .findOne({
          where: { id: quotation.companyId },
          select: { id: true, name: true },
        });

      if (isDefined(company)) return company.name || '—';
    }

    if (isNonEmptyString(quotation.personId)) {
      const person = await this.workspaceOrmManager
        .getRepository<PersonNameRow>('person', permissions)
        // A person has no `name` column; selecting one throws before the PDF is
        // built. The composite sub-columns are what the ORM can read.
        .findOne({
          where: { id: quotation.personId },
          select: { id: true, nameFirstName: true, nameLastName: true },
        });

      // The ORM returns `name` as a composite object; the flat columns are not hydrated.
      const firstName = isNonEmptyString(person?.name?.firstName)
        ? person.name.firstName
        : '';
      const lastName = isNonEmptyString(person?.name?.lastName)
        ? person.name.lastName
        : '';
      const personName = `${firstName} ${lastName}`.trim();

      if (isDefined(person)) return personName || '—';
    }

    return null;
  }

  private buildPdfInput({
    quotation,
    lines,
    customerName,
    currencyLabel,
  }: {
    quotation: QuotationPdfRow;
    lines: QuotationLinePdfRow[];
    customerName: string;
    currencyLabel: string;
  }): QuotationPdfInput {
    const title = isNonEmptyString(quotation.name)
      ? quotation.name
      : 'پیش‌فاکتور';
    const quotationNumber = isNonEmptyString(quotation.quotationNumber)
      ? toPersianDigits(quotation.quotationNumber)
      : toPersianDigits(quotation.id.slice(0, 8));

    const sentAt =
      quotation.sentAt instanceof Date
        ? quotation.sentAt.toISOString()
        : (quotation.sentAt ?? null);
    const jalaliDate =
      sentAt !== null
        ? (formatJalaliDateFromInstant(sentAt) ?? undefined)
        : undefined;

    const pdfLines = lines.map((line) =>
      this.mapLineToPdf(line, currencyLabel),
    );
    const total = isNonEmptyString(quotation.totalExact)
      ? formatExactAmountWithCurrency(quotation.totalExact, currencyLabel)
      : formatExactAmountWithCurrency('0.000000', currencyLabel);

    const formatStored = (value: string | null | undefined) =>
      isNonEmptyString(value) && isSignificantExactAmount(value)
        ? formatExactAmountWithCurrency(value, currencyLabel)
        : undefined;

    // The stored tax is tax + duty. Showing that sum under "مالیات" while also showing
    // a duty row would count duty twice, so the tax row gets the exact remainder. Both
    // figures come from stored amounts; nothing is re-derived here.
    const taxOnlyExact =
      quotation.dutyExact === null || quotation.dutyExact === undefined
        ? quotation.taxExact
        : subtractExactAmounts(quotation.taxExact, quotation.dutyExact);

    return {
      title,
      // For a sealed document sentAt is populated exclusively from sealed.issuedAt.
      // Supplying both PDF dates prevents the renderer's default wall-clock metadata.
      documentTimestamp:
        sentAt && Number.isFinite(Date.parse(sentAt)) ? sentAt : undefined,
      quotationNumber,
      customerName,
      jalaliDate,
      validUntil: quotation.expiresAt
        ? (formatJalaliDateFromInstant(
            quotation.expiresAt instanceof Date
              ? quotation.expiresAt.toISOString()
              : quotation.expiresAt,
          ) ?? undefined)
        : undefined,
      customerDetails: quotation.customerDetails,
      identityNote: quotation.identityNote,
      paymentTerms: isNonEmptyString(quotation.paymentTerms)
        ? quotation.paymentTerms
        : undefined,
      paymentDueDate: quotation.paymentDueDate
        ? (formatJalaliDateFromInstant(
            quotation.paymentDueDate instanceof Date
              ? quotation.paymentDueDate.toISOString()
              : quotation.paymentDueDate,
          ) ?? undefined)
        : undefined,
      deliveryTerms: isNonEmptyString(quotation.deliveryTerms)
        ? quotation.deliveryTerms
        : undefined,
      documentNotes: isNonEmptyString(quotation.documentNotes)
        ? quotation.documentNotes
        : undefined,
      visitorName: isNonEmptyString(quotation.visitorName)
        ? quotation.visitorName
        : undefined,
      priceListName: isNonEmptyString(quotation.selectedPriceListName)
        ? quotation.selectedPriceListName
        : undefined,
      issuerLines: (() => {
        if (!isNonEmptyString(quotation.issuerLegalName)) {
          return undefined;
        }

        const rows = [quotation.issuerLegalName];

        if (isNonEmptyString(quotation.issuerNationalId)) {
          rows.push(`شناسه ملی: ${quotation.issuerNationalId}`);
        }

        if (isNonEmptyString(quotation.issuerEconomicCode)) {
          rows.push(`کد اقتصادی: ${quotation.issuerEconomicCode}`);
        }

        if (isNonEmptyString(quotation.issuerAddress)) {
          rows.push(quotation.issuerAddress);
        }

        if (isNonEmptyString(quotation.issuerPhone)) {
          rows.push(`تلفن: ${quotation.issuerPhone}`);
        }

        return rows;
      })(),
      currencyLabel,
      lines: pdfLines,
      // Stored breakdown only — never recompute money in the PDF layer.
      subtotals: {
        gross: formatStored(quotation.grossExact),
        lineDiscount: formatStored(quotation.lineDiscountExact),
        documentDiscount: formatStored(quotation.documentDiscountExact),
        net: formatStored(quotation.netExact),
        tax: formatStored(taxOnlyExact),
        taxRatePercent:
          formatBasisPointsAsPersianPercent(quotation.taxRateBasisPoints) ??
          undefined,
        duty: formatStored(quotation.dutyExact),
        dutyRatePercent:
          formatBasisPointsAsPersianPercent(quotation.dutyRateBasisPoints) ??
          undefined,
        rounding: formatStored(quotation.roundingExact),
        roundingStepLabel: isNonEmptyString(quotation.roundingStepRials)
          ? `مبنای ${toPersianDigits(quotation.roundingStepRials)} ریال`
          : undefined,
      },
      total,
    };
  }

  private mapLineToPdf(
    line: QuotationLinePdfRow,
    currencyLabel: string,
  ): QuotationPdfLine {
    const description = isNonEmptyString(line.description)
      ? line.description
      : isNonEmptyString(line.name)
        ? line.name
        : LINE_DESCRIPTION_FALLBACK;

    const quantity = isNonEmptyString(line.quantityExact)
      ? formatExactAmountForDisplay(line.quantityExact)
      : toPersianDigits('0');

    const unitPrice = isNonEmptyString(line.unitPriceExact)
      ? formatExactAmountWithCurrency(line.unitPriceExact, currencyLabel)
      : formatExactAmountWithCurrency('0.000000', currencyLabel);

    const pdfLine: QuotationPdfLine = {
      description,
      quantity: isNonEmptyString(line.unit)
        ? quantity + ' ' + line.unit
        : quantity,
      unitPrice,
    };

    if (isSignificantExactAmount(line.discountExact)) {
      pdfLine.discount = formatExactAmountWithCurrency(
        line.discountExact as string,
        currencyLabel,
      );
    }

    if (isSignificantExactAmount(line.taxExact)) {
      pdfLine.tax = formatExactAmountWithCurrency(
        line.taxExact as string,
        currencyLabel,
      );
    }

    if (isSignificantExactAmount(line.totalExact)) {
      pdfLine.lineTotal = formatExactAmountWithCurrency(
        line.totalExact as string,
        currencyLabel,
      );
    }

    return pdfLine;
  }

  private buildFileName(quotation: QuotationPdfRow): string {
    const stem = isNonEmptyString(quotation.quotationNumber)
      ? quotation.quotationNumber.replace(/[^\w.-]+/g, '_')
      : quotation.id;

    return `quotation-${stem}.pdf`;
  }
}
