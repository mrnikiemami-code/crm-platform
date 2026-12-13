// Read-only PDF evidence. The caller supplies the real signed sessionAction and
// independently captured, stable quotationId/revisionId/snapshotHash tuples.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
async function capturePdfBatch({sessionAction,seals}){
  const seen=new Set(), rows=[];
  for(const seal of seals){
    assert.ok(seal.quotationId && seal.revisionId && seal.snapshotHash);
    assert.ok(!seen.has(seal.revisionId),'Duplicate revision');
    seen.add(seal.revisionId);
    const response=await sessionAction({action:'generate-pdf',quotationId:seal.quotationId});
    const bytes=response?.success===true && typeof response.pdfBase64==='string'
      ? Buffer.from(response.pdfBase64,'base64'):null;
    const valid=!!bytes && bytes.subarray(0,5).toString()==='%PDF-';
    rows.push({...seal,success:valid,code:response?.code??null,
      byteLength:bytes?.length??0,sha256:valid?createHash('sha256').update(bytes).digest('hex'):null});
  }
  return rows;
}
function comparePdfBatches(before,after){
  const right=new Map(after.map(r=>[r.revisionId,r]));
  assert.equal(right.size,after.length,'Duplicate after revision');
  assert.equal(new Set(before.map(r=>r.revisionId)).size,before.length,'Duplicate before revision');
  const missing=[],changed=[],unavailable=[],unchanged=[];
  for(const a of before){
    const b=right.get(a.revisionId);
    if(!b){missing.push(a.revisionId);continue;}
    right.delete(a.revisionId);
    if(a.quotationId!==b.quotationId||a.snapshotHash!==b.snapshotHash||a.success!==b.success||
      (a.success&&(a.sha256!==b.sha256||a.byteLength!==b.byteLength))||
      (!a.success&&a.code!==b.code)){changed.push({before:a,after:b});continue;}
    if(!a.success){unavailable.push({revisionId:a.revisionId,code:a.code});continue;}
    unchanged.push(a.revisionId);
  }
  const extra=[...right.keys()];
  return {pass:unchanged.length>0&&!missing.length&&!changed.length&&!extra.length&&!unavailable.length,
    comparablePass:unchanged.length>0&&!missing.length&&!changed.length&&!extra.length,
    unchanged,changed,missing,extra,unavailable};
}
module.exports={capturePdfBatch,comparePdfBatches};
