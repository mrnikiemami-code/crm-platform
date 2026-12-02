// The server refuses resource paths containing backslashes as a traversal guard.
// A Windows build writes them that way into the generated output, so normalise the
// generated artifact instead of weakening the guard on the server.
const fs = require('node:fs');
const path = require('node:path');

const manifestPath = path.join(__dirname, '..', '.twenty', 'output', 'manifest.json');
const raw = fs.readFileSync(manifestPath, 'utf8');

let replaced = 0;
const normalised = raw.replace(/("(?:built|source)(?:Handler|Component|FrontComponent|LogicFunction)?Path"\s*:\s*")([^"]*)(")/g,
  (match, prefix, value, suffix) => {
    if (!value.includes('\\')) return match;
    replaced += 1;
    return `${prefix}${value.split('\\').join('/')}${suffix}`;
  });

fs.writeFileSync(manifestPath, normalised);
console.log(`normalised ${replaced} resource path(s)`);
