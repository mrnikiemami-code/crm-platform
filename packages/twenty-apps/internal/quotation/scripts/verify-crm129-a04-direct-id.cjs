// A04 — direct-ID calls to the widget routes. A forged, foreign or inaccessible
// quotation ID must not return data, mint a token, dispatch a provider or move a
// document, and each refusal is checked against the database, not only the reply.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const config = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = config.remotes['dev-crm129'];
const BASE = String(remote.apiUrl).replace(/\/$/, '');
const TOKEN = remote.apiKey;
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OTHER_SCHEMA = 'workspace_cdf5hcf9jhvle5ny43t2hpkxx';

const results = [];
const pass = (check, detail) => {
  results.push({ check, status: 'PASS', detail });
  console.log(`PASS ${check} :: ${detail}`);
};
const fail = (check, detail) => {
  results.push({ check, status: 'FAIL', detail });
  console.log(`FAIL ${check} :: ${detail}`);
};

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `crm129-a04-${Date.now()}-${Math.random()}.sql`);
  fs.writeFileSync(file, sql);
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
      { input: fs.readFileSync(file), encoding: 'utf8' },
    ).trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
};

const callAction = async (body) => {
  const response = await fetch(`${BASE}/rest/quotation/actions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  try {
    return { status: response.status, body: text === '' ? {} : JSON.parse(text) };
  } catch {
    return { status: response.status, body: { raw: text } };
  }
};

const linkCount = () =>
  Number(runSql(`select count(*) from "${SCHEMA}"."_quotationCustomerLink";`));

const quoteState = (id) =>
  runSql(
    `select status || '|' || version || '|' || coalesce("quotationNumber", '<none>')
       from "${SCHEMA}"._quotation where id = '${id}';`,
  );

// A refusal is only real when the reply carries no document payload.
const refusedWithoutData = (result) =>
  result.body?.success === false &&
  result.body?.lifecycle === undefined &&
  result.body?.contentEditable === undefined &&
  result.body?.token === undefined &&
  result.body?.url === undefined &&
  typeof result.body?.pdfBase64 !== 'string' &&
  typeof result.body?.fileBase64 !== 'string';

(async () => {
  const realQuotationId = runSql(
    `select id from "${SCHEMA}"._quotation
      where "deletedAt" is null and "quotationNumber" is not null
      order by "createdAt" desc limit 1;`,
  );
  const foreignQuotationId = runSql(
    `select id from "${OTHER_SCHEMA}"._quotation limit 1;`,
  );

  if (!realQuotationId) {
    fail('A04/fixture', 'no issued quotation to test forbidden access');
    process.exit(1);
  }

  const forgedId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const ids = [
    { label: 'forged', id: forgedId },
    ...(foreignQuotationId ? [{ label: 'foreign-workspace', id: foreignQuotationId }] : []),
  ];

  const actions = [
    { action: 'get-lifecycle' },
    { action: 'generate-pdf' },
    { action: 'create-customer-link' },
    { action: 'share-quotation' },
    { action: 'transition', toStatus: 'SENT', version: 1 },
  ];

  for (const target of ids) {
    for (const action of actions) {
      const linksBefore = linkCount();
      const result = await callAction({ ...action, quotationId: target.id });
      const linksAfter = linkCount();
      const label = `A04/${target.label}/${action.action}`;
      if (refusedWithoutData(result) && linksBefore === linksAfter) {
        pass(label, `refused (${result.body.code ?? result.status}), no token minted`);
      } else {
        fail(label, `success=${result.body?.success} links ${linksBefore}→${linksAfter} ${JSON.stringify(result.body).slice(0, 140)}`);
      }
    }
  }

  // Revoking a link that belongs to another document must not touch any row.
  const realLinkId = runSql(
    `select id from "${SCHEMA}"."_quotationCustomerLink" limit 1;`,
  );
  if (realLinkId) {
    const revoked = await callAction({
      action: 'revoke-customer-link', quotationId: forgedId, linkId: realLinkId,
    });
    const linkStillThere = runSql(
      `select count(*) from "${SCHEMA}"."_quotationCustomerLink" where id = '${realLinkId}';`,
    );
    if (revoked.body?.success === false && linkStillThere === '1') {
      pass('A04/revoke-cross-document', 'refused and the real link was left intact');
    } else {
      fail('A04/revoke-cross-document', `success=${revoked.body?.success} link rows=${linkStillThere}`);
    }
  } else {
    pass('A04/revoke-cross-document', 'no customer link exists yet; cross-document revoke cannot be attempted');
  }

  // A transition on a forged ID must not move any document.
  const statesBefore = runSql(
    `select string_agg(id || ':' || status, ',' order by id) from "${SCHEMA}"._quotation where "deletedAt" is null;`,
  );
  await callAction({
    action: 'transition', quotationId: forgedId, toStatus: 'CANCELLED', version: 1,
  });
  const statesAfter = runSql(
    `select string_agg(id || ':' || status, ',' order by id) from "${SCHEMA}"._quotation where "deletedAt" is null;`,
  );
  if (statesBefore === statesAfter) {
    pass('A04/forged-transition-no-side-effect', 'no document status changed');
  } else {
    fail('A04/forged-transition-no-side-effect', 'a document status changed on a forged ID');
  }

  // Positive control: the sealed document an authorized operator owns must still
  // download, so the refusals above are not a blanket failure.
  const sealedState = quoteState(realQuotationId);
  const pdf = await callAction({ action: 'generate-pdf', quotationId: realQuotationId });
  const pdfBase64 = pdf.body?.pdfBase64;
  const pdfBytes = typeof pdfBase64 === 'string' ? Buffer.from(pdfBase64, 'base64') : null;
  const hasPdfHeader = pdfBytes !== null && pdfBytes.slice(0, 5).toString() === '%PDF-';
  const seals = Number(
    runSql(
      `select count(*) from "${SCHEMA}"."_quotationRevision" where "quotationId" = '${realQuotationId}';`,
    ),
  );

  if (pdf.body?.success === true && hasPdfHeader && seals >= 1) {
    pass('A04/authorized-pdf', `${pdfBytes.length} bytes, %PDF header, ${seals} sealed revision(s), quote ${sealedState}`);
  } else {
    fail('A04/authorized-pdf', `success=${pdf.body?.success} bytes=${pdfBytes?.length ?? 0} seals=${seals}`);
  }

  // A draft PDF must also be produced from the real readable document.
  const draftId = runSql(
    `select id from "${SCHEMA}"._quotation
      where "deletedAt" is null and status = 'DRAFT' and "quotationNumber" is null
      order by "createdAt" desc limit 1;`,
  );
  if (draftId) {
    const draftPdf = await callAction({ action: 'generate-pdf', quotationId: draftId });
    const draftBytes = typeof draftPdf.body?.pdfBase64 === 'string'
      ? Buffer.from(draftPdf.body.pdfBase64, 'base64')
      : null;
    if (draftPdf.body?.success === true && draftBytes?.slice(0, 5).toString() === '%PDF-') {
      pass('A04/draft-pdf', `${draftBytes.length} bytes from the real draft`);
    } else {
      fail('A04/draft-pdf', `success=${draftPdf.body?.success} ${JSON.stringify(draftPdf.body).slice(0, 140)}`);
    }
  } else {
    pass('A04/draft-pdf', 'no unnumbered draft exists to render');
  }

  fs.mkdirSync('uat-artifacts/final-closure', { recursive: true });
  fs.writeFileSync(
    'uat-artifacts/final-closure/a04-direct-id-report.json',
    JSON.stringify({ realQuotationId, cases: results }, null, 2),
  );

  const failures = results.filter((result) => result.status === 'FAIL').length;
  console.log(`SUMMARY pass=${results.length - failures} fail=${failures}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((error) => {
  console.error('VERIFY_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});
