// Check the compiled files, not the image tag. Do not bootstrap the application.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const engine = resolve(__dirname, '../dist/engine');
const resolver = readFileSync(
  resolve(engine, 'core-modules/enterprise/enterprise.resolver.js'),
  'utf8',
);
assert.match(
  resolver,
  /\bUseGuards\s*\)?\s*\(\s*(?:[\w$]+\.)?CrmEnterpriseDistributionGuard\s*,?\s*\)/,
  'Compiled Enterprise resolver is missing its distribution guard',
);

const { CRM_ENTERPRISE_ENABLED } = require(
  resolve(engine, 'core-modules/twenty-config/constants/crm-enterprise-distribution.constant.js'),
);
const { CrmEnterpriseDistributionGuard } = require(
  resolve(engine, 'guards/crm-enterprise-distribution.guard.js'),
);
assert.equal(CRM_ENTERPRISE_ENABLED, false);
assert.equal(new CrmEnterpriseDistributionGuard().canActivate(), false);
console.log('PASS: compiled Enterprise guard present and disabled');
