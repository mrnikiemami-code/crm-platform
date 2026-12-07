const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const configPath = path.join(os.homedir(), '.twenty', 'config.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const remote = config.remotes['dev-crm129'];
const apiBase = remote.apiUrl.replace(/\/$/, '');

// Application id from prior APPLICATION_ACCESS JWT subject/applicationId.
const APPLICATION_ID = '50a8667b-39cc-4e1c-ae3b-dab5ec41d117';

(async () => {
  const response = await fetch(`${apiBase}/metadata`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${remote.apiKey}`,
    },
    body: JSON.stringify({
      query: `mutation($applicationId:UUID!){
        generateApplicationToken(applicationId:$applicationId){
          applicationAccessToken{token}
          applicationRefreshToken{token}
        }
      }`,
      variables: { applicationId: APPLICATION_ID },
    }),
  });
  const text = await response.text();
  console.log('mintStatus', response.status, text.slice(0, 500));
  const json = JSON.parse(text);
  const pair = json?.data?.generateApplicationToken;
  if (!pair?.applicationAccessToken?.token) {
    console.error('mint failed');
    process.exit(1);
  }
  remote.appAccessToken = pair.applicationAccessToken.token;
  if (pair.applicationRefreshToken?.token) {
    remote.appRefreshToken = pair.applicationRefreshToken.token;
  }
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  const payload = JSON.parse(
    Buffer.from(remote.appAccessToken.split('.')[1], 'base64url').toString(),
  );
  console.log('minted', { type: payload.type, exp: payload.exp, applicationId: payload.applicationId || payload.sub });
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
