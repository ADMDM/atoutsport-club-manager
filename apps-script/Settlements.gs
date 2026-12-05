/* Registre financier canonique : une confirmation, un commit, des documents repris séparément. */
function pSettlementReady_(){return pProperties_().getProperty('SETTLEMENT_SCHEMA')==='1';}
function pSettlementCovered_(month){const props=pProperties_(),from=props.getProperty('SETTLEMENT_START_MONTH')||props.getProperty('SETTLEMENT_FROM_MONTH');return (props.getProperty('SETTLEMENT_ENABLED')==='true'||props.getProperty('SETTLEMENT_ACTIVATED')==='true')&&pSettlementReady_()&&/^20\d\d-(0[1-9]|1[0-2])$/.test(from||'')&&month>=from;}
function pSettlementEnabled_(month){return pSettlementCovered_(month)&&pProperties_().getProperty('SETTLEMENT_ENABLED')==='true';}
function pSettlementRows_(){return pSettlementReady_()?pRows_('SETTLEMENTS'):[];}
function pPortalPayments_(){return pSettlementReady_()?pRows_('PAYMENTS'):[];}
function pAppendPortalPayments_(legacy){
 const settlements=pSettlementRows_(),rows=(legacy||[]).slice(),ids=new Set(rows.map(r=>String(r.PaiementID||'')));
 for(const p of pPortalPayments_()){
  if(p.status!=='RECORDED'||!Number.isSafeInteger(p.amountCents)||p.amountCents<=0)throw Error('Écriture de paiement incohérente. Rapprochement nécessaire.');
  const confirmation=settlements.find(s=>s.id===p.settlementId);
  if(!confirmation||confirmation.amountCents!==p.amountCents||confirmation.monitorId!==p.monitorId||confirmation.month!==p.month)throw Error('Paiement sans confirmation correspondante. Rapprochement nécessaire.');
  if(ids.has(p.id))throw Error('Paiement du portail également présent dans l’ancien registre. Ne pas le compter deux fois.');
  ids.add(p.id);rows.push({PaiementID:p.id,MoniteurID:p.monitorId,Mois:p.month,Date:p.date,Montant:p.amountCents/100,Mode:p.mode,Reference:p.reference,Note:'Paiement confirmé dans le portail',Active:true,readOnly:true,settlementId:p.settlementId});
 }
 return rows;
}
function pSettlementHistory_(monitorId,month){return pSettlementRows_().filter(s=>s.monitorId===monitorId&&s.month===month).sort((a,b)=>a.sheetRevision-b.sheetRevision);}
function pSettlementRecipients_(monitorId){
 const users=pRows_('USERS').filter(u=>u.active===true&&!u.deleted&&u.uid&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email||''));
 const monitor=users.filter(u=>u.monitorId===monitorId),email=pDirectorEmail_();
 const directors=users.filter(u=>u.role==='DIRECTOR'&&u.email.toLowerCase()===email.toLowerCase());
 if(monitor.length!==1||directors.length!==1)throw Error('Vérifiez les comptes activés du moniteur et de la direction avant confirmation : les deux doivent recevoir le relevé.');
 return [{userId:monitor[0].id,audience:'MONITOR'},{userId:directors[0].id,audience:'DIRECTOR'}].filter((r,i,a)=>a.findIndex(x=>x.userId===r.userId)===i);
}
function pSettlementCalculation_(sheet){
 if(sheet.status==='APPROVED'&&(!sheet.financeSnapshot||!sheet.validationSummary))throw Error('Fiche validée sans instantané complet : rouvrez-la et vérifiez ses heures et son tarif.');
 const context=pSheetContext_(sheet,sheet.month,sheet.monitorId);
 const summary=sheet.status==='APPROVED'&&sheet.validationSummary?sheet.validationSummary:pSummarize_(sheet.lines,context.expected,pRows_('RECOVERIES'),pRows_('TIMESHEETS'),sheet.id,sheet.monitorId,context.sourceMode);
 const current=pFinanceSource_(sheet.month,sheet.monitorId);
 const source=sheet.status==='APPROVED'&&sheet.financeSnapshot?{...sheet.financeSnapshot,paidCents:current.paidCents}:current;
 const finance=pCalculateFinance_(summary,source);
 const payments=pAppendPortalPayments_(pSourceRows_('ADMIN_BOOK_ID','PAIEMENTS',['MoniteurID','Mois','Montant','Active'])).filter(p=>String(p.MoniteurID)===sheet.monitorId&&p.Mois===sheet.month&&pSourceTrue_(p.Active));
 return {summary,source,finance,quote:pHash_({sheetId:sheet.id,revision:sheet.revision,summary,source,payments})};
}
function pSettlementPreview_(actor,payload){
 if(!pReviewer_(actor))throw Error('Accès réservé aux responsables.');
 const sheet=pReadSheet_(actor,payload.sheetId),view=pViewMonth_(actor,sheet.month,sheet.monitorId);
 const calculated=pSettlementCalculation_(sheet),history=pSettlementHistory_(sheet.monitorId,sheet.month),latest=history[history.length-1];
 const blocking=[];
 if(!pSettlementEnabled_(sheet.month))blocking.push('Le nouveau parcours n’est pas activé pour ce mois.');
 if(!['SUBMITTED','APPROVED'].includes(sheet.status))blocking.push('La fiche doit être envoyée ou corrigée par la direction.');
 if(sheet.month>=pToday_().slice(0,7))blocking.push('La confirmation finale attend la fin du mois.');
 if(!Number.isSafeInteger(calculated.finance.dueCents)||!Number.isSafeInteger(calculated.finance.employerCostCents))blocking.push('Complétez le tarif, les retenues et les charges.');
 if(calculated.finance.balanceCents<0)blocking.push('Un trop-perçu doit être régularisé ; aucun nouveau paiement ne peut être confirmé.');
 if(latest&&latest.sheetRevision===sheet.revision&&calculated.finance.balanceCents===0)blocking.push('Cette version est déjà confirmée et soldée.');
 try{pSettlementRecipients_(sheet.monitorId);pSettlementNoClosure_(sheet);}catch(e){blocking.push(e.message);}
 return {view,requiresReason:sheet.status==='SUBMITTED'&&(calculated.summary.hasPlanningBaseline&&calculated.summary.byDate.some(d=>d.differenceMinutes!==0)||Number(calculated.source.adjustmentsCount||0)>0),finance:calculated.finance,quote:calculated.quote,blocking,canConfirm:actor.role==='DIRECTOR'&&!blocking.length,history:history.map(s=>pSettlementPublic_(s))};
}
function pSettlementPublic_(record){
 const job=pGet_('PDFJOBS',record.jobId),mails=pRows_('OUTBOX').filter(m=>m.settlementId===record.id);
 return {id:record.id,sheetId:record.sheetId,sheetRevision:record.sheetRevision,month:record.month,confirmedAt:record.confirmedAt,amountCents:record.amountCents,finance:record.finance,paymentDate:record.paymentDate,paymentMode:record.paymentMode,documentId:job&&job.status==='DONE'?job.documentId:'',pdfStatus:job?job.status:'MISSING',jobRevision:job?job.revision:0,mailStatus:mails.map(m=>({id:m.id,audience:m.audience,status:m.status,revision:m.revision}))};
}
function pSettlementNoClosure_(sheet){
 if(pSourceRows_('ADMIN_BOOK_ID','CLOTURES',['MoniteurID','Mois','Active']).some(c=>String(c.MoniteurID)===sheet.monitorId&&c.Mois===sheet.month&&pSourceTrue_(c.Active)))throw Error('Une clôture historique existe : rapprochez et rouvrez ce décompte avant confirmation.');
}
function pConfirmSettlement_(actor,payload){
 pRequireDirector_(actor);if(actor.active!==true)throw Error('Compte de direction inactif.');
 const requestId=String(payload.requestId||'');if(!/^[a-zA-Z0-9_-]{16,100}$/.test(requestId))throw Error('Identifiant de confirmation invalide.');
 const request={sheetId:String(payload.sheetId||''),revision:payload.revision,quote:String(payload.quote||''),amountCents:payload.amountCents,date:String(payload.date||''),mode:String(payload.mode||''),reference:pTextValue_(payload.reference,180,'Référence'),comment:pTextValue_(payload.comment,2000,'Motif'),paidConfirmed:payload.paidConfirmed===true};
 const fingerprint=pHash_(request),id='settle:'+pHash_([actor.id,requestId]);
 const previous=pSettlementReady_()?pGet_('SETTLEMENTS',id):null;
 if(previous){if(previous.fingerprint!==fingerprint)throw Error('Cette référence de confirmation a déjà servi pour un autre contenu.');return pSettlementPublic_(previous);}
 const before=pReadSheet_(actor,request.sheetId);pCheckRevision_(before,request.revision);
 if(!pSettlementEnabled_(before.month))throw Error('Le parcours heures et paiement n’est pas activé pour ce mois.');
 if(!['SUBMITTED','APPROVED'].includes(before.status))throw Error('La fiche doit être envoyée avant confirmation.');
 if(before.month>=pToday_().slice(0,7))throw Error('La confirmation finale est possible après la fin du mois.');
 if(!request.paidConfirmed)throw Error('Confirmez que le paiement a déjà été effectué.');
 pDateValue_(request.date);if(request.date>pToday_())throw Error('Un paiement effectué ne peut pas avoir une date future.');
 if(!['VIREMENT','ESPECES','AUTRE'].includes(request.mode))throw Error('Choisissez le mode de paiement.');
 pSettlementNoClosure_(before);
 const calc=pSettlementCalculation_(before),finance=calc.finance;
 if(!request.quote||request.quote!==calc.quote)throw Error('Les heures, le tarif ou les paiements ont changé. Actualisez le montant avant confirmation.');
 if(!Number.isSafeInteger(finance.dueCents)||!Number.isSafeInteger(finance.employerCostCents))throw Error('Le tarif, les retenues et les charges doivent être complets.');
 if(!Number.isSafeInteger(request.amountCents)||request.amountCents<0||request.amountCents>finance.balanceCents)throw Error('Le paiement doit correspondre au solde ou à un montant partiel positif. Aucun trop-perçu ne peut être ajouté.');
 if(finance.balanceCents>0&&request.amountCents===0)throw Error('Un paiement partiel doit être supérieur à zéro.');
 const history=pSettlementHistory_(before.monitorId,before.month),last=history[history.length-1];
 if(last&&last.sheetRevision===before.revision&&finance.balanceCents===0)throw Error('Cette version est déjà confirmée et soldée.');
 const recipients=pSettlementRecipients_(before.monitorId),at=pNow_();
 const approved=before.status==='SUBMITTED'?pApprovalRecord_(actor,before,request.comment):{...before,revision:before.revision+1,updatedAt:at,updatedBy:actor.id};
 const after={...finance,paidCents:finance.paidCents+request.amountCents,balanceCents:finance.balanceCents-request.amountCents};
 const jobId='pdf:'+pHash_(id),documentId='doc:'+pHash_(id),paymentId='payment:'+pHash_(id);
 const record={id,revision:1,fingerprint,requestId,actorId:actor.id,monitorId:before.monitorId,month:before.month,sheetId:before.id,sheetRevision:approved.revision,confirmedAt:at,amountCents:request.amountCents,paymentDate:request.date,paymentMode:request.mode,reference:request.reference,comment:request.comment,finance:after,jobId,
  snapshot:{name:pPeople_().find(p=>p.id===before.monitorId).name,lines:approved.lines,summary:approved.validationSummary,rate:approved.financeSnapshot.rate,deductionPct:approved.financeSnapshot.deductionPct,chargePct:approved.financeSnapshot.chargePct}};
 const changes=[{table:'TIMESHEETS',record:{...approved,settlementId:id}},{table:'SETTLEMENTS',record},{table:'PDFJOBS',record:{id:jobId,revision:1,settlementId:id,documentId,status:'PENDING',attempts:0,recipients,createdAt:at}}];
 if(request.amountCents>0)changes.push({table:'PAYMENTS',record:{id:paymentId,revision:1,settlementId:id,monitorId:before.monitorId,month:before.month,amountCents:request.amountCents,date:request.date,mode:request.mode,reference:request.reference,status:'RECORDED',recordedAt:at,recordedBy:actor.id}});
 try{pCommit_(changes,actor,'CONFIRMER_HEURES_ET_PAIEMENT');}
 catch(e){const committed=pGetFresh_('SETTLEMENTS',id);if(committed&&committed.fingerprint===fingerprint)return pSettlementPublic_(committed);throw Error('Confirmation non déterminée. Réessayez la même demande pour retrouver son résultat, sans créer un autre paiement.');}
 return pSettlementPublic_(record);
}
function pProjectSettlements_(result){
 if(!pSettlementReady_())return result;
 const sheets=pRows_('TIMESHEETS').filter(s=>s.month===result.month);
 result.rows=result.rows.map(row=>{
  const sheet=sheets.find(s=>s.monitorId===row.id);
  if(row.closed||!pSettlementCovered_(result.month)&&!(sheet&&sheet.settlementId))return row;
  if(!sheet||sheet.status!=='APPROVED')return {...row,settlementManaged:true,actual:null,changed:null,absent:null,replacement:null,adjustment:null,equivalentWeeks:null,gross:null,deduction:null,charge:null,due:null,cost:null,balance:null,provisional:true,calculationSource:'Prestations à valider',warnings:[...(row.warnings||[]),'Montant définitif après confirmation des prestations.']};
  if(!sheet.financeSnapshot||!sheet.validationSummary)throw Error('La fiche validée possède un instantané incomplet. Rapprochement nécessaire.');
  const summary=sheet.validationSummary,f=pCalculateFinance_(summary,{...sheet.financeSnapshot,paidCents:row.paid});
  const replacement=sheet.lines.filter(l=>l.type==='REMPLACEMENT').reduce((n,l)=>n+pLineMinutes_(l),0),planned=summary.expectedMinutes||0,absent=summary.absenceMinutes||0;
  const details=summary.byDate.map(d=>{const replaced=sheet.lines.filter(l=>l.date===d.date&&l.type==='REMPLACEMENT').reduce((n,l)=>n+pLineMinutes_(l),0),expected=d.expectedMinutes||0,absence=d.absenceMinutes||0;return {...d,actual:d.payableMinutes,planned:expected,changed:d.payableMinutes-expected+absence-replaced,absent:absence,replacement:replaced,adjustment:0,note:'Prestations validées ; récupérations déjà payées exclues du montant'};});
  return {...row,settlementManaged:true,planned,absent,replacement,changed:summary.payableMinutes-planned+absent-replacement,adjustment:0,equivalentWeeks:row.weekly?summary.payableMinutes/row.weekly:null,weeklyAmount:f.rate===null?null:Math.round((row.weekly||0)*f.rate*100/60),actual:summary.payableMinutes,rate:f.rate,gross:f.grossCents,deduction:f.grossCents-f.dueCents,charge:f.employerCostCents-f.grossCents,due:f.dueCents,cost:f.employerCostCents,balance:f.balanceCents,provisional:false,calculationSource:'Prestations validées',warnings:f.warnings,details};
 });
 result.revision=pHash_([result.revision,sheets.map(s=>[s.id,s.revision])]);
 if(result.totals)for(const key of Object.keys(result.totals))if(result.rows.some(r=>Object.prototype.hasOwnProperty.call(r,key)))result.totals[key]=result.rows.some(r=>r[key]===null)?null:result.rows.reduce((n,r)=>n+(typeof r[key]==='number'?r[key]:0),0);
 return result;
}
function pGuardSettlementLegacy_(name,row,before){
 if(!pSettlementReady_())return;
 for(const r of [row,before].filter(Boolean)){
  const month=name==='AJUSTEMENTS'?String(r.Date||'').slice(0,7):r.Mois;
  const sheet=pFindSheet_(month,r.MoniteurID);
  if(name==='PAIEMENTS'&&(pSettlementCovered_(month)||String(r.PaiementID||'').startsWith('payment:')||sheet&&sheet.settlementId))throw Error('Enregistrez ce paiement sur la page Heures et paiements. Le montant sera reporté automatiquement.');
  if(['REMUNERATIONS','AJUSTEMENTS'].includes(name)&&sheet&&sheet.status==='APPROVED'&&(pSettlementCovered_(month)||sheet.settlementId))throw Error('La fiche est validée. Rouvrez-la avec un motif avant de modifier sa base financière.');
 }
}
function INSTALL_SETTLEMENTS_(){
 pRequireInstaller_();return pWithLock_(()=>{
  const book=pBook_();for(const name of ['SETTLEMENTS','PAYMENTS','PDFJOBS'])pEnsureTable_(book,name,['ID','JSON']);
  SpreadsheetApp.flush();pProperties_().setProperty('SETTLEMENT_SCHEMA','1');
  if(!pProperties_().getProperty('SETTLEMENT_ENABLED'))pProperties_().setProperty('SETTLEMENT_ENABLED','false');
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='pSettlementWorker_'))ScriptApp.newTrigger('pSettlementWorker_').timeBased().everyMinutes(5).create();
  return {installed:true,enabled:pProperties_().getProperty('SETTLEMENT_ENABLED')==='true'};
 });
}
function ENABLE_SETTLEMENTS_(){
 pRequireInstaller_();return pWithLock_(()=>{
  if(!pSettlementReady_())throw Error('Exécutez INSTALL_SETTLEMENTS_ au préalable.');
  const from=pMonthValue_(pProperties_().getProperty('SETTLEMENT_FROM_MONTH'));
  for(const name of ['SETTLEMENTS','PAYMENTS','PDFJOBS'])pRows_(name);
  pDocPrivateFolder_();pDirectorEmail_();
  if(pProperties_().getProperty('APP_EMAIL_ENABLED')!=='true')throw Error('Activez les notifications pour envoyer les relevés.');
  const handlers=ScriptApp.getProjectTriggers().map(t=>t.getHandlerFunction());
  if(!['pSettlementWorker_','pDeliverMail_'].every(h=>handlers.includes(h)))throw Error('Installez les traitements des PDF et courriels avant activation.');
  const previous=pProperties_().getProperty('SETTLEMENT_START_MONTH');if(previous&&previous!==from)throw Error('La période déjà migrée ne peut pas être déplacée.');
  pProperties_().setProperty('SETTLEMENT_START_MONTH',from);pProperties_().setProperty('SETTLEMENT_ACTIVATED','true');
  pProperties_().setProperty('SETTLEMENT_ENABLED','true');return {enabled:true,from};
 });
}

function pProjectMonthlyFollowup_(actor,result){
 if(!pSettlementCovered_(result.month))return result;
 const dashboard=pDashboard_(actor,{month:result.month});
 const sheets=pRows_('TIMESHEETS');
 const rows=dashboard.rows.map(r=>{
  const previous=result.rows.find(f=>f.MoniteurID===r.monitorId)||{},sheet=sheets.find(s=>s.id===r.sheetId);
  return {...previous,MoniteurID:r.monitorId,Mois:result.month,name:r.name,StatutFiche:r.status==='APPROVED'?'VALIDEE':r.status==='SUBMITTED'?'RECUE':'ATTENDUE',portalStatus:r.status,readOnly:true,DateLimite:dashboard.deadline,DateReception:sheet&&sheet.submittedAt?sheet.submittedAt.slice(0,10):'',late:r.late};
 });
 return {...result,rows,revision:pHash_([result.revision,rows]),source:'PORTAL'};
}

function pSettlementRequestStatus_(actor,payload){
 pRequireDirector_(actor);if(actor.active!==true)throw Error('Compte inactif.');
 const requestId=String(payload.requestId||'');if(!/^[a-zA-Z0-9_-]{16,100}$/.test(requestId))throw Error('Référence incorrecte.');
 const record=pSettlementReady_()?pGet_('SETTLEMENTS','settle:'+pHash_([actor.id,requestId])):null;
 return {confirmed:!!record,record:record?pSettlementPublic_(record):null};
}
