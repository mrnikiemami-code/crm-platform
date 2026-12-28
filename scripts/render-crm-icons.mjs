import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const root = resolve(process.argv[2] || '.', 'packages/twenty-front/public');
const svg = readFileSync(resolve(root, 'crm.svg'), 'utf8');
const dir = resolve(root, 'images/icons');
const files = readdirSync(dir, { recursive: true })
  .filter((p) => p.endsWith('.png'))
  .sort();
assert.equal(files.length, 112);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const page = await browser.newPage();
  await page.route('**/*', (route) => route.abort());
  const sizes = new Map();
  for (const path of files) {
    const file = resolve(dir, path);
    const bytes = readFileSync(file);
    assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a');
    const w = bytes.readUInt32BE(16),
      h = bytes.readUInt32BE(20);
    assert.ok(w > 0 && h > 0 && w <= 4096 && h <= 4096);
    const size = Math.min(w, h);
    const side = path.includes('SplashScreen')
      ? Math.round(size / 3)
      : /Tile|Wide310|Square150/.test(path)
        ? Math.round(size * 0.7)
        : size;
    const key = [w, h, side].join('-');
    if (!sizes.has(key)) {
      const encoded = await page.evaluate(
        async ({ svg, w, h, side }) => {
          const img = new Image();
          img.src =
            'data:image/svg+xml,' +
            encodeURIComponent(
              svg.replace(
                '<svg ',
                '<svg width="' + side + '" height="' + side + '" ',
              ),
            );
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          canvas
            .getContext('2d')
            .drawImage(
              img,
              Math.floor((w - side) / 2),
              Math.floor((h - side) / 2),
              side,
              side,
            );
          return canvas.toDataURL().split(',')[1];
        },
        { svg, w, h, side },
      );
      sizes.set(key, Buffer.from(encoded, 'base64'));
    }
    if (process.argv.includes('--write')) writeFileSync(file, sizes.get(key));
    else
      assert.ok(
        bytes.equals(sizes.get(key)),
        path + ' differs from crm.svg raster',
      );
  }
  console.log(files.length, 'CRM icons,', sizes.size, 'distinct layouts');
} finally {
  await browser.close();
}
