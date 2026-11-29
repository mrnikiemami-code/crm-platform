const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
console.log('VERIFICATION_COLUMNS');
console.log(sql(`select id || ' | ' || name || ' | verification=' || coalesce("verificationState",'-') || ' | health=' || coalesce("healthState",'-') || ' | adapterVer=' || coalesce("adapterVersion",'-') || ' | caps=' || left(coalesce(capabilities::text,'-'), 60) || ' | money=' || coalesce("moneyUnit",'-') || ' | approved=' || coalesce("transportApproved"::text,'-') from ${W}."_accountingConnection" where id in ('8343ab54-eb2a-4fe2-bef9-403691f1135b','6cf9875f-079e-45da-aa48-4f403661cb84','0f547f61-30fb-4c76-8814-1e0980c0b71d');`));
