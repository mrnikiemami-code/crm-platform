// Read-only audit. Run at repository root. JSON Lines never includes source text.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { tasks } = require('../docs/architecture/goal-040/brand-privacy/actions.json');

const known = new Map(tasks.map(row => [row.file, row]));
const readStdin = process.argv.includes('--stdin');
const files = (readStdin ? fs.readFileSync(0, 'utf8') :
  execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }))
  .split('\0').filter(Boolean);
const term = /twenty|twenity|توئنتی|توینتی|توینیتی|تونتی/i;
const endpoint = /(?:withtwenty|twenty(?:-[a-z0-9-]+)?|twentyhq|twentycrm|twenity)\.(?:com|dev|io|app|net|org|cloud|co|github\.io)\b|(?:github\.com|raw\.githubusercontent\.com)\/twentyhq\b|chatgpt\.com\/apps\/twenty\b/i;
const transport = /\b(?:fetch|sendBeacon|WebSocket|EventSource|XMLHttpRequest|axios|http[s]?\.request|createConnection|getHttpClient|openExternal|postMessage|importScripts)\s*[(.]|\b(?:src|href)\s*=\s*['"]https?:/i;
const totals = { files: 0, names: 0, bodies: 0, network: 0, transports: 0, binary: 0, errors: 0 };
const emit = row => console.log(JSON.stringify(row));
for (const raw of new Set(files)) {
  const file = raw.replace(/^\.\//, '');
  totals.files++;
  const named = term.test(file);
  if (named) totals.names++;
  const task = known.get(file);
  try {
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink()) {
      emit({ file, id: 'T01', reason: 'symlink-target-only', named, targetMatch: term.test(fs.readlinkSync(file)) });
      continue;
    }
    if (!stat.isFile()) throw new Error('non-file');
    const data = fs.readFileSync(file);
    const binary = data.includes(0);
    if (binary) totals.binary++;
    const locations = {};
    const lines = data.toString(binary ? 'latin1' : 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].replace(/\\u([0-9a-f]{4})|\\x([0-9a-f]{2})|%([0-9a-f]{2})/gi,
        (_, u, x, h) => String.fromCharCode(parseInt(u || x || h, 16))).replace(/\\\//g, '/');
      for (const [kind, re] of [['brand', term], ['destination', endpoint], ['transport', transport]]) {
        if (re.test(line)) (locations[kind] ??= []).push(i + 1);
      }
    }
    if (locations.brand) totals.bodies++;
    if (locations.destination) totals.network++;
    if (locations.transport) totals.transports++;
    const groups = new Set();
    if (task) groups.add(task.id);
    if (named) groups.add('T01');
    if (binary || /\.(svg|png|ico|webp|jpe?g|gif|avif)$/i.test(file)) groups.add('V01');
    if (locations.destination || locations.transport) groups.add('N01');
    if (locations.brand) {
      if (/LICENSE|NOTICE|COPYING|\/legal\//i.test(file)) groups.add('L01');
      else if (/\/locales\/|\.po$/.test(file)) groups.add('I01');
      else if (!task) {
        if (/\/(ai|mcp|ai-chat|ai-agent|ai-agent-execution|tool|agent-metadata|skill-metadata)\//.test(file)) groups.add('A01');
        else if (/email|invitation|verification/.test(file)) groups.add('E01');
        else if (/^packages\/twenty-(front|ui)\//.test(file)) groups.add('U01');
        else groups.add('T01');
      }
    }
    if (groups.size) emit({ file, groups: [...groups], named, binary, locations, change: task?.change });
  } catch {
    totals.errors++;
    emit({ file, id: 'G00', incomplete: true });
  }
}
emit({ totals });
if (!totals.files || totals.errors) process.exitCode = 2;
else if (totals.names || totals.bodies || totals.network || totals.transports || totals.binary) process.exitCode = 1;
