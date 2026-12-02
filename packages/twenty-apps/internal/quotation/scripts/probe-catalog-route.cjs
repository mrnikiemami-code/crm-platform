// Prints the catalog search reply so a fixture lookup that finds nothing is
// diagnosed from the real payload.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const config = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = config.remotes['dev-crm129'];
const BASE = String(remote.apiUrl).replace(/\/$/, '');

(async () => {
  const response = await fetch(`${BASE}/s/quotation/search-catalog-items`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${remote.apiKey}`,
    },
    body: JSON.stringify({ search: '', pageSize: 20 }),
  });
  console.log(response.status, (await response.text()).slice(0, 900));
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});
