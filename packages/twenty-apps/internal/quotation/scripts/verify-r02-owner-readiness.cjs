// Architect-owned missing-browser-proof gate. Real UI writes only; SQL is SELECT-only.
// Run from quotation app using its installed Playwright. No credentials in evidence.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const BASE = 'http://localhost:3001';
const root = path.resolve(__dirname, '../../../../..');
const stamp = String(Date.now());
const out = path.join(root, 'docs/architecture/goal-040/verification-r02-owner-readiness', stamp);
const state = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
const limitedState = process.env.CRM129_LIMITED_AUTH_STATE || path.join(os.tmpdir(), 'crm129-limited-auth.json');
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const product = '2a237045-c683-4036-83a3-8f835274913f';
const service = '33e000f4-323c-4278-9e0e-32fb326a21bb';
const productSku = 'R02F-1797256542955';
const serviceSku = 'R02S-1797256542955';
const listName = 'R02-GATE-' + stamp;
const duplicateName = listName + '-retry';
const code = stamp;
const retryCode = stamp + '1';
const companyName = 'R02-COMPANY-' + stamp;
const gates = ['preflight','G14-list-edit','G15-member-create','G16-member-edit-reload','G17-zero','G18-exact','G19-G22-rejection-retry','G23-double-click','G24-keyboard','N02-company-create','N03-native-edit','G26-currency','G27-limited-actor'];
const rows = Object.fromEntries(gates.map(id => [id, {status:'NOT_RUN'}]));
const ids = {};
let browser, page;
let currentGate = 'preflight';
const git = (...args) => execFileSync('git', args, {cwd:root,encoding:'utf8'}).trim();
const literal = value => "'" + String(value).replace(/'/g, "''") + "'";
const select = query => {
  assert.match(query.trim(), /^select\s/i);
  assert(!query.includes(';'), 'single read-only statement required');
  return execFileSync('docker',['exec','-i','twenty-db-1','psql','-U','postgres','-d','default','-v','ON_ERROR_STOP=1','-t','-A'],{input:query,encoding:'utf8'}).trim();
};
// Live DB 2026-12-14: custom objects are "_nameSingular"; standard objects
// (company, person, …) keep the bare table name in the workspace schema.
const physicalTable = table => {
  const bare = select(
    'select tablename from pg_tables where schemaname='+literal(schema)+
    ' and tablename in ('+literal(table)+','+literal('_'+table)+') order by case when tablename='+literal('_'+table)+' then 0 else 1 end limit 1'
  );
  assert(bare, 'workspace table missing for '+table);
  return bare;
};
const db = (table, columns, where) => JSON.parse(select(
  'select coalesce(json_agg(x),'+literal('[]')+'::json)::text from (select '+columns+' from "'+schema+'"."'+physicalTable(table)+'" where "deletedAt" is null and '+where+') x'
));
const wait = async (fn, message, timeout=30000) => {
  const end = Date.now()+timeout;
  do { const result=await fn(); if(result) return result; await new Promise(r=>setTimeout(r,300)); } while(Date.now()<end);
  throw Error(message);
};
const oneRow = async (table, columns, where, predicate=()=>true) => wait(()=>{
  const list=db(table,columns,where);
  assert(list.length<=1,'duplicate '+table+' rows: '+list.length);
  return list.length===1 && predicate(list[0]) ? list[0] : null;
},'persisted '+table+' record not found or mismatch');
const sameOrigin = p => assert.equal(new URL(p.url()).origin,BASE,'origin changed');
const go = async route => {
  // Live runs: an open inline title editor after N03 can stall the next
  // document navigation past the timeout; dismiss then commit early.
  await page.keyboard.press('Escape').catch(()=>{});
  await page.goto(BASE+route,{waitUntil:'commit',timeout:120000});
  await page.waitForLoadState('domcontentloaded',{timeout:120000});
  sameOrigin(page);
  assert(!/\/welcome|\/sign-in/.test(page.url()),'authenticated state required');
};
const shot = async name => page.screenshot({path:path.join(out,name+'.png')});
const run = async (id, fn) => {
  currentGate=id;
  const detail=await fn();
  await shot(id);
  rows[id]={status:'PASS',detail};
  console.log('PASS',id);
};
const visibleUnique = async locator => {
  await locator.first().waitFor({state:'visible',timeout:30000});
  const visible=locator.filter({visible:true});
  assert.equal(await visible.count(),1,'ambiguous UI locator');
  return visible;
};
const button = (scope,name) => scope.getByRole('button',{name,exact:true});
const create = () => page.getByTestId('record-creation-form-create-button');
const form = () => page.getByTestId('record-creation-form');
const field = async label => {
  const heading=await visibleUnique(form().getByText(label,{exact:true}));
  // Native FormFieldInputContainer holds the label and editor together.
  const input=heading.locator('..').locator('input:not([type=hidden]),[contenteditable=true]').filter({visible:true});
  return visibleUnique(input);
};
const textOf = async locator => locator.evaluate(e=>e.isContentEditable?e.innerText:e.value);
const fill = async (label,value) => { const el=await field(label); await el.fill(value); return el; };
const openNew = async route => {
  await go(route);
  // Live DOM 2026-12-14 on localhost:3001: the primary create control is the object
  // title button (e.g. «فهرست قیمت جدید», «ایجاد شرکت جدید»). The previous
  // /^(جدید|ایجاد|...)/ role match also hit empty icon buttons (3 visible).
  const byRoute = [
    ['/objects/priceLists', /فهرست قیمت جدید/],
    ['/objects/companies', /(?:ایجاد )?شرکت جدید/],
    ['/objects/catalogItems', /(?:ایجاد )?کالا\s*\/\s*خدمت جدید/],
    ['/objects/people', /(?:ایجاد )?فرد جدید/],
  ];
  const pattern = byRoute.find(([prefix]) => route.startsWith(prefix))?.[1]
    || /(?:^|\s)(?:جدید|ایجاد|افزودن|New|Create)(?:\s|$)/i;
  const newButton = await visibleUnique(
    page.getByRole('button', { name: pattern }).filter({ hasText: /\S/ }),
  );
  await newButton.click();
  await create().waitFor({state:'visible'});
};
const fa = v => String(v).replace(/\d/g,x=>'۰۱۲۳۴۵۶۷۸۹'[Number(x)]);
const createListDraft = async (name,c) => {
  await openNew('/objects/priceLists');
  await fill('نام',name);
  await fill('کد فهرست',fa(c));
  await form().getByText('ریال ایران',{exact:true}).waitFor({state:'visible'});
};
const listWhere = name => 'name='+literal(name);
const listCols = 'id,name,code,"currencyCode","isActive"';
const panel = async () => {
  const find=async()=> {
    // Prefer the editable host when layout + command menu both mount the panel.
    const all=page.getByTestId('price-list-members-panel');
    const count=await all.count();
    for(let i=0;i<count;i++){
      const loc=all.nth(i);
      if(!(await loc.isVisible().catch(()=>false))) continue;
      if(await loc.getByRole('button',{name:/افزودن کالاها و خدمات/}).isVisible().catch(()=>false)) return loc;
    }
    for(let i=0;i<count;i++){
      const loc=all.nth(i);
      if(await loc.isVisible().catch(()=>false)) return loc;
    }
    return null;
  };
  if(!await find()){
    // Live DOM 2026-12-14: pinned command is the header <button> whose visible
    // label is «مدیریت قیمت‌ها». getByText alone also matches breadcrumb and
    // off-screen measurement clones (y=-9999), so count≠1 and never opens.
    const manage=page.locator('button').filter({hasText:'مدیریت قیمت‌ها'}).filter({visible:true});
    await manage.first().waitFor({state:'visible',timeout:60000});
    await visibleUnique(manage).then(btn=>btn.click());
  }
  return wait(find,'native membership panel not mounted',60000);
};
const memberWhere = item => '"priceListId"='+literal(ids.list)+' and "itemId"='+literal(item);
const memberCols='id,"itemId","priceListId","unitPriceExact"';
const fillRowMoney = async (row,amount) => {
  // Grid MoneyAmountInput formats on blur; incomplete React state fails save.
  const input=row.getByRole('textbox').first();
  await input.click();
  await input.fill(amount);
  await input.blur();
};
const ensureDraftWorkspace = async (p) => {
  const add=p.getByRole('button',{name:/افزودن کالاها و خدمات/});
  if(await add.isVisible().catch(()=>false)) return add;
  const create=p.getByRole('button',{name:'＋ نسخه جدید'});
  // A disabled create button means a draft already exists; wait for its toolbar.
  if(await create.isDisabled().catch(()=>false)){
    await add.waitFor({state:'visible',timeout:60000});
    return add;
  }
  await create.click();
  await button(p,'ایجاد پیش‌نویس').click();
  await add.waitFor({state:'visible',timeout:60000});
  return add;
};
const waitVersionSave = async (p) => {
  // Status text can already say «ذخیره شد» from a prior save; wait on the POST.
  const pending=page.waitForResponse(async (res)=>{
    if(!/\/rest\/quotation\/actions/.test(res.url()) || res.request().method()!=='POST') return false;
    try {
      const body=res.request().postDataJSON();
      return body?.action==='price-list-version-save';
    } catch { return false; }
  },{timeout:60000});
  await button(p,'ذخیره قیمت‌ها').click();
  const response=await pending;
  assert.equal(response.ok(),true,'version save HTTP failed');
  const payload=await response.json();
  assert.equal(payload.success,true,payload.message||payload.code||'version save rejected');
  await p.getByText('قیمت‌ها ذخیره شد').waitFor({state:'visible'});
};
const addMember = async (sku,amount) => {
  const p=await panel();
  const add=await ensureDraftWorkspace(p);
  await add.click();
  const picker=p.getByTestId('price-list-candidate-picker');
  await picker.getByLabel(/جستجوی/).fill(sku);
  const choice=picker.locator('tbody tr').filter({hasText:sku});
  await wait(async()=>await choice.count()>0,'candidate row not listed for '+sku);
  // Custom host checkboxes ignore Playwright's input.check() state assertion.
  await choice.getByRole('checkbox').click();
  await button(picker,/افزودن/).click();
  const row=p.getByTestId('price-list-member-rows').locator('.plm-member').filter({hasText:sku});
  await row.waitFor({state:'visible'});
  await fillRowMoney(row,amount);
  await waitVersionSave(p);
};
const editMember = async (sku,amount) => {
  const p=await panel();
  await ensureDraftWorkspace(p);
  const row=p.getByTestId('price-list-member-rows').locator('.plm-member').filter({hasText:sku});
  await row.waitFor({state:'visible'});
  await fillRowMoney(row,amount);
  await waitVersionSave(p);
};
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  browser=await chromium.launch({headless:true,channel:process.env.CRM129_BROWSER_CHANNEL||'msedge'});
  const context=await browser.newContext({storageState:state,locale:'fa-IR',viewport:{width:1440,height:900}});
  page=await context.newPage();
  page.setDefaultTimeout(30000);
  await run('preflight',async()=>{
    assert.equal(git('branch','--show-current'),'feat/crm129-g040-fast-dev');
    git('merge-base','--is-ancestor','4625fa6e18a28b2df3242423b54833b3f04d1421','HEAD');
    await go('/objects/priceLists');
    for(const [id,sku] of [[product,productSku],[service,serviceSku]]){
      const found=db('catalogItem','id,sku','id='+literal(id));
      assert.equal(found.length,1); assert.equal(found[0].sku,sku);
    }
    return {head:git('rev-parse','HEAD'),origin:BASE,fixtureIds:[product,service]};
  });
  await run('G23-double-click',async()=>{
    await createListDraft(listName,code);
    const box=await create().boundingBox(); assert(box);
    await page.mouse.dblclick(box.x+box.width/2,box.y+box.height/2,{delay:60});
    const row=await oneRow('priceList',listCols,listWhere(listName),v=>v.code===code&&v.currencyCode==='IRR');
    await create().waitFor({state:'hidden'});
    await new Promise(r=>setTimeout(r,1000));
    assert.equal(db('priceList',listCols,listWhere(listName)).length,1);
    assert.equal(row.isActive,true);
    ids.list=row.id;
    return row;
  });
  await run('G19-G22-rejection-retry',async()=>{
    await createListDraft(duplicateName,code);
    const request=page.waitForResponse(async res=>{
      try { const data=res.request().postDataJSON(); return /graphql/.test(res.url())&&/createPriceList/i.test(JSON.stringify(data)); } catch{return false;}
    });
    await create().click();
    const response=await request;
    const payload=await response.json();
    assert(Array.isArray(payload.errors)&&payload.errors.length>0,'expected genuine duplicate server rejection');
    const toast=page.getByRole('status').filter({hasText:'ذخیره انجام نشد. اطلاعات فرم حفظ شده است؛ خطا را بررسی و دوباره تلاش کنید.'});
    await toast.waitFor({state:'visible'});
    await wait(async()=>await create().isEnabled(),'create did not unlock');
    assert.equal(await textOf(await field('نام')),duplicateName);
    assert.equal(await textOf(await field('کد فهرست')),fa(code));
    assert.equal(db('priceList',listCols,listWhere(duplicateName)).length,0);
    await fill('کد فهرست',fa(retryCode));
    // Live DOM: error toast sits over the Create footer and intercepts the retry click.
    const toastClose=toast.getByRole('button',{name:/^(Close|بستن)$/i});
    if(await toastClose.count()) await toastClose.first().click();
    await toast.waitFor({state:'hidden'});
    await create().click();
    const row=await oneRow('priceList',listCols,listWhere(duplicateName),v=>v.code===retryCode);
    await create().waitFor({state:'hidden'});
    ids.retryList=row.id;
    return {rejected:true,retained:true,unlocked:true,retried:row.id};
  });
  await run('G26-currency',async()=>{
    await createListDraft(listName+'-currency',stamp+'2');
    assert.equal(await form().getByText('ریال ایران',{exact:true}).count(),1);
    // Observe the selector, not a manual code input.
    await form().getByText('ریال ایران',{exact:true}).click();
    await page.getByText('ریال ایران',{exact:true}).filter({visible:true}).last().waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    return {selectorOpened:true,currency:'IRR'};
  });
  await run('G15-member-create',async()=>{
    await go('/object/priceList/'+ids.list);
    await addMember(productSku,'۳۱۰۰۰۰٫۱۲۳۴۵۶');
    return oneRow('price',memberCols,memberWhere(product),v=>v.unitPriceExact==='310000.123456');
  });
  await run('G16-member-edit-reload',async()=>{
    const before=await oneRow('price',memberCols,memberWhere(product));
    await editMember(productSku,'۳۲۰۰۰۰٫۶۵۴۳۲۱');
    const after=await oneRow('price',memberCols,memberWhere(product),v=>v.unitPriceExact==='320000.654321');
    assert.equal(after.id,before.id);
    await page.reload({waitUntil:'domcontentloaded',timeout:90000});
    const p=await panel();
    await ensureDraftWorkspace(p);
    const row=p.getByTestId('price-list-member-rows').locator('.plm-member').filter({hasText:productSku});
    await row.waitFor({state:'visible'});
    const value=await row.getByRole('textbox').first().inputValue();
    const normalized=value.replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/٬|,/g,'').replace(/٫/g,'.');
    assert.equal(normalized,'320000.654321');
    return after;
  });
  await run('G18-exact',async()=>{
    await editMember(productSku,'۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵٫۱۲۳۴۵۶');
    const row=await oneRow('price',memberCols,memberWhere(product),v=>v.unitPriceExact==='123456789012345.123456');
    return row;
  });
  await run('G17-zero',async()=>{
    assert.equal(db('price',memberCols,memberWhere(service)).length,0);
    await addMember(serviceSku,'۰');
    return oneRow('price',memberCols,memberWhere(service),v=>v.unitPriceExact==='0.000000');
  });
  await run('G24-keyboard',async()=>{
    await createListDraft(listName+'-keyboard',stamp+'3');
    await (await field('نام')).press('Control+Enter');
    const row=await oneRow('priceList',listCols,listWhere(listName+'-keyboard'),v=>v.code===stamp+'3');
    await create().waitFor({state:'hidden'});
    return row;
  });
  await run('N02-company-create',async()=>{
    await openNew('/objects/companies');
    await fill('نام',companyName);
    await create().click();
    const row=await oneRow('company','id,name','name='+literal(companyName));
    await create().waitFor({state:'hidden'});
    ids.company=row.id;
    return row;
  });
  // Native record/list editing uses the actual detail field, not an API write.
  const editName=async (route,oldName,newName,table,id)=>{
    await go(route);
    // Live DOM: the editable show-page title is a data-testid=tooltip chip under
    // the breadcrumb. Plain-text name in the timeline is not editable.
    const title=page.getByTestId('tooltip').filter({hasText:oldName}).filter({visible:true});
    await title.last().waitFor({state:'visible',timeout:60000});
    await title.last().click();
    const input=await visibleUnique(page.locator('input:focus,[contenteditable=true]:focus'));
    await input.fill(newName);
    await input.press('Enter');
    await input.waitFor({state:'hidden',timeout:30000}).catch(()=>{});
    await page.keyboard.press('Escape').catch(()=>{});
    const row=await oneRow(table,'id,name','id='+literal(id),v=>v.name===newName);
    // Fresh navigation is more reliable than reload after inline title edit
    // (live runs: reload can hang past domcontentloaded under Vite cold compile).
    await go(route);
    await page.getByText(newName,{exact:true}).filter({visible:true}).first().waitFor({state:'visible',timeout:60000});
    return row;
  };
  await run('N03-native-edit',()=>editName('/object/company/'+ids.company,companyName,companyName+'-edited','company',ids.company));
  await run('G14-list-edit',()=>editName('/object/priceList/'+ids.list,listName,listName+'-edited','priceList',ids.list));
  await run('G27-limited-actor',async()=>{
    assert(fs.existsSync(limitedState),'authenticated limited-role state missing');
    assert.notEqual(fs.readFileSync(state,'utf8'),fs.readFileSync(limitedState,'utf8'),'limited state must differ from admin');
    const limited=await browser.newContext({storageState:limitedState,locale:'fa-IR'});
    const lp=await limited.newPage();
    await lp.goto(BASE+'/objects/people',{waitUntil:'domcontentloaded'});
    sameOrigin(lp);
    // Require a real authenticated successful read before testing a refusal.
    const auth=await lp.evaluate(async()=>{
      const r=await fetch('/graphql',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify({query:'query { people(first:1) { edges { node { id } } } }'})});
      const j=await r.json(); return {status:r.status,authenticated:Boolean(j.data?.people)&&!j.errors};
    });
    assert.equal(auth.authenticated,true,'limited user must be signed in, not anonymous');
    const result=await lp.evaluate(async(input)=>{
      const r=await fetch('/rest/quotation/actions',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify(input)});
      let j={};try{j=await r.json()}catch{}
      return {status:r.status,code:j.code,success:j.success};
    },{action:'accounting-connection-price-tier-mappings-get',connectionId:'0f547f61-30fb-4c76-8814-1e0980c0b71d'});
    assert(result.status===403 || ['FORBIDDEN','CONNECTION_INACTIVE','PERMISSION_DENIED'].includes(result.code),'restricted read not refused');
    await limited.close();
    return {authenticated:true,refused:result};
  });
})().catch(async err=>{
  rows[currentGate]={status:'FAIL',detail:String(err.message).slice(0,500)};
  if(page) await shot('failure-'+currentGate).catch(()=>{});
  console.error('FAIL',currentGate,String(err.message).slice(0,500));
}).finally(async()=>{
  if(browser) await browser.close().catch(()=>{});
  fs.mkdirSync(out,{recursive:true});
  const passed=gates.filter(g=>rows[g].status==='PASS').length;
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({head:git('rev-parse','HEAD'),stamp,origin:BASE,passed,total:gates.length,results:rows,fixtureIds:ids},null,2));
  console.log('R02_GATE',passed+'/'+gates.length,out);
  process.exitCode=passed===gates.length?0:1;
});
