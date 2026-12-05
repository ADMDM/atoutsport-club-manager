/* PDF et courriers : reprenables sans réécrire les heures ou les paiements. */
function pSettlementHtml_(s){
 const e=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const euros=n=>(n/100).toFixed(2).replace('.',',')+' €',hours=n=>Math.floor(n/60)+' h '+String(n%60).padStart(2,'0');
 const f=s.finance,v=s.snapshot;
 return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>body{font:11px Arial,sans-serif;color:#173e48;margin:35px}h1{font-size:23px}h2{font-size:15px;margin-top:24px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px;border-bottom:1px solid #dce5e3}th{background:#edf5f2}small{color:#5d7379}.total{font-weight:bold;font-size:14px}</style></head><body><small>ATOUTSPORT · '+e(s.month)+' · Version '+e(s.sheetRevision)+'</small><h1>Décompte des prestations et du paiement</h1><h2>'+e(v.name)+'</h2><p>Confirmé le '+e(s.confirmedAt.slice(0,10))+' · Référence '+e(s.id)+'</p><table><tr><th>Élément</th><th>Valeur</th></tr>'+[
  ['Heures retenues',hours(v.summary.workedMinutes)],['Heures déjà rémunérées en récupération',hours(v.summary.alreadyPaidMinutes)],['Heures rémunérables',hours(v.summary.payableMinutes)],['Tarif horaire',euros(Math.round(v.rate*100))],['Montant brut',euros(f.grossCents)],['Retenue ('+v.deductionPct+' %)',euros(f.grossCents-f.dueCents)],['Net du décompte',euros(f.dueCents)],['Paiement enregistré par cette confirmation',euros(s.amountCents)],['Total des paiements enregistrés',euros(f.paidCents)],['Solde',euros(f.balanceCents)]
 ].map(r=>'<tr><td>'+e(r[0])+'</td><td>'+e(r[1])+'</td></tr>').join('')+'</table><p>Date du paiement : '+e(s.paymentDate)+' · Mode : '+e(s.paymentMode)+' · Référence : '+e(s.reference||'—')+'</p>'+(s.comment?'<p>Motif / rapprochement : '+e(s.comment)+'</p>':'')+'<h2>Détail des prestations retenues</h2><table><tr><th>Date</th><th>Plage</th><th>Type</th><th>Activité</th></tr>'+v.lines.map(l=>'<tr><td>'+e(l.date)+'</td><td>'+e(l.start)+'–'+e(l.end)+(l.breakMinutes?' · pause '+e(l.breakMinutes)+' min':'')+'</td><td>'+e(l.type)+'</td><td>'+e(l.activity)+'</td></tr>').join('')+'</table><p><small>Ce relevé atteste les informations enregistrées par la direction. Le paiement a été déclaré comme déjà effectué ; aucun virement n’est déclenché par le portail. Ce document ne remplace pas un bulletin de paie officiel. Les versions antérieures restent conservées.</small></p></body></html>';
}
function pSettlementMailAllowed_(message){
 const doc=pGet_('DOCUMENTS',message.documentId),user=pGet_('USERS',message.userId),settlement=pGet_('SETTLEMENTS',message.settlementId);
 const job=settlement&&pGet_('PDFJOBS',settlement.jobId);
 if(!doc||doc.status!=='AVAILABLE'||!doc.generated||doc.visibility!=='PRIVATE'||!settlement||doc.settlementId!==settlement.id||doc.monitorId!==settlement.monitorId||message.monitorId!==doc.monitorId||!user||user.active!==true||user.deleted||!user.uid||!job||!job.recipients.some(r=>r.userId===user.id&&r.audience===message.audience))throw Error('Destinataire du relevé non autorisé.');
 if(message.audience==='DIRECTOR'?user.role!=='DIRECTOR':message.audience!=='MONITOR'||user.monitorId!==doc.monitorId)throw Error('Le rôle ou le moniteur du destinataire a changé.');
 return doc;
}
function pSettlementAttachments_(message){
 if(message.kind!=='SETTLEMENT')return [];
 const doc=pSettlementMailAllowed_(message),file=DriveApp.getFileById(doc.fileId);
 if(file.isTrashed()||file.getSize()>P_DOCUMENT_LIMIT_)throw Error('Relevé indisponible.');
 const blob=file.getBlob();pDocCheckBytes_(blob.getBytes(),'application/pdf');return [blob.setName(doc.filename)];
}
function pProcessSettlementPdf_(){
 const claimed=pWithLock_(()=>{
  if(!pSettlementReady_())return null;
  const now=Date.now(),job=pRows_('PDFJOBS').find(j=>j.status==='PENDING'||j.status==='PROCESSING'&&now-new Date(j.startedAt).getTime()>10*60000);
  if(!job)return null;
  if(job.attempts>=3){pCommit_([{table:'PDFJOBS',record:{...job,status:'FAILED',error:'Vérifiez puis relancez le document.',revision:job.revision+1}}],{id:'PDF_SERVICE'},'PDF_A_VERIFIER');return null;}
  const snapshot=pGet_('SETTLEMENTS',job.settlementId);if(!snapshot)throw Error('Confirmation source introuvable.');
  const next={...job,status:'PROCESSING',startedAt:pNow_(),lease:pId_(),attempts:job.attempts+1,revision:job.revision+1};
  pCommit_([{table:'PDFJOBS',record:next}],{id:'PDF_SERVICE'},'PDF_DEBUT');return {job:next,snapshot};
 });
 if(!claimed)return {processed:false};
 const {job,snapshot}=claimed;
 try{
  const folder=pDocPrivateFolder_(),filename='AtoutSport-'+snapshot.month+'-'+pHash_(snapshot.id)+'.pdf';
  const found=folder.getFilesByName(filename),files=[];while(found.hasNext()&&files.length<2)files.push(found.next());
  if(files.length>1)throw Error('Plusieurs fichiers pour ce relevé. Vérification requise.');
  let file=files[0];
  if(!file){const blob=HtmlService.createHtmlOutput(pSettlementHtml_(snapshot)).getAs('application/pdf').setName(filename),bytes=blob.getBytes();if(!bytes.length||bytes.length>P_DOCUMENT_LIMIT_)throw Error('PDF trop volumineux.');pDocCheckBytes_(bytes,'application/pdf');file=folder.createFile(blob);}
  if(file.isTrashed()||file.getSize()>P_DOCUMENT_LIMIT_)throw Error('PDF indisponible.');pDocCheckBytes_(file.getBlob().getBytes(),'application/pdf');
  return pWithLock_(()=>{
   const current=pGet_('PDFJOBS',job.id);if(current.status==='DONE')return {processed:true,alreadyDone:true};
   if(current.status!=='PROCESSING'||current.lease!==job.lease)return {processed:false,leaseChanged:true};
   const title='Prestations et paiement — '+snapshot.month+' — version '+snapshot.sheetRevision;
   const document={id:job.documentId,revision:1,monitorId:snapshot.monitorId,title,category:'REMUNERATION',visibility:'PRIVATE',status:'AVAILABLE',createdAt:snapshot.confirmedAt,publishedAt:pNow_(),fileId:file.getId(),filename,mime:'application/pdf',size:file.getSize(),uploadedBy:'PDF_SERVICE',generated:true,settlementId:snapshot.id,month:snapshot.month,sheetId:snapshot.sheetId,sheetRevision:snapshot.sheetRevision};
   const changes=[{table:'DOCUMENTS',record:document},{table:'PDFJOBS',record:{...current,status:'DONE',documentId:document.id,completedAt:pNow_(),error:'',revision:current.revision+1}}];
   for(const recipient of current.recipients){
    const user=pGet_('USERS',recipient.userId);
    // Les droits sont contrôlés de nouveau au moment de joindre et d'envoyer le PDF.
    const mail=pQueueMail_('settlemail:'+pHash_([snapshot.id,recipient.userId]),user&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email||'')?user.email:'unavailable@example.invalid',title,
     'Le décompte de '+snapshot.snapshot.name+' pour '+snapshot.month+' est joint et conservé dans les documents du moniteur. Il distingue le montant validé et les paiements déjà effectués enregistrés par la direction. Aucun virement n’est déclenché par le portail.',
     {kind:'SETTLEMENT',userId:recipient.userId,monitorId:snapshot.monitorId,month:snapshot.month});
    Object.assign(mail.record,{documentId:document.id,settlementId:snapshot.id,audience:recipient.audience});
    if(!user||user.active!==true||user.deleted||!user.uid||mail.record.to==='unavailable@example.invalid')Object.assign(mail.record,{to:'',status:'CANCELLED',text:'',cancelReason:'Compte du destinataire indisponible.'});
    changes.push(mail);
   }
   pCommit_(changes,{id:'PDF_SERVICE'},'PUBLIER_RELEVE_ET_NOTIFICATIONS');return {processed:true};
  });
 }catch(error){
  return pWithLock_(()=>{
   const current=pGetFresh_('PDFJOBS',job.id);
   if(current&&current.status==='DONE')return {processed:true,recovered:true};
   if(current&&current.lease===job.lease)pCommit_([{table:'PDFJOBS',record:{...current,status:'FAILED',error:'Création non confirmée. Le fichier privé est conservé ; relancer uniquement le document.',revision:current.revision+1}}],{id:'PDF_SERVICE'},'PDF_ECHEC');
   return {processed:false,failed:true};
  });
 }
}
function pSettlementWorker_(){const results=[],start=Date.now();while(results.length<3&&Date.now()-start<120000){const r=pProcessSettlementPdf_();results.push(r);if(!r.processed)break;}return {results};}
function pRetrySettlementPdf_(actor,payload){
 pRequireDirector_(actor);if(actor.active!==true)throw Error('Compte inactif.');
 const record=pGet_('SETTLEMENTS',String(payload.id||''));if(!record)throw Error('Confirmation introuvable.');
 const job=pGet_('PDFJOBS',record.jobId);pCheckRevision_(job,payload.revision);
 if(job.status!=='FAILED')throw Error('Ce document n’est pas à relancer.');
 pCommit_([{table:'PDFJOBS',record:{...job,status:'PENDING',attempts:0,error:'',revision:job.revision+1}}],actor,'RELANCER_RELEVE');return pSettlementPublic_(record);
}
