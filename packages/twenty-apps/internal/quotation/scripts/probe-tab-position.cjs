const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { mint } = require('./crm129-mint-user-token.cjs');

(async () => {
  const token = await mint('pilot.a@local.test', 'PilotPass123!');
  const response = await fetch('http://localhost:3002/metadata', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      query: `{ getPageLayoutTabs { id title position } }`,
    }),
  });
  const answer = await response.json();
  const tabs = answer.data?.pageLayoutTabs ?? [];
  console.log('ERRORS', JSON.stringify(answer.errors ?? []).slice(0, 200));
  console.log('TOTAL', tabs.length);
  console.log(JSON.stringify(tabs.filter((tab) => /اسناد|حسابداری/.test(tab.title)), null, 1));
})().catch((error) => {
  console.error('FAIL', String(error).slice(0, 200));
  process.exit(1);
});
