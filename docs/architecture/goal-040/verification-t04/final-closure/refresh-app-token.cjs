const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const configPath = path.join(os.homedir(), '.twenty', 'config.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const remote = config.remotes['dev-crm129'];

(async () => {
  const response = await fetch(`${remote.apiUrl.replace(/\/$/, '')}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'refresh_token',
      refresh_token: remote.appRefreshToken,
      client_id: remote.appRegistrationClientId,
    }),
  });
  const text = await response.text();
  console.log('refreshStatus', response.status, text.slice(0, 400));
  if (!response.ok) process.exit(1);
  const data = JSON.parse(text);
  remote.appAccessToken = data.access_token;
  if (data.refresh_token) remote.appRefreshToken = data.refresh_token;
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  const payload = JSON.parse(
    Buffer.from(data.access_token.split('.')[1], 'base64url').toString(),
  );
  console.log('newExp', payload.exp, 'type', payload.type);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
