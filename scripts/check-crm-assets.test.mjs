// Run with Node 24: node --test scripts/check-crm-assets.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const script = fileURLToPath(new URL('./check-crm-assets.mjs', import.meta.url));
const front = 'packages/twenty-front';
const ui = 'packages/twenty-ui/src';
const windowsIcon = 'images/icons/windows11/tile-0.png';
const androidIcon = 'images/icons/android/launcher-192.png';

// Real, deterministic RGB PNGs: changing the color never changes dimensions.
function png(width, height, color = 0) {
  const chunk = (type, data) => {
    const typeAndData = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(typeAndData));
    return Buffer.concat([length, typeAndData, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const pixels = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    pixels.fill(color, y * (width * 3 + 1) + 1, (y + 1) * (width * 3 + 1));
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'crm-assets-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const publicRoot = join(root, front, 'public');
  const dist = join(root, 'build');
  const write = (path, contents) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  };
  const source = (path, contents) => write(join(root, path), contents);
  const icon = (path, size = 1, color = 0) =>
    write(join(publicRoot, path), png(size, size, color));
  const iosIcon = 'images/icons/ios/180.png';
  const largeIcon = 'images/icons/android/launcher-512.png';

  icon(androidIcon, 192);
  icon(largeIcon, 512);
  icon(iosIcon, 180);
  for (let i = 0; i < 4; i++) icon('images/icons/android/extra-' + i + '.png');
  for (let i = 0; i < 25; i++) icon('images/icons/ios/extra-' + i + '.png');
  for (let i = 0; i < 80; i++) icon('images/icons/windows11/tile-' + i + '.png');

  const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
  write(join(publicRoot, 'crm.svg'), svg);
  write(join(publicRoot, 'manifest.json'), JSON.stringify({
    icons: [
      { src: '/' + androidIcon + '?v=crm1', sizes: '192x192' },
      { src: '/' + largeIcon + '?v=crm1', sizes: '512x512' },
      { src: '/crm.svg', sizes: 'any' },
    ],
  }));
  source(front + '/index.html',
    '<link rel="apple-touch-icon" href="/' + iosIcon + '?v=crm1">');
  source(front + '/src/modules/ui/field/input/components/RatingInput.tsx',
    'IconCrmStarFilled');
  source(front + '/src/modules/applications/components/AppConnectionHeader.tsx',
    '/crm.svg');
  let exports = '';
  for (const suffix of ['', 'Filled']) {
    const name = 'IconCrmStar' + suffix;
    const asset = 'icons/crm-star' + (suffix ? '-filled' : '') + '.svg';
    exports += "export { " + name + " } from './components/" + name + "';\n";
    source(ui + '/icon/components/' + name + '.tsx', '@assets/' + asset + '?react');
    source(ui + '/assets/' + asset, svg);
  }
  source(ui + '/icon/index.ts', exports);
  const covers = ['light', 'dark'].map(
    (theme) => 'settings/mcp-and-apis/assets/mcp-cover-' + theme + '.png',
  );
  for (const cover of covers) source(front + '/src/modules/' + cover, png(1, 1));
  source(front + '/src/pages/settings/api-webhooks/SettingsApiWebhooks.tsx',
    covers.join('\n'));
  mkdirSync(join(root, 'packages/twenty-server/src'), { recursive: true });
  mkdirSync(join(root, 'packages/twenty-shared/src'), { recursive: true });
  cpSync(publicRoot, dist, { recursive: true });
  cpSync(join(root, front, 'index.html'), join(dist, 'index.html'));

  const run = (withDist = true) => {
    const result = spawnSync(
      process.execPath,
      [script, ...(withDist ? [dist] : [])],
      { cwd: root, encoding: 'utf8' },
    );
    assert.ifError(result.error);
    return result;
  };
  return { publicRoot, dist, run };
}

function rejects(result, reason) {
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, reason);
}

test('valid source and all 112 matching public images pass', (t) => {
  const { run } = fixture(t);
  for (const withDist of [false, true]) {
    const result = run(withDist);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /problems: 0/);
  }
});

test('different pixels in a same-size manifest icon fail', (t) => {
  const { dist, run } = fixture(t);
  writeFileSync(join(dist, androidIcon), png(192, 192, 200));
  rejects(run(), /Built install icon differs from source:.*launcher-192\.png/);
});

test('different pixels in a neutral, unreferenced tile fail', (t) => {
  const { dist, run } = fixture(t);
  writeFileSync(join(dist, windowsIcon), png(1, 1, 200));
  rejects(run(), /Built install icon differs from source:.*tile-0\.png/);
});

test('missing built tiles are rejected', (t) => {
  const { dist, run } = fixture(t);
  rmSync(join(dist, windowsIcon));
  rejects(run(), /Missing built install icon:.*tile-0\.png/);
});

test('leftover untracked tiles in the build are rejected', (t) => {
  const { dist, run } = fixture(t);
  writeFileSync(join(dist, 'images/icons/windows11/stale.png'), png(1, 1));
  rejects(run(), /Unexpected built install icon:.*stale\.png/);
});

test('incomplete source inventory is rejected even without a build', (t) => {
  const { publicRoot, run } = fixture(t);
  rmSync(join(publicRoot, windowsIcon));
  rejects(run(false), /Unexpected source install icon count for windows11: 79/);
});
