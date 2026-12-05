const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function legacy(readOnly){
 let reads=0,value='09:00';
 const sheet={getParent:()=>({getId:()=> 'planning-test'}),getName:()=> 'HORAIRES',getDataRange:()=>({getValues:()=>{reads++;return [['HoraireID','HeureDebut'],['h1',value]]}}),getLastColumn:()=>2,getRange:()=>({getValues:()=>[['HoraireID','HeureDebut']]})};
 const c={pProperties_:()=>({getProperty:()=> 'planning-test'}),SpreadsheetApp:{openById:()=>({getSheetByName:()=>sheet})},Utilities:{base64EncodeWebSafe:x=>x,computeDigest:(_a,s)=>s,DigestAlgorithm:{SHA_256:'sha256'}}};
 vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(__dirname,'../apps-script/LegacyAdmin.gs'),'utf8'),c);
 const create=()=>c.pLegacyFactory_({actor:{id:'director',role:'DIRECTOR',email:'director@example.test'},readOnly});
 return {create,get reads(){return reads},set value(x){value=x}};
}
test('legacy pure request memoizes table data only for that execution and returns independent copies',()=>{
 const h=legacy(true),a=h.create(),first=a.invoke('loadTable',['HORAIRES']);first.rows[0].HeureDebut='forged';
 assert.equal(a.invoke('loadTable',['HORAIRES']).rows[0].HeureDebut,'09:00');assert.equal(h.reads,1);
 h.value='10:00';assert.equal(h.create().invoke('loadTable',['HORAIRES']).rows[0].HeureDebut,'10:00');assert.equal(h.reads,2);
});
test('legacy mutations never reuse a stale table after a write',()=>{
 const h=legacy(false),a=h.create();a.invoke('loadTable',['HORAIRES']);h.value='10:00';assert.equal(a.invoke('loadTable',['HORAIRES']).rows[0].HeureDebut,'10:00');assert.equal(h.reads,2);
});
