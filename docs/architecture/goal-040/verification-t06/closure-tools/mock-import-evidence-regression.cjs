const assert=require('node:assert/strict');
const {readMockItemRows,ownedLinkSelection,assertImportRace}=require('./mock-import-evidence.cjs');
async function main(){
 const fixture={id:'owned',sku:'123',unitRecordId:'unit',isActive:true,deletedAt:null};
 const row={code:'123',decision:'LINK_SUGGESTED',suggestedInternalItemId:'owned',suggestedUnitRecordId:'unit',existingLinkId:null,externalItemId:'remote',remoteVersion:'v7',priceMicros:'800000.000000'};
 const calls=[];
 const rows=await readMockItemRows({connectionId:'mock',action:async p=>{calls.push(p);return {success:true,page:{connectionId:'mock',rows:p.cursor?[row]:[],hasNextPage:!p.cursor,nextCursor:p.cursor?null:'next'}}}});
 assert.equal(calls.length,2);
 const args={rows,fixture,ownedItemIds:new Set(['owned']),applyPrices:true};
 const selected=ownedLinkSelection(args);
 assert.equal(selected.selection.expectedRemoteVersion,'v7');
 assert.throws(()=>ownedLinkSelection({...args,ownedItemIds:new Set()}));
 assert.throws(()=>ownedLinkSelection({...args,rows:[{...row,remoteVersion:null}]}));
 assert.throws(()=>ownedLinkSelection({...args,rows:[{...row,suggestedInternalItemId:'original'}]}));
 const after={item:{id:'owned',isActive:false},links:[{itemId:'owned',externalItemId:'remote',remoteVersion:'v7'}],prices:[{unitPriceExact:'800000.000000'}]};
 const race={importFirst:true,applyPrices:true,importResult:{success:true,outcome:{createdLinks:1,createdPrices:1}},nativeResult:{data:{updateCatalogItem:{id:'owned',isActive:false}}},after,expectedPrice:selected.expectedPrice,fixtureId:'owned',selection:selected.selection};
 assertImportRace(race);
 assert.throws(()=>assertImportRace({...race,importResult:{success:false}}));
 assertImportRace({...race,importFirst:false,importResult:{success:false},after:{...after,links:[],prices:[]}});
 assert.throws(()=>assertImportRace({...race,importFirst:false,importResult:{success:false}}));
 console.log('PASS mock preview parser, fixture ownership and strict outcome regression (isolated)');
}
main().catch(e=>{console.error(e);process.exitCode=1});
