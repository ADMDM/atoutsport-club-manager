const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto');
test('the optional demo previews and records a fictional payment on the unified page',async()=>{
 const c={window:{},URLSearchParams,location:{search:'?role=DIRECTOR&payments=1'},crypto:crypto.webcrypto,setTimeout:fn=>fn()};vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(__dirname,'../demo/demo.js'),'utf8'),c);
 const api=async(action,p={})=>{const r=await c.window.PORTAL_DEMO_BRIDGE('portalRpc','DEMO',action,p);assert.equal(r.ok,true,r.error);return r.data};
 assert.equal((await api('bootstrap')).settlements.covered,true);
 const dashboard=await api('dashboard',{month:'2026-10'}),row=dashboard.rows.find(r=>r.status==='SUBMITTED');
 const p=await api('settlementPreview',{sheetId:row.sheetId});assert.equal(p.canConfirm,true);
 const request={requestId:crypto.randomUUID(),sheetId:row.sheetId,revision:row.revision,quote:p.quote,amountCents:p.finance.balanceCents,paidConfirmed:true};
 const result=await api('confirmSettlement',request);assert.equal(result.finance.balanceCents,0);assert.equal((await api('confirmSettlement',request)).id,result.id);
 const after=await api('settlementPreview',{sheetId:row.sheetId});assert.equal(after.canConfirm,false);assert.equal(after.history.length,1);assert.equal(after.finance.paidCents,p.finance.dueCents);
 assert.equal((await api('settlementRequestStatus',request)).confirmed,true);
});
