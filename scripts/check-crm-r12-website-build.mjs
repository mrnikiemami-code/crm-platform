import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WEBSITE_LOCALE_LIST } from '../packages/twenty-website/src/platform/i18n/website-locale-list.ts';

const build = new URL('../packages/twenty-website/.next/', import.meta.url);
const readManifest = (name) => JSON.parse(readFileSync(new URL(name, build), 'utf8'));
const { redirects } = readManifest('routes-manifest.json');
const { routes } = readManifest('prerender-manifest.json');

// Verify the actual route rules compiled by Next, without loading Jest or
// making requests to a real deployment.
for (const [source, destination] of [
  ['/enterprise/activate', '/organization/activate'],
  ['/fr/enterprise/activate', '/fr/organization/activate'],
  ['/ja/enterprise/activate', '/ja/organization/activate'],
]) {
  const rule = redirects.find((candidate) =>
    !candidate.internal && !candidate.has?.length &&
    new RegExp(candidate.regex).test(source)
  );
  assert.ok(rule, 'Missing redirect for ' + source);
  assert.equal(rule.statusCode, 308, source + ' should be permanent');
  const actual = rule.destination.replace(':locale', source.split('/')[1]);
  assert.equal(actual, destination, source + ' redirect target');
  console.log('PASS generated redirect: ' + source + ' -> ' + actual);
}
for (const locale of WEBSITE_LOCALE_LIST) {
  assert.ok(Object.hasOwn(routes, '/' + locale), 'Missing prerendered home: ' + locale);
}
assert.equal(WEBSITE_LOCALE_LIST.length, 14);
console.log('PASS prerendered homes: ' + WEBSITE_LOCALE_LIST.length + ' locales');
