import { AsyncLocalStorage } from 'node:async_hooks';
import { EmbeddedFont } from '@react-pdf/pdfkit';

import { embedWithStableSubset, type EmbeddedFontForStability } from 'src/modules/quotation/pdf/stable-pdf-font-subset.util';

const sealedRender = new AsyncLocalStorage<boolean>();
let installed = false;

// Match the same EmbeddedFont class already used by the Persian text-layer fix.
// Only sealed quotation rendering opts in; other PDFs are untouched.
export const renderWithStableFontSubsets = <T>(render: () => Promise<T>): Promise<T> => {
  if (!installed) {
    const prototype = EmbeddedFont.prototype as unknown as EmbeddedFontForStability;
    const original = prototype.embed;
    if (typeof original !== 'function') throw new Error('PDFKit embed method missing');
    prototype.embed = function () {
      return sealedRender.getStore() ? embedWithStableSubset(this, original) : original.call(this);
    };
    installed = true;
  }
  return sealedRender.run(true, render);
};
