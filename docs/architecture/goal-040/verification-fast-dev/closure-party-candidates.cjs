const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
console.log('COMPANIES_MATCHING_MOCK_NATIONAL_CODES');
console.log(sql(`select id || ' | ' || name || ' | ' || coalesce("nationalCode",'-') || ' | upd=' || "updatedAt" from ${W}."company" where "deletedAt" is null and "nationalCode" in ('10101010101','10201010202','10301010303','10701010707','10801010808','10901010909','11001011010','11301011313','11401011414','11501011515') order by "nationalCode";`));
console.log('PERSONS_MATCHING_MOCK_NATIONAL_CODES');
console.log(sql(`select id || ' | ' || "nameFirstName" || ' ' || coalesce("nameLastName",'') || ' | ' || coalesce("nationalCode",'-') || ' | upd=' || "updatedAt" from ${W}."person" where "deletedAt" is null and "nationalCode" in ('0012345678','0012345679','0011111111','0011111112') order by "nationalCode";`));
console.log('COMPANY_COUNT|PERSON_COUNT', sql(`select (select count(*) from ${W}."company" where "deletedAt" is null) || '|' || (select count(*) from ${W}."person" where "deletedAt" is null);`));
