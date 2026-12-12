// Evidence-only targeted T06-10 verifier. No product changes.
// Call once using a NEW owned fixture quotation in PENDING_INTERNAL_APPROVAL,
// with a single LIST line at 800000.000000 and a uniquely named fixture list/item.
// sessionAction is the existing signed-in REST helper; runSql is read-only here.
// record(step, evidence) must persist immediately to a NEW evidence directory.
// The caller owns fixture creation, full baseline, ledger and safe cleanup.
// No price restore is necessary: the isolated fixture will be cleaned up.
const assert = require('node:assert/strict');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const oldAmount = '800000.000000';
const newAmount = '810000.000000';
async function verifyStaleListIssue({sessionAction,runSql,record,schema,stamp,quotationId,priceListId,priceId,itemId}) {
  assert.match(schema,/^workspace_[a-z0-9]+$/);
  assert.match(stamp,/^T06[A-Za-z0-9-]+$/);
  for (const id of [quotationId,priceListId,priceId,itemId]) assert.match(id,uuid);
  assert.equal(typeof record,'function');
  const q = '"' + schema + '".';
  const json = sql => JSON.parse(runSql(sql));
  const readPrice = () => json(
    "SELECT jsonb_build_object('id',p.id,'itemId',p.\"itemId\",'priceListId',p.\"priceListId\",'amount',p.\"unitPriceExact\"::text,'validFrom',p.\"validFrom\",'validTo',p.\"validTo\",'updatedAt',p.\"updatedAt\",'deletedAt',p.\"deletedAt\",'listName',l.name,'itemName',i.name)::text FROM "+q+'"_price" p JOIN '+q+'"_priceList" l ON l.id=p."priceListId" JOIN '+q+'"_catalogItem" i ON i.id=p."itemId" WHERE p.id=\''+priceId+"'"
  );
  const readDocument = () => json(
    "SELECT jsonb_build_object('header',jsonb_build_object('id',h.id,'name',h.name,'status',h.status,'version',h.version,'number',h.\"quotationNumber\",'listId',h.\"selectedPriceListId\",'deletedAt',h.\"deletedAt\"),'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'itemId',l.\"itemId\",'source',l.\"priceSourceKind\",'amount',l.\"unitPriceExact\"::text,'priceId',l.\"selectedPriceId\",'listId',l.\"selectedPriceListId\",'validFrom',l.\"selectedPriceValidFrom\") ORDER BY l.id) FROM "+q+'"_quotationLine" l WHERE l."quotationId"=h.id AND l."deletedAt" IS NULL),\'[]\'::jsonb),\'revisions\',coalesce((SELECT jsonb_agg(jsonb_build_object(\'id\',r.id,\'hash\',r."snapshotHash") ORDER BY r.id) FROM '+q+'"_quotationRevision" r WHERE r."quotationId"=h.id),\'[]\'::jsonb))::text FROM '+q+'"_quotation" h WHERE h.id=\''+quotationId+"'"
  );
  const before=readDocument(), priceBefore=readPrice();
  record('01-before',{before,priceBefore});
  assert.ok(before.header.name.startsWith(stamp) && priceBefore.listName.startsWith(stamp) && priceBefore.itemName.startsWith(stamp),'Only newly owned fixture rows allowed');
  assert.equal(before.header.deletedAt,null);
  assert.equal(before.header.status,'PENDING_INTERNAL_APPROVAL');
  assert.equal(before.header.number,null);
  assert.equal(before.header.listId,priceListId);
  assert.equal(before.revisions.length,0);
  assert.equal(before.lines.length,1);
  const line=before.lines[0];
  assert.equal(line.source,'LIST');
  assert.equal(line.itemId,itemId);
  assert.equal(line.priceId,priceId);
  assert.equal(line.listId,priceListId);
  assert.equal(line.amount,oldAmount);
  assert.equal(line.validFrom,null);
  assert.equal(priceBefore.id,priceId);
  assert.equal(priceBefore.priceListId,priceListId);
  assert.equal(priceBefore.itemId,itemId);
  assert.equal(priceBefore.amount,oldAmount);
  assert.equal(priceBefore.deletedAt,null);
  assert.equal(priceBefore.validFrom,null);
  assert.equal(priceBefore.validTo,null);
  // Obtain optimistic version from the real authoritative API, not a guess.
  let member;
  for(let page=1;page<=20;page++){
    const result=await sessionAction({action:'price-list-members-page',priceListId,page});
    assert.equal(result?.success,true,'Member page failed');
    assert.ok(Array.isArray(result.rows));
    member=result.rows.find(r=>r.id===priceId);
    if(member||page*result.pageSize>=result.total)break;
  }
  assert.ok(member,'Fixture member not found');
  assert.equal(member.itemId,itemId);
  assert.equal(member.unitPriceExact,oldAmount);
  assert.equal(member.version,new Date(priceBefore.updatedAt).toISOString());
  const mutation={action:'price-list-member-save',priceListId,priceId,itemId,expectedVersion:member.version,unitPriceExact:newAmount,validFrom:null,validTo:null};
  const update=await sessionAction(mutation);
  const priceAfter=readPrice();
  record('02-price-update',{mutation,update,priceAfter});
  assert.equal(update?.success,true,'SETUP FAILED: member update rejected; no issuance attempted');
  assert.equal(update.priceId,priceId);
  assert.equal(priceAfter.amount,newAmount,'SETUP FAILED: live DB price did not change; no issuance attempted');
  assert.equal(priceAfter.priceListId,priceListId);
  assert.equal(priceAfter.itemId,itemId);
  assert.equal(priceAfter.deletedAt,null);
  assert.equal(priceAfter.validFrom,null);
  assert.equal(priceAfter.validTo,null);
  const staleBefore=readDocument();
  assert.deepEqual(staleBefore,before,'SETUP FAILED: original draft was altered');
  const issue=await sessionAction({action:'transition',quotationId,toStatus:'READY_TO_SEND',version:before.header.version});
  const after=readDocument();
  record('03-stale-issue',{issue,before:staleBefore,after,priceAfter:readPrice()});
  assert.equal(issue?.success,false,'PRODUCT FAILURE: verified stale LIST was issued');
  assert.equal(issue.code,'PRICE_PROVENANCE_INVALID','Unexpected rejection reason');
  assert.deepEqual(after,staleBefore,'PRODUCT FAILURE: rejected issuance mutated document or revisions');
  assert.equal(readPrice().amount,newAmount);
  return {status:'PASS',quotationId,priceId,beforeAmount:oldAmount,currentAmount:newAmount};
}
module.exports={verifyStaleListIssue};
