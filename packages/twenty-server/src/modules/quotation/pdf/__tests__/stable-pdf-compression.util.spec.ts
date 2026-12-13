import { inflateSync } from 'node:zlib';
import { installSynchronousReferenceCompression } from 'src/modules/quotation/pdf/stable-pdf-compression.util';

describe('PDFKit synchronous reference compression', () => {
  it('serializes each completed stream synchronously, with exact decoded bytes', () => {
    const finalized: number[] = [];
    const make = (id: number) => {
      const ref = {
        data: { Length: 0 }, chunks: [] as Uint8Array[],
        deflate: null as null | { write: (b: Uint8Array) => unknown; end: () => unknown },
        initDeflate: (): unknown => { throw new Error('async path used'); },
        finalize: () => { finalized.push(id); },
      };
      installSynchronousReferenceCompression(ref);
      ref.initDeflate();
      return ref;
    };
    const a = make(20), b = make(23);
    a.deflate!.write(Buffer.from('font stream'));
    b.deflate!.write(Buffer.from('unicode'));
    a.deflate!.write(Buffer.from(' bytes'));
    a.deflate!.end();
    expect(finalized).toEqual([20]);
    b.deflate!.end();
    expect(finalized).toEqual([20, 23]);
    expect(inflateSync(Buffer.concat(a.chunks)).toString()).toBe('font stream bytes');
    expect(inflateSync(Buffer.concat(b.chunks)).toString()).toBe('unicode');
    expect(a.data.Length).toBe(a.chunks[0].length);
    expect(b.data.Length).toBe(b.chunks[0].length);
  });
});
