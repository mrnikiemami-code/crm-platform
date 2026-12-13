// Evidence-only. Read the actual paged response contract; never invent remote
// versions, mutate original catalog rows or apply a selected row by position.
const assert = require('node:assert/strict');
async function readMockItemRows({action,connectionId,search='',refresh=false}){
  assert.ok(connectionId);
  const rows=[], cursors=new Set();
  let cursor=null;
  for(let pageNo=0;pageNo<50;pageNo++){
    const result=await action({action:'accounting-import-preview-items-page',connectionId,search,cursor,pageSize:20,refresh:pageNo===0&&refresh});
    assert.equal(result?.success,true,'Mock preview failed: '+(result?.code??'unknown'));
    const page=result.page;
    assert.ok(page&&Array.isArray(page.rows),'Missing page.rows');
    assert.equal(page.connectionId,connectionId);
    rows.push(...page.rows);
    if(!page.hasNextPage)return rows;
    assert.ok(typeof page.nextCursor==='string'&&page.nextCursor&&!cursors.has(page.nextCursor),'Invalid/repeated cursor');
    cursor=page.nextCursor;cursors.add(cursor);
  }
  throw Error('Mock preview exceeded the bounded page budget');
}
function ownedLinkSelection({rows,fixture,ownedItemIds,applyPrices}){
  assert.ok(fixture&&ownedItemIds.has(fixture.id),'Never import against an original item');
  assert.ok(fixture.sku&&fixture.unitRecordId&&fixture.isActive===true&&!fixture.deletedAt);
  const matches=rows.filter(r=>r.code===fixture.sku);
  assert.equal(matches.length,1,'Remote code must be unique');
  const row=matches[0];
  assert.equal(row.decision,'LINK_SUGGESTED');
  assert.equal(row.suggestedInternalItemId,fixture.id);
  assert.equal(row.suggestedUnitRecordId,fixture.unitRecordId);
  assert.equal(row.existingLinkId,null);
  assert.ok(typeof row.externalItemId==='string'&&row.externalItemId);
  assert.ok(typeof row.remoteVersion==='string'&&row.remoteVersion);
  if(applyPrices)assert.ok(typeof row.priceMicros==='string'&&/^[0-9]+[.][0-9]{6}$/.test(row.priceMicros),'Priced case requires exact remote price');
  return {selection:{externalItemId:row.externalItemId,expectedRemoteVersion:row.remoteVersion,internalItemId:fixture.id,unitRecordId:fixture.unitRecordId},expectedPrice:applyPrices?row.priceMicros:null};
}
function assertImportRace({importFirst,applyPrices,importResult,nativeResult,after,expectedPrice,fixtureId,selection}){
  assert.equal(nativeResult?.data?.updateCatalogItem?.id,fixtureId);
  assert.equal(nativeResult.data.updateCatalogItem.isActive,false);
  assert.equal(after.item.id,fixtureId);
  assert.equal(after.item.isActive,false);
  if(importFirst){
    assert.equal(importResult?.success,true);
    assert.equal(importResult.outcome?.createdLinks,1);
    assert.equal(importResult.outcome?.createdPrices,applyPrices?1:0);
    assert.equal(after.links.length,1);
    assert.equal(after.links[0].itemId,fixtureId);
    assert.equal(after.links[0].externalItemId,selection.externalItemId);
    assert.equal(after.links[0].remoteVersion,selection.expectedRemoteVersion);
    assert.equal(after.prices.length,applyPrices?1:0);
    if(applyPrices)assert.equal(after.prices[0].unitPriceExact,expectedPrice);
  }else{
    assert.equal(importResult?.success,false);
    // A false result is not sufficient: no partial link or price can remain.
    assert.equal(after.links.length,0);
    assert.equal(after.prices.length,0);
  }
}
module.exports={readMockItemRows,ownedLinkSelection,assertImportRace};
