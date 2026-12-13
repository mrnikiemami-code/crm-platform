// Isolated browser regression for the exact-label timeout. This is NOT live CRM UAT.
// Uses the same native markup contract as quotation-draft-form.tsx.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { openDraft } = require('./draft-ui.cjs');

async function main(){
  const browser=await chromium.launch({headless:true,channel:'msedge'});
  try {
    const page=await browser.newPage();
    const base='http://quotation.test';
    const id='00000000-0000-4000-8000-000000000001';
    await page.route(base+'/**',route=>route.fulfill({contentType:'text/html; charset=utf-8',
      body:`<!doctype html><meta charset="utf-8"><div class="qd-form">
        <label>نوع مشتری<select><option value="">انتخاب</option></select></label>
        <label>فهرست قیمت<select><option value="">قیمت پایه — بدون فهرست</option>
        <option value="wh">عمده فروشی</option></select><span role="status">گزینه‌های قیمت</span></label>
        <button>ذخیره تغییرات</button>
      </div>`}));
    const draft=await openDraft({page,base,quotationId:id});
    assert.equal(await draft.select.count(),1);
    assert.equal(await draft.select.inputValue(),'');
    await draft.select.selectOption('wh');
    assert.equal(await draft.select.inputValue(),'wh');
    console.log('PASS isolated locator regression (not live CRM)');
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
