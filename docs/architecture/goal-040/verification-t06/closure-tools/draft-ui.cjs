// Evidence-only Playwright helpers. Actual route and locators verified against source.
// No navigation to plural record URL; no arbitrary sleep, mocked host, or direct DOM clicks.
const assert = require('node:assert/strict');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function openDraft({page,base,quotationId,timeout=30000,record=()=>{}}){
  assert.match(quotationId,uuid);
  const route='/object/quotation/'+quotationId;
  const response=await page.goto(base.replace(/\/$/,'')+route,{waitUntil:'domcontentloaded',timeout});
  assert.ok(response&&response.ok(),'Record navigation failed');
  await page.waitForURL(u=>u.pathname===route,{timeout});
  // First record layout tab renders the draft form directly.
  // If tab preference opens Actions, select the actual quotation tab first.
  const form=page.locator('.qd-form').filter({visible:true});
  const tab=page.getByRole('tab',{name:'پیش‌فاکتور',exact:true});
  if(await tab.isVisible())await tab.click();
  await form.waitFor({state:'visible',timeout});
  // The implicit wrapping label also contains option and conditional error text.
  // Identify the actual native control by its unique BASE option contract instead
  // of requiring an exact accessible name that may include descendant text.
  const baseOption=page.locator('option[value=""]').filter({hasText:'قیمت پایه — بدون فهرست'});
  const select=form.locator('select').filter({has:baseOption,visible:true});
  await select.waitFor({state:'visible',timeout});
  assert.equal(await select.locator('option[value=""]').count(),1);
  const controlState=async()=>({tag:await select.evaluate(e=>e.tagName),options:await select.locator('option').evaluateAll(es=>es.map(e=>({value:e.value,text:e.textContent}))),enabled:await select.isEnabled(),dom:await select.evaluate(e=>({nativeDisabled:e.disabled,cssDisabled:e.matches(':disabled'),disabledAncestor:e.closest('[aria-disabled="true"]')?.outerHTML.split('>')[0]??null,inertAncestor:!!e.closest('[inert]')}))});
  await record('price-list-control',await controlState());
  const readyStart=Date.now();
  while(!await select.isEnabled()){
    if(Date.now()-readyStart>timeout){const state=await controlState();await record('price-list-control-final',state);throw new Error('Price-list control found but disabled: '+JSON.stringify(state.dom));}
    await page.waitForTimeout(100);
  }
  const save=form.getByRole('button',{name:'ذخیره تغییرات',exact:true});
  await save.waitFor({state:'visible',timeout});
  assert.equal(await form.count(),1);
  assert.equal(await select.count(),1);
  await record('draft-open',{url:page.url(),quotationId,formCount:await form.count(),listId:await select.inputValue(),saveVisible:await save.isVisible()});
  return {form,select,save};
}
async function wheelNextPage({page,form,search,timeout=30000,record=()=>{}}){
  const combo=form.getByRole('combobox').filter({hasText:/جست‌وجو و انتخاب از کاتالوگ/});
  // Caller must add a blank line if none exists, using real UI.
  assert.equal(await combo.count(),1,'Need exactly one unselected catalog row');
  await combo.click();
  const input=form.getByPlaceholder('نام، کد کالا یا خدمت…',{exact:true});
  await input.fill(search);
  const list=form.getByRole('listbox');
  const options=list.getByRole('option');
  const waitCount=async n=>{
    const start=Date.now();
    while(await options.count()!==n){
      if(Date.now()-start>timeout)throw new Error('Expected '+n+' catalog options; got '+await options.count());
      await page.waitForTimeout(100);
    }
  };
  await waitCount(100);
  const first=await options.allTextContents();
  const geometry=await list.evaluate(e=>({top:e.scrollTop,height:e.scrollHeight,client:e.clientHeight}));
  assert.ok(geometry.height>geometry.client,'List is not scrollable');
  await list.hover();
  await page.mouse.wheel(0,geometry.height+100);
  await waitCount(200);
  const second=await options.allTextContents();
  assert.deepEqual(second.slice(0,100),first,'First page changed after append');
  await record('wheel-100-200',{firstCount:first.length,secondCount:second.length,geometry,first,second});
  return {first,second};
}
async function previewTransition({form,select,targetId,decision,timeout=30000,record=()=>{}}){
  assert.ok(decision==='cancel'||decision==='confirm');
  const before=await select.inputValue();
  const value=targetId??'';
  assert.notEqual(before,value);
  await select.selectOption({value});
  const preview=form.locator('section[aria-label="پیش‌نمایش تغییر فهرست قیمت"]');
  await preview.waitFor({state:'visible',timeout});
  const text=await preview.innerText();
  const confirm=preview.getByRole('button',{name:'تأیید تغییر قیمت‌ها',exact:true});
  const cancel=preview.getByRole('button',{name:'لغو',exact:true});
  await record('transition-preview',{before,targetId,text,confirmEnabled:await confirm.isEnabled()});
  if(decision==='confirm'){
    assert.ok(await confirm.isEnabled(),'Transition confirmation disabled');
    await confirm.click();
  }else await cancel.click();
  await preview.waitFor({state:'hidden',timeout});
  const expected=decision==='confirm'?value:before;
  const started=Date.now();
  while(await select.inputValue()!==expected){
    if(Date.now()-started>=timeout)throw Error('Remote select did not restore committed value after '+decision+': '+JSON.stringify({expected,actual:await select.inputValue()}));
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.equal(await select.inputValue(),expected);
  // Confirmation changes local form only. Caller must explicitly click save,
  // observe save-draft response, and independently read DB before claiming persisted.
  return {before,after:await select.inputValue(),text,decision};
}
module.exports={openDraft,wheelNextPage,previewTransition};
