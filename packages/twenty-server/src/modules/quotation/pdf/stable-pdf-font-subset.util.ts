// PDFKit's EmbeddedFont.embed() generates a random six-letter subset prefix.
// Its document-local F<n> identifier is stable and unique, so encode it as
// six uppercase letters. Rewrite only the three structured font dictionaries
// before serialization, not PDF bytes/streams, and never alter Math.random.
export type FontReference = {
  data: Record<string, unknown>;
  end: (...args: unknown[]) => unknown;
};
export type EmbeddedFontForStability = {
  id: string;
  font: { postscriptName: string };
  document: { ref: (data?: Record<string, unknown>) => FontReference };
  dictionary: FontReference;
  embed: () => unknown;
};

export const stableSubsetTag = (id: string): string => {
  const match = /^F([1-9][0-9]*)$/.exec(id);
  let ordinal = match ? Number(match[1]) : NaN;
  if (!Number.isSafeInteger(ordinal) || ordinal >= 26 ** 6) {
    throw new Error('Unexpected PDFKit font identifier');
  }
  let tag = '';
  for (let i = 0; i < 6; i++) {
    tag = String.fromCharCode(65 + ordinal % 26) + tag;
    ordinal = Math.floor(ordinal / 26);
  }
  return tag;
};

const restore = (target: object, key: string, descriptor: PropertyDescriptor | undefined): void => {
  if (descriptor) Object.defineProperty(target, key, descriptor);
  else Reflect.deleteProperty(target, key);
};

export const embedWithStableSubset = (font: EmbeddedFontForStability, original: () => unknown): unknown => {
  const { document, dictionary } = font;
  const postscript = font.font.postscriptName;
  if (!postscript || !dictionary || typeof document.ref !== 'function' || typeof dictionary.end !== 'function') {
    throw new Error('Unexpected PDFKit embedded font contract');
  }
  const name = stableSubsetTag(font.id) + '+' + postscript;
  const originalRef = document.ref;
  const originalEnd = dictionary.end;
  const refDescriptor = Object.getOwnPropertyDescriptor(document, 'ref');
  const endDescriptor = Object.getOwnPropertyDescriptor(dictionary, 'end');
  let rewritten = 0;
  const rewrite = (data: Record<string, unknown> | undefined) => {
    if (!data) return;
    for (const key of ['FontName', 'BaseFont']) {
      const old = data[key];
      if (typeof old === 'string' && /^[A-Z]{6}[+]/.test(old) && old.slice(7) === postscript) {
        data[key] = name;
        rewritten++;
      }
    }
  };
  // EmbeddedFont.embed is synchronous. Both objects belong exclusively to the
  // current document; do not intercept another render or global RNG.
  try {
    document.ref = function (data) {
      rewrite(data);
      return originalRef.call(this, data);
    };
    dictionary.end = function (...args) {
      rewrite(this.data);
      return originalEnd.apply(this, args);
    };
    const result = original.call(font);
    if (rewritten !== 3) throw new Error('PDFKit subset dictionary contract changed');
    return result;
  } finally {
    restore(document, 'ref', refDescriptor);
    restore(dictionary, 'end', endDescriptor);
  }
};
