const { execFileSync } = require('node:child_process');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', q], { encoding: 'utf8' }).trim();
const names = ['شرکت نمونهٔ آزمون', 'شرکت فناوری پارس', 'شرکت داده‌گستر', 'شرکت داده‌گستر (شعبه)', 'شرکت راه‌حل هوشمند', 'فروشگاه رایانه مرکزی', 'شرکت مهندسی آریا', 'مؤسسهٔ آموزشی دانش', 'شرکت بازرگانی نیک', 'شرکت حمل‌ونقل سریع', 'بیمارستان مهر'];
const list = names.map((name) => `'${name.replace(/'/g, "''")}'`).join(',');
console.log('COMPANIES_EXACT_NAME');
console.log(sql(`select id || ' | ' || name || ' | ' || coalesce("nationalCode",'-') || ' | upd=' || "updatedAt" from ${W}."company" where "deletedAt" is null and name in (${list}) order by name;`));
console.log('PERSONS_EXACT_NAME');
console.log(sql(`select id || ' | ' || "nameFirstName" || ' ' || coalesce("nameLastName",'') || ' | ' || coalesce("nationalCode",'-') || ' | upd=' || "updatedAt" from ${W}."person" where "deletedAt" is null and ("nameFirstName" in ('رضا','سارا','علی','مریم') ) order by "nationalCode" limit 10;`));
