import { deflateSync } from 'node:zlib';

export type PdfReference = {
  data: { Filter?: string; Length?: number };
  chunks: Uint8Array[];
  deflate: { write: (chunk: Uint8Array) => unknown; end: () => unknown } | null;
  initDeflate: () => unknown;
  finalize: () => unknown;
};

// Pinned PDFKit 4.0.3 starts an async zlib stream for each compressed object.
// Object finalization races change physical object order and xref offsets even
// when every object has identical bytes. Use the same zlib default compression
// synchronously per reference BEFORE serialization. Never rewrite the final PDF.
export const installSynchronousReferenceCompression = (reference: PdfReference): void => {
  if (typeof reference.initDeflate !== 'function' || typeof reference.finalize !== 'function' ||
      !Array.isArray(reference.chunks) || reference.deflate !== null) {
    throw new Error('Unexpected PDFKit reference compression contract');
  }
  reference.initDeflate = function () {
    const target = this;
    const pending: Buffer[] = [];
    target.data.Filter = 'FlateDecode';
    target.deflate = {
      write(chunk: Uint8Array) {
        pending.push(Buffer.from(chunk));
      },
      end() {
        const compressed = deflateSync(Buffer.concat(pending));
        target.chunks.push(compressed);
        target.data.Length = (target.data.Length ?? 0) + compressed.length;
        pending.length = 0;
        return target.finalize();
      },
    };
  };
};

