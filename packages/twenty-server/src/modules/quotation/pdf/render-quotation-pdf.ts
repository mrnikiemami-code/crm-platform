import { renderToBuffer } from '@react-pdf/renderer';
import { withIsolatedQuotationFont } from 'src/modules/quotation/pdf/isolated-quotation-font';

import { renderWithStableCompression } from 'src/modules/quotation/pdf/stable-pdf-compression';
import { renderWithStableFontSubsets } from 'src/modules/quotation/pdf/stable-pdf-font-subsets';

import {
  buildQuotationPdfDocument,
  type QuotationPdfInput,
} from 'src/modules/quotation/pdf/quotation-pdf-document';

export const renderQuotationPdf = (
  input: QuotationPdfInput,
): Promise<Buffer> => {
  const render = () => withIsolatedQuotationFont((family) =>
    renderToBuffer(buildQuotationPdfDocument(input, family)),
  );

  return input.documentTimestamp
    ? renderWithStableCompression(() => renderWithStableFontSubsets(render))
    : render();
};