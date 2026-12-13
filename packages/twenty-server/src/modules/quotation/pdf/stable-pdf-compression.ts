import { AsyncLocalStorage } from 'node:async_hooks';
import PDFDocument from '@react-pdf/pdfkit';
import { installSynchronousReferenceCompression, type PdfReference } from 'src/modules/quotation/pdf/stable-pdf-compression.util';
type PdfDocumentWithRef = { ref: (...args: unknown[]) => PdfReference };

const scope = new AsyncLocalStorage<boolean>();
let installed = false;
export const renderWithStableCompression = <T>(render: () => Promise<T>): Promise<T> => {
  if (!installed) {
    const prototype = PDFDocument.prototype as unknown as PdfDocumentWithRef;
    const original = prototype.ref;
    if (typeof original !== 'function') throw new Error('PDFKit ref method missing');
    prototype.ref = function (...args) {
      const reference = original.apply(this, args);
      if (scope.getStore()) installSynchronousReferenceCompression(reference);
      return reference;
    };
    installed = true;
  }
  return scope.run(true, render);
};
