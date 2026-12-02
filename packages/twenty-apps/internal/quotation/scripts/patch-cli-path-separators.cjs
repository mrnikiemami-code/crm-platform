// The published CLI writes manifest paths with the build host's separator, so a
// Windows build sends backslashes the server's traversal guard rejects. Our own
// twenty-sdk source normalises these (toPackagePath); the published 2.42.0 bundle
// predates that. Patch the installed copy only — the server guard stays intact.
const fs = require('node:fs');
const path = require('node:path');

const distDir = path.join(__dirname, '..', 'node_modules', 'twenty-sdk', 'dist');
const POSIX = '.split("\\\\").join("/")';

// Anchors are the manifest-building call sites only; the same helper also feeds
// checksum lookups and uploads, which already expect a package path.
const ANCHORS = [
  // logic function source path
  ['d=(0,t.relative)(n,a);o.push(...Y(i,d));', `d=(0,t.relative)(n,a)${POSIX};o.push(...Y(i,d));`],
  // front component source path
  [
    'c=(0,t.relative)(n,a),l={...i,componentName:r.name,sourceComponentPath:c,',
    `c=(0,t.relative)(n,a)${POSIX},l={...i,componentName:r.name,sourceComponentPath:c,`,
  ],
  // public asset path
  [
    'let r=(0,t.relative)(n,e);x.push({filePath:r,',
    `let r=(0,t.relative)(n,e)${POSIX};x.push({filePath:r,`,
  ],
  // upload + checksum paths: the server receives these as resource paths too
  ['(0,t.relative)(e.o,n)', `(0,t.relative)(e.o,n)${POSIX}`],
];

const candidates = fs
  .readdirSync(distDir)
  .filter((file) => file.startsWith('login-') && /\.(mjs|cjs|js)$/.test(file));

let patchedFiles = 0;
for (const file of candidates) {
  const filePath = path.join(distDir, file);
  const original = fs.readFileSync(filePath, 'utf8');
  let source = original;
  const hits = [];

  for (const [from, to] of ANCHORS) {
    if (source.includes(from)) {
      source = source.split(from).join(to);
      hits.push(from.slice(0, 26));
    }
  }

  if (source !== original) {
    fs.writeFileSync(filePath, source);
    patchedFiles += 1;
    console.log(`patched ${file}: ${hits.length} site(s)`);
  }
}

console.log(`done: ${patchedFiles} bundle(s)`);
