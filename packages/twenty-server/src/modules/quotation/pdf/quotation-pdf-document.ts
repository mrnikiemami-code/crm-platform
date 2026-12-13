import { createElement, type ReactElement } from 'react';

import {
  Document,
  type DocumentProps,
  Font,
  Page,
  StyleSheet,
  Text,
  View,
  type ViewProps,
} from '@react-pdf/renderer';
import { isNonEmptyString } from '@sniptt/guards';

import { applyPersianPdfTextLayerFixes } from 'src/modules/quotation/pdf/fontkit-zwnj-preservation';
import { resolvePersianFont } from 'src/modules/quotation/pdf/persian-font';

// createElement instead of JSX because the twenty-server build compiles with tsx disabled.

export const QUOTATION_PDF_FONT_FAMILY = 'QuotationPersian';

let fontsRegistered = false;

export const registerQuotationPdfFont = (): void => {
  applyPersianPdfTextLayerFixes();

  if (fontsRegistered) {
    return;
  }

  const font = resolvePersianFont();

  Font.register({
    family: QUOTATION_PDF_FONT_FAMILY,
    fonts: [
      {
        src: `data:font/ttf;base64,${font.bytes.toString('base64')}`,
      },
    ],
  });

  fontsRegistered = true;
};

const RTL_TEXT_STYLE = {
  direction: 'rtl' as const,
  textAlign: 'right' as const,
};

const styles = StyleSheet.create({
  page: {
    paddingTop: 40,
    paddingBottom: 48,
    paddingHorizontal: 40,
    fontSize: 10,
    fontFamily: QUOTATION_PDF_FONT_FAMILY,
    lineHeight: 1.6,
    color: '#1a1a1a',
  },
  heading: { fontSize: 16, marginBottom: 6, textAlign: 'right' },
  meta: { fontSize: 9, color: '#555555', marginBottom: 6, textAlign: 'right' },
  tableHeader: {
    flexDirection: 'row-reverse',
    borderBottomWidth: 1,
    borderBottomColor: '#d0d0d0',
    paddingBottom: 4,
    marginBottom: 4,
  },
  tableRow: {
    flexDirection: 'row-reverse',
    paddingVertical: 2,
  },
  cellNarrow: { textAlign: 'center', paddingHorizontal: 3 },
  cellMoney: { textAlign: 'left', paddingHorizontal: 3 },
  cellDescription: { textAlign: 'right', paddingHorizontal: 4 },
  subtotalRow: {
    flexDirection: 'row-reverse',
    paddingVertical: 2,
  },
  totalRow: {
    flexDirection: 'row-reverse',
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#d0d0d0',
  },
  totalLabel: { width: '60%', textAlign: 'right', paddingHorizontal: 4 },
  totalValue: { width: '40%', textAlign: 'left', paddingHorizontal: 4 },
  footer: {
    position: 'absolute',
    bottom: 20,
    left: 40,
    right: 40,
    fontSize: 8,
    color: '#888888',
    textAlign: 'center',
  },
});

export type QuotationPdfLine = {
  description: string;
  quantity: string;
  unitPrice: string;
  discount?: string;
  tax?: string;
  lineTotal?: string;
};

export type QuotationPdfSubtotals = {
  gross?: string;
  lineDiscount?: string;
  documentDiscount?: string;
  discount?: string;
  net?: string;
  tax?: string;
  // The sealed rate, shown beside the tax amount. Absent on documents issued
  // before configurable policies; the amount is still the stored one.
  taxRatePercent?: string;
  // Duty is a component of the same policy, so it gets its own row whenever the
  // document carries it. Hiding it inside the tax total would misstate what the
  // customer is being asked to pay.
  duty?: string;
  dutyRatePercent?: string;
  rounding?: string;
  roundingStepLabel?: string;
};

export type QuotationPdfInput = {
  title: string;
  // Sealed documents use their immutable issue instant, never the render clock.
  documentTimestamp?: string;
  quotationNumber: string;
  customerName: string;
  jalaliDate?: string;
  validUntil?: string;
  customerDetails?: string[];
  identityNote?: string;
  paymentTerms?: string;
  paymentDueDate?: string;
  deliveryTerms?: string;
  documentNotes?: string;
  visitorName?: string;
  priceListName?: string;
  issuerLines?: string[];
  currencyLabel: string;
  lines: QuotationPdfLine[];
  subtotals?: QuotationPdfSubtotals;
  total: string;
};

type TableLayout = {
  descriptionWidth: string;
  narrowWidth: string;
  showDiscount: boolean;
  showTax: boolean;
  showLineTotal: boolean;
};

const resolveTableLayout = (lines: QuotationPdfLine[]): TableLayout => {
  const showDiscount = lines.some((line) => isNonEmptyString(line.discount));
  const showTax = lines.some((line) => isNonEmptyString(line.tax));
  const showLineTotal = lines.some((line) => isNonEmptyString(line.lineTotal));
  const narrowColumnCount =
    1 + // quantity
    1 + // unit price
    (showDiscount ? 1 : 0) +
    (showTax ? 1 : 0) +
    (showLineTotal ? 1 : 0);
  const narrowTotalPercent = Math.min(55, narrowColumnCount * 11);
  const descriptionWidth = `${100 - narrowTotalPercent}%`;
  const narrowWidth = `${narrowTotalPercent / narrowColumnCount}%`;

  return {
    descriptionWidth,
    narrowWidth,
    showDiscount,
    showTax,
    showLineTotal,
  };
};

const tableCell = (
  baseStyle: ViewProps['style'],
  text: string,
  key?: string,
): ReactElement =>
  createElement(
    View,
    { style: baseStyle, ...(key === undefined ? {} : { key }) },
    createElement(Text, { style: RTL_TEXT_STYLE }, text),
  );

const buildMetaLines = (input: QuotationPdfInput): string[] => {
  const lines: string[] = [
    `شماره ${input.quotationNumber} — ${input.customerName}`,
  ];

  if (isNonEmptyString(input.jalaliDate)) {
    lines.push(`تاریخ ${input.jalaliDate}`);
  }

  if (isNonEmptyString(input.validUntil)) lines.push(`اعتبار تا: ${input.validUntil}`);
  if (input.customerDetails) lines.push(...input.customerDetails);
  if (isNonEmptyString(input.identityNote)) lines.push(input.identityNote);

  if (isNonEmptyString(input.paymentTerms)) {
    lines.push(`شرایط پرداخت: ${input.paymentTerms}`);
  }

  if (isNonEmptyString(input.paymentDueDate)) {
    lines.push(`سررسید پرداخت: ${input.paymentDueDate}`);
  }

  if (isNonEmptyString(input.deliveryTerms)) {
    lines.push(`شرایط تحویل: ${input.deliveryTerms}`);
  }

  if (isNonEmptyString(input.visitorName)) {
    lines.push(`بازدیدکننده: ${input.visitorName}`);
  }

  if (isNonEmptyString(input.priceListName)) {
    lines.push(`فهرست قیمت: ${input.priceListName}`);
  }

  if (input.issuerLines) {
    lines.push(...input.issuerLines);
  }

  if (isNonEmptyString(input.documentNotes)) {
    lines.push(`یادداشت: ${input.documentNotes}`);
  }

  return lines;
};

const buildSubtotalRows = (
  subtotals: QuotationPdfSubtotals,
): { label: string; value: string }[] => {
  const rows: { label: string; value: string }[] = [];

  if (isNonEmptyString(subtotals.gross)) {
    rows.push({ label: 'جمع ناخالص', value: subtotals.gross });
  }

  if (isNonEmptyString(subtotals.lineDiscount)) {
    rows.push({ label: 'تخفیف ردیف‌ها', value: subtotals.lineDiscount });
  }

  if (isNonEmptyString(subtotals.documentDiscount)) {
    rows.push({ label: 'تخفیف کل', value: subtotals.documentDiscount });
  }

  if (
    !isNonEmptyString(subtotals.lineDiscount) &&
    !isNonEmptyString(subtotals.documentDiscount) &&
    isNonEmptyString(subtotals.discount)
  ) {
    rows.push({ label: 'تخفیف', value: subtotals.discount });
  }

  if (isNonEmptyString(subtotals.net)) {
    rows.push({ label: 'خالص', value: subtotals.net });
  }

  if (isNonEmptyString(subtotals.tax)) {
    rows.push({
      label: isNonEmptyString(subtotals.taxRatePercent)
        ? `مالیات (${subtotals.taxRatePercent}٪)`
        : 'مالیات',
      value: subtotals.tax,
    });
  }

  if (isNonEmptyString(subtotals.duty)) {
    rows.push({
      label: isNonEmptyString(subtotals.dutyRatePercent)
        ? `عوارض (${subtotals.dutyRatePercent}٪)`
        : 'عوارض',
      value: subtotals.duty,
    });
  }

  if (isNonEmptyString(subtotals.rounding)) {
    const roundingLabel = isNonEmptyString(subtotals.roundingStepLabel)
      ? `کسر بابت رُند (${subtotals.roundingStepLabel})`
      : 'کسر بابت رُند کردن';

    rows.push({ label: roundingLabel, value: subtotals.rounding });
  }

  return rows;
};

export const buildQuotationPdfDocument = (
  input: QuotationPdfInput,
  fontFamily = QUOTATION_PDF_FONT_FAMILY,
): ReactElement<DocumentProps> => {
  if (fontFamily === QUOTATION_PDF_FONT_FAMILY) registerQuotationPdfFont();

  const layout = resolveTableLayout(input.lines);
  const descriptionStyle = {
    ...styles.cellDescription,
    width: layout.descriptionWidth,
  };
  const narrowStyle = { ...styles.cellNarrow, width: layout.narrowWidth };
  const moneyStyle = { ...styles.cellMoney, width: layout.narrowWidth };

  const headerChildren: ReactElement[] = [
    tableCell(descriptionStyle, 'شرح کالا یا خدمت', 'hdr-desc'),
    tableCell(narrowStyle, 'مقدار / واحد', 'hdr-qty'),
    tableCell(moneyStyle, 'قیمت واحد', 'hdr-unit'),
  ];

  if (layout.showDiscount) {
    headerChildren.push(tableCell(moneyStyle, 'تخفیف', 'hdr-disc'));
  }

  if (layout.showTax) {
    // A line's tax cell is its tax AND duty (only the document carries the split), so
    // the column says so whenever the document has a duty component to speak of.
    const lineTaxLabel = isNonEmptyString(input.subtotals?.duty)
      ? 'مالیات و عوارض'
      : 'مالیات';

    headerChildren.push(tableCell(moneyStyle, lineTaxLabel, 'hdr-tax'));
  }

  if (layout.showLineTotal) {
    headerChildren.push(tableCell(moneyStyle, 'جمع ردیف', 'hdr-line-total'));
  }

  const lineRows = input.lines.map((line, index) => {
    const cells: ReactElement[] = [
      tableCell(descriptionStyle, line.description, `line-${index}-desc`),
      tableCell(narrowStyle, line.quantity, `line-${index}-qty`),
      tableCell(moneyStyle, line.unitPrice, `line-${index}-unit`),
    ];

    if (layout.showDiscount) {
      cells.push(
        tableCell(
          moneyStyle,
          isNonEmptyString(line.discount) ? line.discount : '—',
          `line-${index}-disc`,
        ),
      );
    }

    if (layout.showTax) {
      cells.push(
        tableCell(
          moneyStyle,
          isNonEmptyString(line.tax) ? line.tax : '—',
          `line-${index}-tax`,
        ),
      );
    }

    if (layout.showLineTotal) {
      cells.push(
        tableCell(
          moneyStyle,
          isNonEmptyString(line.lineTotal) ? line.lineTotal : '—',
          `line-${index}-total`,
        ),
      );
    }

    return createElement(
      View,
      { key: `line-row-${index}`, style: styles.tableRow },
      ...cells,
    );
  });

  const subtotalRows =
    input.subtotals === undefined
      ? []
      : buildSubtotalRows(input.subtotals).map((row, index) =>
          createElement(
            View,
            { key: `subtotal-${index}`, style: styles.subtotalRow },
            tableCell(
              { ...styles.totalLabel, width: layout.descriptionWidth },
              row.label,
            ),
            tableCell(
              { ...styles.totalValue, width: narrowStyle.width },
              row.value,
            ),
          ),
        );

  // pdf.js does not read our generation-time ZWNJ CMap; browser copy/paste can still drop U+200C.
  const footerNote = 'این پیش\u200cفاکتور سند مالی نیست';

  return createElement(
    Document,
    {
      title: input.title,
      author: 'Twenty',
      subject: input.quotationNumber,
      ...(input.documentTimestamp
        ? {
            creationDate: new Date(input.documentTimestamp),
            modificationDate: new Date(input.documentTimestamp),
          }
        : {}),
    },
    createElement(
      Page,
      { size: 'A4', style: { ...styles.page, fontFamily }, wrap: true },
      createElement(
        Text,
        { style: [styles.heading, RTL_TEXT_STYLE] },
        input.title,
      ),
      ...buildMetaLines(input).map((line, index) =>
        createElement(
          Text,
          { key: `meta-${index}`, style: [styles.meta, RTL_TEXT_STYLE] },
          line,
        ),
      ),
      createElement(View, { style: styles.tableHeader }, ...headerChildren),
      ...lineRows,
      ...subtotalRows,
      createElement(
        View,
        { style: styles.totalRow },
        tableCell(styles.totalLabel, 'جمع کل'),
        tableCell(styles.totalValue, input.total),
      ),
      createElement(Text, { style: styles.footer, fixed: true }, footerNote),
    ),
  ) as ReactElement<DocumentProps>;
};
