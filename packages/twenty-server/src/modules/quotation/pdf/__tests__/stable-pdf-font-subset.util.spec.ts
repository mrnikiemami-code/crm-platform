import { embedWithStableSubset, stableSubsetTag, type EmbeddedFontForStability, type FontReference } from 'src/modules/quotation/pdf/stable-pdf-font-subset.util';

const fixture = (prefix: string) => {
  const output: Record<string, unknown>[] = [];
  const ref = (data: Record<string, unknown> = {}): FontReference => ({ data, end() { output.push({ ...this.data }); } });
  const document = { ref };
  const dictionary = ref();
  const originalEnd = dictionary.end;
  const embed = function (this: EmbeddedFontForStability) {
    this.document.ref({ Type: 'FontDescriptor', FontName: prefix + '+Vazirmatn' }).end();
    this.document.ref({ Type: 'Font', BaseFont: prefix + '+Vazirmatn' }).end();
    this.dictionary.data = { Type: 'Font', BaseFont: prefix + '+Vazirmatn', Other: 'unchanged' };
    this.dictionary.end();
  };
  const font = { id: 'F1', font: { postscriptName: 'Vazirmatn' }, document, dictionary, embed };
  return { font, output, ref, originalEnd };
};

describe('sealed PDF subset dictionary stability', () => {
  it('uses unique six-letter tags for document-local font ids', () => {
    expect(stableSubsetTag('F1')).toMatch(/^[A-Z]{6}$/);
    expect(stableSubsetTag('F1')).not.toBe(stableSubsetTag('F2'));
    expect(() => stableSubsetTag('bad')).toThrow();
  });
  it('rewrites the three font names before serialization and restores instance methods', () => {
    const a = fixture('ABCDEF');
    const b = fixture('ZYXWVU');
    embedWithStableSubset(a.font, a.font.embed);
    embedWithStableSubset(b.font, b.font.embed);
    expect(a.output).toEqual(b.output);
    expect(a.output).toEqual([
      { Type: 'FontDescriptor', FontName: 'AAAAAB+Vazirmatn' },
      { Type: 'Font', BaseFont: 'AAAAAB+Vazirmatn' },
      { Type: 'Font', BaseFont: 'AAAAAB+Vazirmatn', Other: 'unchanged' },
    ]);
    expect(a.font.document.ref).toBe(a.ref);
    expect(a.font.dictionary.end).toBe(a.originalEnd);
  });
  it('fails closed and restores instance methods if the upstream contract changes', () => {
    const a = fixture('ABCDEF');
    expect(() => embedWithStableSubset(a.font, () => undefined)).toThrow(/contract changed/);
    expect(a.font.document.ref).toBe(a.ref);
    expect(a.font.dictionary.end).toBe(a.originalEnd);
  });
});
