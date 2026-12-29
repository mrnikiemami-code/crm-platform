// Run from the repository root. JSONL contains locations and counts only.
// Default: tracked working files. --stdin: NUL-delimited file names (also for dist).
// --strict: fail on any name or body hit. --network: fail on domain indicators.
// Exit 2 means incomplete coverage. No file contents, credentials or URLs are logged.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const options = new Set(process.argv.slice(2));
const inventory = options.has('--stdin')
  ? fs.readFileSync(0, 'utf8')
  : execFileSync('git', ['ls-files', '-z'], {
      encoding: 'utf8', maxBuffer: 128 * 1024 * 1024,
    });

const namePattern = /twenty|twenity|توئنتی|توئِنتی|توینتی|توینیتی/gi;
const domainPattern = /(?:withtwenty|twenty(?:-[a-z0-9-]+)?|twentyhq|twentycrm|twenity)\.(?:com|dev|io|app|net|org|cloud|co|github\.io)\b|(?:github\.com|raw\.githubusercontent\.com)\/twentyhq\b/gi;
const summary = { files: 0, paths: 0, basenames: 0, bodies: 0, domains: 0, binary: 0, skipped: 0 };
const emit = (entry) => console.log(JSON.stringify(entry));

for (const file of new Set(inventory.split('\0').filter(Boolean))) {
  summary.files++;
  const named = Boolean(file.match(namePattern));
  const basename = Boolean(path.basename(file).match(namePattern));
  if (named) summary.paths++;
  if (basename) summary.basenames++;
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile()) throw new Error('non-regular file');
    const data = fs.readFileSync(file);
    const binary = data.includes(0);
    if (binary) summary.binary++;
    const source = binary ? data.toString('latin1') : data.toString('utf8');
    const hits = source.match(namePattern)?.length ?? 0;
    const lines = [];
    const normalized = source.replace(/\\u002e|%2e/gi, '.')
      .replace(/\\\/|%2f/gi, '/').replace(/\\u003a|%3a/gi, ':');
    let previous = 0;
    let line = 1;
    for (const match of normalized.matchAll(domainPattern)) {
      line += normalized.slice(previous, match.index).split('\n').length - 1;
      if (lines.at(-1) !== line) lines.push(line);
      previous = match.index;
    }
    if (hits) summary.bodies++;
    if (lines.length) summary.domains++;
    if (!options.has('--summary') && (named || hits || lines.length)) {
      emit({ file, named, basename, hits, binary, domainLines: lines });
    }
  } catch {
    summary.skipped++;
    emit({ file, incomplete: true });
  }
}
emit({ summary });
if (summary.skipped) process.exitCode = 2;
else if ((options.has('--strict') && (summary.paths || summary.bodies || summary.domains))
  || (options.has('--network') && summary.domains)) process.exitCode = 1;
