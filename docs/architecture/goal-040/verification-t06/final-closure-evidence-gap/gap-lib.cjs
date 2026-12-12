// Evidence-only helpers for T06 gap closure. Not product source.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const WORKSPACE_ID = 'afc7afb6-94ef-4142-872b-52a81b3e91dd';
const UNIT_ID = 'bc3ed603-47f8-4765-aeeb-b71619a29ee1';
const TAX_POLICY = 'IR_VAT_9';
const PERSON_ID = '2da25004-f99c-4202-a6c3-6d94c170bebb';
const UNCODED_LIST_ID = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const APPLICATION_ID = '50a8667b-39cc-4e1c-ae3b-dab5ec41d117';
const PRODUCT_TIP = '3301754de010653dcb46ce10085ff4e1f2437c06';
const EXPECTED_IMAGE = 'twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c';
const EXPECTED_PICKER =
  '6c8f8f3ef11578dc5422131e49dbbd173323c4c39123f67bc8429db394c102b1';
const EXPECTED_MAIN =
  '0f39976dfb7fa1136dc12c77666ed669a389cbb590e5dac98ce094f427733d77';
const EXPECTED_POLICY =
  '3afcad735d684adf556d4039fde514831fcff9b4c0c6135c819a8a4fb09351c6';
const CURRENCY_LOCK_KEY = `quotation-currency-catalog:${WORKSPACE_ID}`;

const runSql = (sql) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
    { input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  ).trim();

const softDelete = (table, ids) => {
  const unique = [...new Set((ids || []).filter(Boolean))];
  if (!unique.length) return { requested: 0, remaining: '0' };
  const list = unique.map((id) => `'${id}'`).join(',');
  runSql(`update "${SCHEMA}"."${table}" set "deletedAt"=now() where id in (${list}) and "deletedAt" is null;`);
  return {
    requested: unique.length,
    remaining: runSql(
      `select count(*) from "${SCHEMA}"."${table}" where id in (${list}) and "deletedAt" is null;`,
    ),
  };
};

const applyBasisPoints = (base, basisPoints) => {
  const numerator = base * BigInt(basisPoints);
  const negative = numerator < 0n;
  const absolute = negative ? -numerator : numerator;
  const quotient = absolute / 10000n;
  const remainder = absolute % 10000n;
  const rounded = remainder * 2n >= 10000n ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
};

const toExact = (micros) => {
  const neg = micros < 0n;
  const abs = neg ? -micros : micros;
  return `${neg ? '-' : ''}${abs / 1000000n}.${(abs % 1000000n).toString().padStart(6, '0')}`;
};

const moneyLine = (opts) => {
  const {
    name,
    kind = 'PRODUCT',
    itemId,
    unitPriceExact,
    quantityExact = '1.000000',
    priceSourceKind,
    selectedPriceListId = null,
    selectedPriceId = null,
    selectedPriceValidFrom = null,
    discountKind = 'NONE',
    discountInputExact = '0.000000',
    discountExact = '0.000000',
    documentDiscountExact = '0.000000',
    taxRateBasisPoints = '600',
    dutyRateBasisPoints = '300',
  } = opts;
  const qty = BigInt(quantityExact.replace('.', ''));
  const price = BigInt(unitPriceExact.replace('.', ''));
  const grossMicros = (qty * price) / 1000000n;
  const disc = BigInt(discountExact.replace('.', ''));
  const docDisc = BigInt(documentDiscountExact.replace('.', ''));
  const netMicros = grossMicros - disc - docDisc;
  const taxOnly = applyBasisPoints(netMicros, taxRateBasisPoints);
  const duty = applyBasisPoints(netMicros, dutyRateBasisPoints);
  const taxMicros = taxOnly + duty;
  return {
    name,
    kind,
    description: null,
    unit: 'عدد',
    unitRecordId: UNIT_ID,
    quantityExact,
    unitPriceExact,
    grossExact: toExact(grossMicros),
    discountExact,
    discountKind,
    discountInputExact,
    documentDiscountExact,
    taxExact: toExact(taxMicros),
    totalExact: toExact(netMicros + taxMicros),
    itemId,
    sortOrder: 0,
    taxPolicy: TAX_POLICY,
    taxRateBasisPoints,
    dutyRateBasisPoints,
    currencyCode: 'IRR',
    priceSourceKind,
    selectedPriceListId,
    selectedPriceId,
    selectedPriceValidFrom,
  };
};

const headerFromLines = (name, lines, extras = {}) => {
  const sum = (key) => lines.reduce((acc, line) => acc + BigInt(line[key].replace('.', '')), 0n);
  const gross = sum('grossExact');
  const lineDisc = sum('discountExact');
  const docDisc = sum('documentDiscountExact');
  const taxCombined = sum('taxExact');
  const dutyCombined = lines.reduce((acc, line) => {
    const lineNet =
      BigInt(line.grossExact.replace('.', '')) -
      BigInt(line.discountExact.replace('.', '')) -
      BigInt(line.documentDiscountExact.replace('.', ''));
    return acc + applyBasisPoints(lineNet, line.dutyRateBasisPoints || '300');
  }, 0n);
  const net = gross - lineDisc - docDisc;
  const preRound = net + taxCombined;
  const payable = preRound >= 0n ? (preRound / 1000000n) * 1000000n : preRound;
  const rounding = payable - preRound;
  const stamp = extras.stamp || 'T06G';
  return {
    name,
    customerType: 'PERSON',
    personId: PERSON_ID,
    companyId: null,
    currencyCode: 'IRR',
    taxPolicy: TAX_POLICY,
    taxRateBasisPoints: lines[0]?.taxRateBasisPoints || '600',
    dutyRateBasisPoints: lines[0]?.dutyRateBasisPoints || '300',
    paymentTerms: null,
    documentDiscountKind: extras.documentDiscountKind || 'NONE',
    documentDiscountInputExact: extras.documentDiscountInputExact || '0.000000',
    grossExact: toExact(gross),
    lineDiscountExact: toExact(lineDisc),
    documentDiscountExact: toExact(docDisc),
    netExact: toExact(net),
    taxExact: toExact(taxCombined),
    dutyExact: toExact(dutyCombined),
    roundingExact: toExact(rounding),
    totalExact: toExact(payable),
    roundingStepRials: '1',
    preRoundTotalExact: toExact(preRound),
    roundingRuleCode: 'STEP_1',
    roundingRuleName: 'ریال صحیح',
    issuerLegalName: `${stamp}-ISSUER`,
    issuerNationalId: '11111111111',
    issuerEconomicCode: '111111111111',
    issuerAddress: 'T06 gap synthetic',
    issuerPhone: '02100000000',
    selectedPriceListId: extras.selectedPriceListId ?? null,
    selectedPriceListName: extras.selectedPriceListName ?? null,
    ...extras.headerPatch,
  };
};

const errorText = (json) => (json?.errors || []).map((e) => e.message || '').join(' | ');

const mintAppToken = async (apiBase, apiKey) => {
  const response = await fetch(`${apiBase}/metadata`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      query: `mutation($applicationId:UUID!){ generateApplicationToken(applicationId:$applicationId){ applicationAccessToken{token} } }`,
      variables: { applicationId: APPLICATION_ID },
    }),
  });
  const json = await response.json();
  const token = json?.data?.generateApplicationToken?.applicationAccessToken?.token;
  if (!token) throw new Error('mint app token failed');
  return token;
};

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

const writeJson = (filePath, value) => {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + '\n');
};

module.exports = {
  SCHEMA,
  WORKSPACE_ID,
  UNIT_ID,
  TAX_POLICY,
  PERSON_ID,
  UNCODED_LIST_ID,
  APPLICATION_ID,
  PRODUCT_TIP,
  EXPECTED_IMAGE,
  EXPECTED_PICKER,
  EXPECTED_MAIN,
  EXPECTED_POLICY,
  CURRENCY_LOCK_KEY,
  runSql,
  softDelete,
  moneyLine,
  headerFromLines,
  errorText,
  mintAppToken,
  sha256,
  writeJson,
  toExact,
  fs,
  os,
  path,
  execFileSync,
  spawnSync,
};
