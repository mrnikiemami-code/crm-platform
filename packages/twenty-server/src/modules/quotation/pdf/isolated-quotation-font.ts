import { Font } from '@react-pdf/renderer';
import { randomUUID } from 'node:crypto';

import { applyPersianPdfTextLayerFixes } from 'src/modules/quotation/pdf/fontkit-zwnj-preservation';
import { resolvePersianFont } from 'src/modules/quotation/pdf/persian-font';

// Fontkit 2.0.4 caches Glyph.codePoints by glyph ID on a loaded font object.
// @react-pdf/font 4.0.2 caches that object on FontSource for the process lifetime.
// A previous document can therefore influence this document's ToUnicode map.
// Give each render its own FontSource, with the exact same embedded font bytes.
// The registry family is internal to layout; PDFKit names the actual embedded
// font by its PostScript name and document-local identifier, not this alias.
// No global reset/clear, no Math.random override, no modification of PDF bytes.
export const withIsolatedQuotationFont = async <T>(
  render: (family: string) => Promise<T>,
): Promise<T> => {
  applyPersianPdfTextLayerFixes();
  const font = resolvePersianFont();
  const family = 'QuotationPersianRender-' + randomUUID();
  const registry = Font.getRegisteredFonts();
  if (Object.prototype.hasOwnProperty.call(registry, family)) {
    throw new Error('Unexpected quotation font family collision');
  }

  try {
    Font.register({
      family,
      fonts: [{ src: 'data:font/ttf;base64,' + font.bytes.toString('base64') }],
    });
    return await render(family);
  } finally {
    // getRegisteredFonts() in pinned @react-pdf/font returns the live registry.
    // Remove only our own completed render; concurrent families are untouched.
    delete registry[family];
  }
};
