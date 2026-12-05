const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const crypto=require('node:crypto');
const path=require('node:path');
const base=path.join(__dirname,'../apps-script');
const clone=v=>JSON.parse(JSON.stringify(v));
const director={id:'direction',uid:'uid-director',role:'DIRECTOR',active:true,email:'direction@example.test',name:'Direction',revision:1};
const monitor={id:'alice',uid:'uid-alice',role:'MONITOR',active:true,email:'alice@example.test',monitorId:'M1',name:'Alice',revision:1};
const line={id:'L1',date:'2026-10-06',start:'09:00',end:'11:00',breakMinutes:0,type:'NORMAL',activity:'Natation'};
function harness(){
 const data={USERS:[clone(director),clone(monitor)],TIMESHEETS:[{id:'M1__2026-10',monitorId:'M1',month:'2026-10',status:'SUBMITTED',sourceMode:'POOL',revision:2,lines:[clone(line)],expectedSnapshot:[clone(line)],submittedAt:'2026-11-01T10:00:00Z',submittedBy:'alice'}],RECOVERIES:[],SETTLEMENTS:[],PAYMENTS:[],PDFJOBS:[],OUTBOX:[],DOCUMENTS:[]};
 const source={REMUNERATIONS:[{MoniteurID:'M1',Mois:'2026-10',PrixHeure:20,RetenuePct:0,ChargePct:0,CotisationsValidees:true}],PAIEMENTS:[],AJUSTEMENTS:[],CLOTURES:[]};
 const props={SETTLEMENT_SCHEMA:'1',SETTLEMENT_ENABLED:'true',SETTLEMENT_FROM_MONTH:'2026-10',APP_EMAIL_ENABLED:'true'};
 const commits=[],sent=[],files=[];let lockDepth=0,conversions=0;
 const blob={getBytes:()=>[37,80,68,70,45,49],setName(){return this},getContentType:()=> 'application/pdf'};
 const folder={getFilesByName:name=>{const found=files.filter(f=>f.name===name);let index=0;return {hasNext:()=>index<found.length,next:()=>found[index++]};},createFile:b=>{const file={id:'file-'+files.length,name:b.name,getId(){return this.id},isTrashed:()=>false,getSize:()=>6,getBlob:()=>blob};files.push(file);return file;}};
 const c={Date,pProperties_:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>props[k]=v}),pNow_:()=> '2026-11-11T13:00:00Z',pToday_:()=> '2026-11-11',pId_:()=>crypto.randomUUID(),pHash_:v=>crypto.createHash('sha256').update(typeof v==='object'?JSON.stringify(v):String(v)).digest('base64url'),pRows_:n=>clone(data[n]||[]),pGet_:(n,id)=>clone((data[n]||[]).find(r=>r.id===id)||null),pPrimeTables_:()=>{},pWithLock_:fn=>{lockDepth++;try{return fn()}finally{lockDepth--}},pDirectorEmail_:()=>director.email,
  HtmlService:{createHtmlOutput:html=>({getAs:mime=>{assert.equal(lockDepth,0,'PDF conversion must not hold the script lock');assert.equal(mime,'application/pdf');conversions++;c.pdfHtml=html;return {...blob,setName(name){this.name=name;return this}};}})},
  MailApp:{getRemainingDailyQuota:()=>100,sendEmail:m=>sent.push(m)},DriveApp:{getFileById:id=>files.find(f=>f.id===id)}};
 vm.createContext(c);for(const n of ['Domain','Sources','Timesheets','Documents','DirectorCorrection','Mail','Settlements','SettlementDocuments'])vm.runInContext(fs.readFileSync(path.join(base,n+'.gs'),'utf8'),c);
 c.pSourceRows_=(_book,name)=>clone(source[name]||[]);c.pPeople_=()=>[{id:'M1',name:'Alice',active:true,sourceMode:'POOL'}];c.pTeam_=c.pPeople_;c.pSourceMode_=()=> 'POOL';c.pExpected_=()=>[clone(line)];c.pDocPrivateFolder_=()=>folder;c.pDirector_=a=>c.pRequireDirector_(a);
 c.pGetFresh_=c.pGet_;
 c.pCommit_=(changes,actor,action)=>{const copy=clone(changes);commits.push({changes:copy,actor:actor.id,action});for(const {table,record}of copy){data[table]??=[];const at=data[table].findIndex(x=>x.id===record.id);if(at<0)data[table].push(record);else data[table][at]=record;}};
 const request=extra=>{const p=c.pSettlementPreview_(director,{sheetId:data.TIMESHEETS[0].id});return {sheetId:data.TIMESHEETS[0].id,revision:data.TIMESHEETS[0].revision,quote:p.quote,amountCents:p.finance.balanceCents,date:'2026-11-10',mode:'VIREMENT',paidConfirmed:true,requestId:crypto.randomUUID(),reference:'Octobre',comment:'Prestations et paiement vérifiés',...extra};};
 return {c,data,props,source,commits,sent,files,request,get conversions(){return conversions}};
}
test('one confirmation writes approval, payment, immutable settlement and PDF job in a single transaction',()=>{
 const h=harness(),r=h.c.pConfirmSettlement_(director,h.request());
 assert.equal(h.commits.length,1);assert.deepEqual(h.commits[0].changes.map(c=>c.table).sort(),['PAYMENTS','PDFJOBS','SETTLEMENTS','TIMESHEETS']);
 assert.equal(h.data.TIMESHEETS[0].status,'APPROVED');assert.equal(h.data.PAYMENTS[0].amountCents,4000);assert.equal(r.finance.balanceCents,0);assert.equal(r.pdfStatus,'PENDING');assert.equal(h.sent.length,0);assert.equal(h.files.length,0);
 assert.deepEqual(h.data.PDFJOBS[0].recipients.map(r=>r.audience),['MONITOR','DIRECTOR']);
});
test('same request and lost response never create a second payment',()=>{
 const h=harness(),r=h.request(),commit=h.c.pCommit_;h.c.pCommit_=(...a)=>{commit(...a);throw Error('response lost')};
 const first=h.c.pConfirmSettlement_(director,r),again=h.c.pConfirmSettlement_(director,r);
 assert.equal(first.id,again.id);assert.equal(h.data.PAYMENTS.length,1);assert.equal(h.commits.length,1);
 assert.throws(()=>h.c.pConfirmSettlement_(director,{...r,reference:'changed'}),/autre contenu/);
});
test('failure before atomic write leaves both the hours and payment unmodified',()=>{
 const h=harness(),r=h.request();h.c.pCommit_=()=>{throw Error('offline')};
 assert.throws(()=>h.c.pConfirmSettlement_(director,r),/non déterminée/);assert.equal(h.data.TIMESHEETS[0].status,'SUBMITTED');assert.equal(h.data.PAYMENTS.length,0);
 assert.equal(h.c.pSettlementRequestStatus_(director,{requestId:r.requestId}).confirmed,false);
});
test('request status only returns a confirmation owned by that director',()=>{
 const h=harness(),r=h.request();h.c.pConfirmSettlement_(director,r);
 assert.equal(h.c.pSettlementRequestStatus_(director,r).confirmed,true);assert.equal(h.c.pSettlementRequestStatus_({...director,id:'another-director'},r).confirmed,false);
 assert.throws(()=>h.c.pSettlementRequestStatus_(monitor,r),/direction/);
});
test('stale revision, changed tariff or changed legacy payment blocks confirmation',()=>{
 for(const change of [h=>h.data.TIMESHEETS[0].revision++,h=>h.source.REMUNERATIONS[0].PrixHeure=25,h=>h.source.PAIEMENTS.push({PaiementID:'old',MoniteurID:'M1',Mois:'2026-10',Montant:5,Active:true})]){
  const h=harness(),r=h.request();change(h);assert.throws(()=>h.c.pConfirmSettlement_(director,r),/chang/);assert.equal(h.data.PAYMENTS.length,0);
 }
});
test('only an active director confirms a real payment, after month-end, with complete rates and recipients',()=>{
 const h=harness(),r=h.request();for(const a of [monitor,{...director,role:'MANAGER'},{...director,active:false}])assert.throws(()=>h.c.pConfirmSettlement_(a,r));
 for(const extra of [{paidConfirmed:false},{date:'2026-11-12'},{mode:'BANK_API'},{amountCents:4001},{amountCents:-1},{amountCents:0},{amountCents:0.1}])assert.throws(()=>h.c.pConfirmSettlement_(director,{...r,...extra}));
 h.c.pToday_=()=> '2026-10-31';assert.throws(()=>h.c.pConfirmSettlement_(director,r),/fin du mois/);
 for(const change of [x=>x.source.REMUNERATIONS[0].PrixHeure='',x=>x.source.REMUNERATIONS[0].CotisationsValidees=false,x=>x.data.USERS[0].active=false,x=>x.data.USERS[1].uid='']){const x=harness();change(x);assert.equal(x.c.pSettlementPreview_(director,{sheetId:r.sheetId}).canConfirm,false);assert.throws(()=>x.c.pConfirmSettlement_(director,x.request()));assert.equal(x.data.PAYMENTS.length,0);}
 assert.equal(h.data.PAYMENTS.length,0);
});
test('partial payment followed by remaining balance uses frozen hours and rates',()=>{
 const h=harness();h.c.pConfirmSettlement_(director,h.request({amountCents:1500}));h.source.REMUNERATIONS[0].PrixHeure=100;
 const r=h.request();assert.equal(r.amountCents,2500);h.c.pConfirmSettlement_(director,r);
 assert.equal(h.data.PAYMENTS.reduce((n,r)=>n+r.amountCents,0),4000);assert.equal(h.data.SETTLEMENTS.length,2);
 assert.throws(()=>h.c.pConfirmSettlement_(director,h.request({amountCents:0})),/déjà confirmée/);
});
test('legacy payment is counted and zero balance confirmation writes no additional payment',()=>{
 const h=harness();h.source.PAIEMENTS.push({PaiementID:'old',MoniteurID:'M1',Mois:'2026-10',Montant:40,Active:true});
 h.c.pConfirmSettlement_(director,h.request());assert.equal(h.data.PAYMENTS.length,0);assert.equal(h.data.SETTLEMENTS[0].finance.paidCents,4000);
});
test('reopen and director correction keep old payments, origin and immutable document snapshot',()=>{
 const h=harness();h.c.pConfirmSettlement_(director,h.request());const original=clone(h.data.SETTLEMENTS[0]);
 h.c.pReview_(director,{sheetId:original.sheetId,revision:3,decision:'REOPEN',comment:'Cours supplémentaire'});
 h.c.pCorrectSheetByDirector_(director,{sheetId:original.sheetId,revision:4,lines:[{...line,end:'12:00'}],comment:'Une heure supplémentaire vérifiée'});
 assert.equal(h.data.TIMESHEETS[0].submittedBy,'alice');assert.equal(h.data.TIMESHEETS[0].directorCorrection.actorId,director.id);
 const request=h.request();assert.equal(request.amountCents,2000);h.c.pConfirmSettlement_(director,request);
 assert.deepEqual(h.data.SETTLEMENTS[0],original);assert.equal(h.data.PAYMENTS.reduce((n,r)=>n+r.amountCents,0),6000);
});
test('downward correction with overpayment requires reconciliation without inventing a refund',()=>{
 const h=harness();h.c.pConfirmSettlement_(director,h.request());h.c.pReview_(director,{sheetId:'M1__2026-10',revision:3,decision:'REOPEN',comment:'Erreur'});
 h.c.pCorrectSheetByDirector_(director,{sheetId:'M1__2026-10',revision:4,lines:[{...line,end:'10:00'}],comment:'Une heure retirée'});
 const p=h.c.pSettlementPreview_(director,{sheetId:'M1__2026-10'});assert.equal(p.finance.balanceCents,-2000);assert.equal(p.canConfirm,false);
 assert.throws(()=>h.c.pConfirmSettlement_(director,h.request({amountCents:0})));assert.equal(h.data.PAYMENTS.length,1);
});
test('old approval, payment entry and duplicate closure paths are blocked for migrated months',()=>{
 const h=harness();assert.throws(()=>h.c.pReview_(director,{sheetId:'M1__2026-10',revision:2,decision:'APPROVE'}),/Heures et paiements/);
 assert.throws(()=>h.c.pGuardSettlementLegacy_('PAIEMENTS',{Mois:'2026-10',MoniteurID:'M1'}),/Heures et paiements/);
 h.source.CLOTURES.push({MoniteurID:'M1',Mois:'2026-10',Active:true});assert.throws(()=>h.c.pConfirmSettlement_(director,h.request()),/clôture historique/);
});
test('turning feature off preserves financial projections and protects existing payments',()=>{
 const h=harness();h.c.pConfirmSettlement_(director,h.request());h.props.SETTLEMENT_ACTIVATED='true';h.props.SETTLEMENT_ENABLED='false';
 assert.equal(h.c.pAppendPortalPayments_([]).length,1);assert.equal(h.c.pSettlementPreview_(director,{sheetId:'M1__2026-10'}).canConfirm,false);
 assert.throws(()=>h.c.pGuardSettlementLegacy_('PAIEMENTS',{Mois:'2026-10',MoniteurID:'M1'}),/Heures et paiements/);
 const fresh=harness();fresh.props.SETTLEMENT_ENABLED='false';assert.equal(fresh.c.pSettlementCovered_('2026-10'),false);
});
test('no financial double count if portal ledger was manually copied into old payments',()=>{
 const h=harness();h.c.pConfirmSettlement_(director,h.request());const p=h.data.PAYMENTS[0];assert.throws(()=>h.c.pAppendPortalPayments_([{PaiementID:p.id}]),/deux fois/);
});
test('dossier and payroll use approved actual hours, not the old planning total',()=>{
 const h=harness();h.c.pConfirmSettlement_(director,h.request());
 const result=h.c.pProjectSettlements_({month:'2026-10',revision:'old',rows:[{id:'M1',paid:4000,actual:900,gross:30000,due:30000,cost:30000,balance:26000}],totals:{due:30000,paid:4000,balance:26000}});
 assert.equal(result.rows[0].actual,120);const row=result.rows[0];assert.equal(row.actual,row.planned+row.changed-row.absent+row.replacement+row.adjustment);assert.equal(row.actual,row.details.reduce((n,d)=>n+d.actual,0));assert.equal(result.rows[0].due,4000);assert.equal(result.totals.balance,0);
 h.data.TIMESHEETS[0].status='RETURNED';assert.equal(h.c.pProjectSettlements_(result).rows[0].due,null);
});
test('PDF conversion runs outside the financial lock, archives once and queues both recipients',()=>{
 const h=harness();h.c.pConfirmSettlement_(director,h.request());h.c.pProcessSettlementPdf_();h.c.pProcessSettlementPdf_();
 assert.equal(h.conversions,1);assert.equal(h.files.length,1);assert.equal(h.data.DOCUMENTS.length,1);assert.equal(h.data.OUTBOX.length,2);assert.equal(h.data.PDFJOBS[0].status,'DONE');
 h.c.pDeliverMail_();assert.equal(h.sent.length,2);assert.deepEqual(h.sent.map(m=>m.to).sort(),[monitor.email,director.email].sort());assert.equal(h.sent[0].attachments[0],h.sent[1].attachments[0]);
 assert.match(h.c.pdfHtml,/ne remplace pas un bulletin de paie officiel/);assert.equal(h.data.PAYMENTS.length,1);
});
test('PDF failure and retry never touch payments or validate hours again',()=>{
 const h=harness();h.c.pConfirmSettlement_(director,h.request());const real=h.c.HtmlService;h.c.HtmlService={createHtmlOutput:()=>{throw Error('quota')}};
 h.c.pProcessSettlementPdf_();assert.equal(h.data.PDFJOBS[0].status,'FAILED');assert.equal(h.data.PAYMENTS.length,1);
 h.c.HtmlService=real;const job=h.data.PDFJOBS[0];h.c.pRetrySettlementPdf_(director,{id:job.settlementId,revision:job.revision});h.c.pProcessSettlementPdf_();assert.equal(h.data.PDFJOBS[0].status,'DONE');assert.equal(h.data.PAYMENTS.length,1);assert.equal(h.data.TIMESHEETS[0].revision,3);
});
test('file created before a lost publication is reused by PDF retry',()=>{
 const h=harness();h.c.pConfirmSettlement_(director,h.request());const commit=h.c.pCommit_;h.c.pCommit_=(changes,a,action)=>{if(action==='PUBLIER_RELEVE_ET_NOTIFICATIONS')throw Error('offline');return commit(changes,a,action)};
 h.c.pProcessSettlementPdf_();assert.equal(h.files.length,1);assert.equal(h.data.OUTBOX.length,0);h.c.pCommit_=commit;
 const job=h.data.PDFJOBS[0];h.c.pRetrySettlementPdf_(director,{id:job.settlementId,revision:job.revision});h.c.pProcessSettlementPdf_();assert.equal(h.files.length,1);assert.equal(h.conversions,1);assert.equal(h.data.OUTBOX.length,2);
});
test('PDF publish committed with lost response is recovered without duplicate document or mails',()=>{
 const h=harness();h.c.pConfirmSettlement_(director,h.request());const commit=h.c.pCommit_;h.c.pCommit_=(changes,a,action)=>{commit(changes,a,action);if(action==='PUBLIER_RELEVE_ET_NOTIFICATIONS')throw Error('lost')};
 assert.equal(h.c.pProcessSettlementPdf_().recovered,true);assert.equal(h.data.DOCUMENTS.length,1);assert.equal(h.data.OUTBOX.length,2);
});
test('recipient role, account and monitor link are checked again before attaching financial PDF',()=>{
 for(const change of [h=>h.data.USERS[0].role='SECRETARY',h=>h.data.USERS[0].active=false,h=>h.data.USERS[1].monitorId='M2',h=>h.data.USERS[1].uid='']){
  const h=harness();h.c.pConfirmSettlement_(director,h.request());h.c.pProcessSettlementPdf_();change(h);h.c.pDeliverMail_();assert.equal(h.sent.length,1);assert.equal(h.data.OUTBOX.filter(m=>m.status==='CANCELLED').length,1);
 }
});
test('financial PDF cannot be downloaded by another monitor or administrative role',()=>{
 const h=harness();h.c.pConfirmSettlement_(director,h.request());h.c.pProcessSettlementPdf_();const doc=h.data.DOCUMENTS[0];
 assert.equal(h.c.pDocCanRead_(director,doc),true);assert.equal(h.c.pDocCanRead_(monitor,doc),true);
 for(const a of [{...monitor,monitorId:'M2'},{...director,role:'SECRETARY'},{...director,role:'MANAGER'},{...director,active:false}])assert.equal(h.c.pDocCanRead_(a,doc),false);
});
test('PDF safely escapes monitor names, reference and notes',()=>{
 const h=harness();h.c.pPeople_=()=>[{id:'M1',name:'<script>bad</script>',active:true,sourceMode:'POOL'}];h.c.pConfirmSettlement_(director,h.request({reference:'<img src=x>'}));h.c.pProcessSettlementPdf_();assert.doesNotMatch(h.c.pdfHtml,/<script>|<img/);assert.match(h.c.pdfHtml,/&lt;script&gt;/);
});
test('new browser UI and assembled server parse without syntax errors',()=>{
 for(const file of ['Index.html','DirectorCorrectionUi.html','SettlementUi.html','Legacy.html'])for(const m of fs.readFileSync(path.join(base,file),'utf8').matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1],{filename:file});
});

test('approved sheet with incomplete snapshot cannot silently recalculate a payment',()=>{
 const h=harness();h.data.TIMESHEETS[0].status='APPROVED';assert.throws(()=>h.c.pSettlementPreview_(director,{sheetId:'M1__2026-10'}),/instantané complet/);assert.equal(h.data.PAYMENTS.length,0);
});
test('unchanged hours can be rechecked by director after reopening for a tariff correction',()=>{
 const h=harness();h.c.pConfirmSettlement_(director,h.request());h.c.pReview_(director,{sheetId:'M1__2026-10',revision:3,decision:'REOPEN',comment:'Correction tarif'});
 h.source.REMUNERATIONS[0].PrixHeure=25;h.c.pCorrectSheetByDirector_(director,{sheetId:'M1__2026-10',revision:4,lines:[line],comment:'Tarif corrigé, heures inchangées'});
 assert.equal(h.request().amountCents,1000);assert.equal(h.data.PAYMENTS.length,1);
});
