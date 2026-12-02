// Checks whether the widget route accepts an API-key actor, which is what makes a
// role matrix possible without creating users.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const config = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = config.remotes['dev-crm129'];
const baseUrl = String(remote.apiUrl).replace(/\/$/, '');

(async () => {
  const list = await fetch(`${baseUrl}/rest/quotation/actions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${remote.apiKey}`,
    },
    body: JSON.stringify({
      action: 'accounting-documents-list',
      personId: 'a05f0000-0000-4000-8000-000000000001',
      page: 1,
      pageSize: 8,
      sort: 'DATE_DESC',
    }),
  });
  console.log('LIST', list.status, (await list.text()).slice(0, 300));

  const authority = await fetch(`${baseUrl}/rest/quotation/actions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${remote.apiKey}`,
    },
    body: JSON.stringify({
      action: 'accounting-documents-authority',
      quotationId: '00000000-0000-4000-8000-000000000000',
    }),
  });
  console.log('AUTHORITY', authority.status, (await authority.text()).slice(0, 200));
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});
