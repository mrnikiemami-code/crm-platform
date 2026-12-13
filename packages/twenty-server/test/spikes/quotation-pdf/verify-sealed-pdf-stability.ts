import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { Font } from '@react-pdf/renderer';

import { renderQuotationPdf } from 'src/modules/quotation/pdf/render-quotation-pdf';
import { type QuotationPdfInput } from 'src/modules/quotation/pdf/quotation-pdf-document';

// Real production renderer, not the spike renderer or a mocked Jest call.
// Run with tsx and the twenty-server tsconfig (ESM renderer is not Jest CJS).
const input: QuotationPdfInput = {
  title: 'پیش‌فاکتور آزمایشی',
  documentTimestamp: '2026-12-06T00:00:00.000Z',
  quotationNumber: 'QT-1405-000001',
  customerName: 'مشتری آزمایشی',
  currencyLabel: 'ریال',
  lines: [{ description: 'کالا SKU-01', quantity: '۱ عدد',
    unitPrice: '۸۱۰٬۰۰۰ ریال', lineTotal: '۸۱۰٬۰۰۰ ریال' }],
  total: '۸۱۰٬۰۰۰ ریال',
};
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

async function main() {
  const registryBefore = Font.getRegisteredFontFamilies().sort();
  const variants: QuotationPdfInput[] = [
    input,
    { ...input, quotationNumber: 'QT-1405-000003', customerName: 'علي كاظمي', lines: [{ ...input.lines[0], description: 'كالا و خدمات — ي، ك، لا، ﻻ' }] },
    { ...input, quotationNumber: 'QT-1405-000004', customerName: 'علی کاظمی', lines: [{ ...input.lines[0], description: 'کالا و پیش‌فاکتور — ی، ک، لا، ﻻ' }] },
    { ...input, quotationNumber: 'QT-1405-000005', documentNotes: '۱۰۰٪؛ 100%، A/B، \u200c\u200d', lines: Array.from({ length: 45 }, (_, i) => ({ ...input.lines[0], description: 'ردیف ' + i + ' کالا و خدمت' })) },
  ];
  const reference = new Map<string, string>();
  for (const item of variants) reference.set(item.quotationNumber, sha(await renderQuotationPdf(item)));
  for (const item of [...variants].reverse()) assert.equal(sha(await renderQuotationPdf(item)), reference.get(item.quotationNumber), 'Render history must not alter bytes');
  const parallel = await Promise.all(variants.map(item => renderQuotationPdf(item)));
  parallel.forEach((bytes, i) => assert.equal(sha(bytes), reference.get(variants[i].quotationNumber), 'Concurrent render must not alter bytes'));
  assert.deepEqual(Font.getRegisteredFontFamilies().sort(), registryBefore, 'Per-render font registry leaked');
  const first = await renderQuotationPdf(input);
  // Interleave a different document, so global renderer/font state is exercised.
  const other = await renderQuotationPdf({ ...input, quotationNumber: 'QT-1405-000002',
    total: '۷۰۰٬۰۰۰ ریال' });
  await setTimeout(1200);
  const second = await renderQuotationPdf(input);
  for (const bytes of [first, other, second]) {
    assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-');
  }
  assert.notEqual(sha(first), sha(other), 'Distinct documents must not share bytes');
  if (!first.equals(second)) {
    const offsets: number[] = [];
    for (let i = 0; i < Math.min(first.length, second.length) && offsets.length < 32; i++) {
      if (first[i] !== second[i]) offsets.push(i);
    }
    // Synthetic input only: font names, not customer data or full PDF bytes.
    const fontNames = (b: Buffer) => [...b.toString('latin1').matchAll(/\/(?:BaseFont|FontName) \/([A-Z]{6}\+[^\s<>]+)/g)].map(m => m[1]);
    console.error(JSON.stringify({ first: sha(first), second: sha(second), firstLength: first.length,
      secondLength: second.length, offsets, firstFonts: fontNames(first), secondFonts: fontNames(second) }));
  }
  assert.equal(sha(first), sha(second), 'Same sealed input must render identical bytes');
  assert.ok(first.equals(second));
  console.log(JSON.stringify({ first: sha(first), second: sha(second),
    other: sha(other), bytes: first.length, status: 'PASS' }));
}
main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
