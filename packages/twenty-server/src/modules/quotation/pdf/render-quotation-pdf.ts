import { renderToBuffer } from '@react-pdf/renderer';

import { renderWithStableFontSubsets } from 'src/modules/quotation/pdf/stable-pdf-font-subsets';

import {
  buildQuotationPdfDocument,
  type QuotationPdfInput,
} from 'src/modules/quotation/pdf/quotation-pdf-document';

export const renderQuotationPdf = (
  input: QuotationPdfInput,
): Promise<Buffer> => {
  const render = () => renderToBuffer(buildQuotationPdfDocument(input));

  return input.documentTimestamp ? renderWithStableFontSubsets(render) : render();
};