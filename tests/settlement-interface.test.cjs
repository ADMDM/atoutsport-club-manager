const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto');
const script=fs.readFileSync(path.join(__dirname,'../apps-script/SettlementUi.html'),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
function harness(){
 const nodes=new Map(),session=new Map(),calls=[];let rejectConfirm=false;
 class Element{
  constructor(){this.events={};this.value='';this.textContent='';this.open=false;this.elements={}}
  set innerHTML(html){this.markup=html;for(const m of html.matchAll(/\bid="([^"]+)"/g))nodes.set('#'+m[1],new Element());if(html.includes('id="settlementForm"')){const form=nodes.get('#settlementForm');for(const m of html.matchAll(/<(?:input|select|textarea)\b[^>]*\bname="([^"]+)"[^>]*>/g)){const el=new Element();el.value=m[0].match(/\bvalue="([^"]*)"/)?.[1]||'';el.readOnly=m[0].includes('readonly');el.checked=false;form.elements[m[1]]=el;}form.elements.mode.value='VIREMENT';}}
  get innerHTML(){return this.markup}
  addEventListener(name,fn){this.events[name]=fn}
  setAttribute(name,value){this[name]=value}
  scrollIntoView(){}
 }
 nodes.set('#main',new Element());
 const row={monitorId:'M1',sheetId:'M1__2026-10',name:'Alice <test>',status:'SUBMITTED',revision:2,workedMinutes:120};
 const preview={view:{sheet:{id:row.sheetId,monitorId:'M1',month:'2026-10',revision:2,status:'SUBMITTED',lines:[{date:'2026-10-06',start:'09:00',end:'11:00',type:'NORMAL',activity:'Natation',note:'<script>bad</script>'}]},today:'2026-11-11',canReturn:true,summary:{payableMinutes:120,warnings:[]}},finance:{dueCents:4000,paidCents:1000,balanceCents:3000,warnings:[]},canConfirm:true,blocking:[],history:[],quote:'server-quote'};
 const c={window:{prompt:()=>null},sessionStorage:{getItem:k=>session.get(k)||null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)},crypto:crypto.webcrypto,
  actor:{id:'director',role:'DIRECTOR'},bootData:{settlements:{covered:true,enabled:true,from:'2026-10'},notificationsEnabled:true},page:'dashboard',currentMonth:'2026-10',busy:false,
  $:s=>nodes.get(s)||null,$$:()=>[],showDashboard:()=>{calls.push('legacy')},isDirector:()=>true,setBusyState:value=>c.busy=value,notify:m=>calls.push(m),failure:e=>{throw e},
  esc:s=>String(s??'').replace(/[<>&"]/g,ch=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[ch])),header:t=>'<h1>'+t+'</h1>',monthPicker:()=>'<input id="month">',monthLabel:m=>m,duration:n=>n+' min',money:n=>n+' cents',badge:s=>s,warningList:rows=>rows.join(' '),types:{NORMAL:'Normal'},dateLabel:s=>s,monitorName:()=> 'Alice',downloadDocument:()=>{},
 };
 c.api=async(action,p)=>{calls.push({action,p});if(action==='dashboard')return {rows:[row]};if(action==='settlementPreview')return structuredClone(preview);if(action==='confirmSettlement'){if(rejectConfirm)throw Error('Connexion interrompue');return {id:'ok'}}if(action==='settlementRequestStatus')return {confirmed:true};throw Error(action)};
 vm.createContext(c);vm.runInContext(script,c);
 return {c,nodes,calls,session,preview,row,set rejectConfirm(v){rejectConfirm=v}};
}
test('one page displays a readonly calculated remaining amount and correction/detail actions safely',async()=>{
 const h=harness();await h.c.showDashboard('M1');const html=h.nodes.get('#settlementDetail').innerHTML;
 assert.match(html,/&lt;script&gt;bad/);assert.doesNotMatch(html,/<script>/);assert.match(html,/settlementCorrect/);assert.match(html,/settlementReturn/);
 const form=h.nodes.get('#settlementForm');assert.equal(form.elements.amount.value,'30.00');assert.equal(form.elements.amount.readOnly,true);
 form.elements.partial.checked=true;form.elements.partial.events.change();assert.equal(form.elements.amount.readOnly,false);
 form.elements.amount.value='10';form.elements.partial.checked=false;form.elements.partial.events.change();assert.equal(form.elements.amount.value,'30.00');
});
test('lost response preserves the same request reference and blocks a second payment form until verification',async()=>{
 const h=harness();await h.c.showDashboard('M1');h.rejectConfirm=true;const form=h.nodes.get('#settlementForm');form.elements.confirmed.checked=true;
 await form.onsubmit({preventDefault(){}});assert.equal(h.session.size,1);
 const sent=h.calls.find(c=>c.action==='confirmSettlement').p;assert.equal(sent.amountCents,3000);assert.equal(sent.paidConfirmed,true);assert.equal(sent.quote,'server-quote');
 const html=h.nodes.get('#settlementDetail').innerHTML;assert.match(html,/settlementCheckPending/);assert.doesNotMatch(html,/id="settlementForm"|id="settlementCorrect"/);
 await h.nodes.get('#settlementCheckPending').events.click();assert.equal(h.session.size,0);assert.equal(h.calls.filter(c=>c.action==='confirmSettlement').length,1);assert.equal(h.calls.find(c=>c.action==='settlementRequestStatus').p.requestId,sent.requestId);
});
test('a double click issues only one financial request',async()=>{
 const h=harness();await h.c.showDashboard('M1');const form=h.nodes.get('#settlementForm');form.elements.confirmed.checked=true;const original=h.c.api;let finish,count=0;
 h.c.api=(a,p)=>{if(a==='confirmSettlement'){count++;return new Promise(resolve=>finish=resolve)}return original(a,p)};
 const first=form.onsubmit({preventDefault(){}});await form.onsubmit({preventDefault(){}});assert.equal(count,1);assert.equal(h.c.busy,true);finish({id:'done'});await first;assert.equal(h.c.busy,false);assert.equal(h.session.size,0);
});
test('historical periods retain their existing reader and no payment command is sent by viewing',async()=>{
 const h=harness();h.c.currentMonth='2026-09';await h.c.showDashboard();assert.deepEqual(h.calls,['legacy']);
 h.c.currentMonth='2026-10';await h.c.showDashboard('M1');assert.equal(h.calls.filter(c=>c.action==='confirmSettlement').length,0);
});
