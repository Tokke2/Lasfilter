/* Händelsestyrd motor. Flyttar en i taget, aldrig genom musklick. */
(function(root){
'use strict';
const C=root.LasCore||(typeof require!=='undefined'?require('./core.js'):null);
const H=root.LasHealth||(typeof require!=='undefined'?require('./health.js'):null);
const ZERO_SWEEP={scanned:0,queued:0,deferred:0,searchedFolders:0,skippedFolders:0,emptyFolders:0,cachedFolders:0,matched:0,inTarget:0,handled:0};
class Engine {
 constructor(api,config,hooks={}){
  this.api=api;this.config=config;this.hooks=hooks;this.now=hooks.now||Date.now;
  this.pending=new Map();this.records=new Map();this.inflight=new Map();this.done=new Set();
  this.failure=null;this.faultHolds=new Map();this.folderAccounts=new Map();this.incidentSerial=0;
  this.busy=false;this.sweeping=0;this.hold=false;this.fault='';this.epoch=0;this.tickSerial=0;this.tickToken=0;this.moveCalls=0;this.lastMoveAt=0;
  /* Visningskontroll som inte svarar i tid: flytten skjuts upp med växande
     väntetid i stället för att hela motorn stoppas. */
  this.displayFailures=0;this.displayRetryAt=0;this.displayWarned=false;this.displayWaitStart=0;this.displayWaits=new Map();this.displayOthersLogged=false;
  /* En regel i taget (1.0.58): activeRule är regeln som körs nu, ruleParks de
     regler som fått vänta (med orsak och sedan när). */
  this.activeRule=null;this.ruleParks=new Map();this.ruleWaitReason=new Map();
  /* Flikar som inte svarar på visningsfrågan (1.0.60): typ, mapp, sedan när. */
  this.displayStuckTabs=new Map();this.tabInfo=new Map();this.tabKnown=new Map();
  /* Smart mapp-cache: tomma mappar och oförändrade mappar utan träffar hoppas
     över på under 1 ms i stället för att skannas om varje svep. */
  this.folderCache=new Map();this.cacheStats={hits:0,misses:0,empty:0};
  /* Årsmappar: mål som Arkiv/<år> hittas eller skapas en gång och återanvänds. */
  this.yearFolderIds=new Map();this.yearCreated=0;
  this.stats={checks:0,matched:0,moved:0,simulated:0,skipped:0};this.lastCheck=null;this.lastSweep=null;
  /* Provkörning: vilka mejl en regel i testläge skulle ha flyttat. Fingeravtrycken
     sparas så att samma mejl inte räknas om vid varje svep. */
  this.trialKeys=new Map();
  /* 1.0.81: samma väntrad högst var 5:e minut, mappar som var långsamma,
     svepets förlopp och avbrott. */
  this.quietLog=new Map();this.slowFolders=new Map();this.sweepProgress=null;this.sweepCancel=false;this.slowNoted=false;
 }
 /* 1.0.81: en rad som annars skulle upprepas var 4:e sekund skrivs högst var
    5:e minut per nyckel, med hur länge det pågått. */
 quietDebug(key,text,ms=300000){
  const now=this.now(),q=this.quietLog.get(key);
  if(q&&now-q.last<ms)return false;
  if(!q)this.quietLog.set(key,{first:now,last:now});else q.last=now;
  if(this.quietLog.size>500)this.quietLog.delete(this.quietLog.keys().next().value);
  this.debug(text+(q?' (fortfarande, sedan '+Math.round((now-q.first)/60000)+' min)':' (upprepas hogst var 5:e min)'));
  return true;
 }
 /* 1.0.81: en mapp som inte hann svara får 20 s nästa gång i stället för 10 s. */
 queryTimeoutFor(folderId){
  const base=this.hooks.queryTimeout??10000;
  return this.slowFolders.has(folderId)?(this.hooks.slowQueryTimeout??base*2):base;
 }
 /* 1.0.81: snällare svep. Svarar Thunderbird långsamt blir pausen mellan
    mapparna längre (lika lång som svaret tog, högst 5 s). */
 sweepGap(lastQueryMs){
  const base=this.folderGap();
  if(this.hooks.folderGapMs!==undefined||this.hooks.ackTimeout!==undefined)return base;
  return lastQueryMs>2000?Math.max(base,Math.min(lastQueryMs,5000)):base;
 }
 /* 1.0.81: användaren kan avbryta ett pågående svep utan att stoppa bevakningen. */
 cancelSweep(){
  if(!(this.sweeping>0))return false;
  this.sweepCancel=true;this.debug('svep avbrutet av anvandaren - bevakningen fortsatter');this.change();return true;
 }
 sweepStopped(){return !this.enabled()||this.sweepCancel===true;}
 /* 1.0.81: mejl som väntar för att de är öppna, äldst först (högst 5). */
 shownState(minMs=600000){
  const now=this.now(),out=[];
  for(const j of this.pending.values()){
   if(!j.shownSince||now-j.shownSince<minMs)continue;
   let tabId=null;for(const [id,list] of this.tabKnown)if((list||[]).some(m=>m.id===j.id)){tabId=id;break;}
   const rule=(this.config.rules||[]).find(r=>r.id===j.record?.ruleId);
   out.push({id:j.id,ruleId:j.record?.ruleId||'',ruleName:rule?.name||'',since:j.shownSince,tabId,preview:tabId!==null&&this.tabInfo?.get?.(tabId)?.type==='mail'});
  }
  return out.sort((a,b)=>a.since-b.since).slice(0,5);
 }
 /* Regel i provkörning flyttar ingenting: den räknar bara. */
 trialActive(rule){return !!(rule&&rule.trialUntil&&rule.trialUntil>this.now());}
 trialRestore(obj){
  if(!obj||typeof obj!=='object')return;
  for(const [ruleId,keys] of Object.entries(obj)){
   if(typeof ruleId!=='string'||!Array.isArray(keys))continue;
   this.trialKeys.set(ruleId,new Set(keys.filter(k=>typeof k==='string').slice(0,C.LIMITS.trialKeys)));
  }
 }
 trialList(){
  const out={};
  for(const [ruleId,set] of this.trialKeys){if(set.size)out[ruleId]=[...set].slice(0,C.LIMITS.trialKeys);}
  return out;
 }
 trialCount(ruleId){return this.trialKeys.get(ruleId)?.size||0;}
 clearTrial(ruleId){this.trialKeys.delete(ruleId);}
 /* Räknar ett mejl en gång per regel och provkörning. */
 noteTrial(rule,message){
  const key=C.fingerprint(message);if(!key)return 0;
  let set=this.trialKeys.get(rule.id);
  if(!set){set=new Set();this.trialKeys.set(rule.id,set);}
  if(set.has(key)||set.size>=C.LIMITS.trialKeys)return 0;
  set.add(key);return 1;
 }
 /* Anropas när nya mejl kommer in, lässtatus ändras, mejl flyttas eller regler
    ändras – då är den sparade mappbilden inte längre pålitlig. Med mapp-id
    glöms bara de mapparna; övriga mappar kontrolleras ändå mot antal mejl och
    olästa vid nästa svep. Utan id (eller med ett okänt id) glöms allt. */
 invalidateFolders(ids){
  if(ids===undefined){this.folderCache.clear();return;}
  const list=[...(ids||[])];
  if(!list.length||list.some(id=>typeof id!=='string'||!id)){this.folderCache.clear();return;}
  for(const id of new Set(list))this.folderCache.delete(id);
 }
 /* En mapp i taget: efter varje mapp som faktiskt lästes får Thunderbird en
    kort paus innan nästa. I tester (ackTimeout satt) är den 0. */
 folderGap(){return this.hooks.folderGapMs??(this.hooks.ackTimeout!==undefined?0:500);}
 async folderInfo(folderId){
  if(!folderId||typeof this.api.folders?.getFolderInfo!=='function')return null;
  try{
   const info=await this.withTimeout(this.api.folders.getFolderInfo(folderId),this.hooks.infoTimeout??1500,()=>null);
   if(!info||typeof info!=='object')return null;
   const total=Number.isInteger(info.totalMessageCount)&&info.totalMessageCount>=0?info.totalMessageCount:null;
   const unread=Number.isInteger(info.unreadMessageCount)&&info.unreadMessageCount>=0?info.unreadMessageCount:null;
   if(total===null&&unread===null)return null;
   return {total,unread};
  }catch{return null;}
 }
 log(name,count=0,detail=''){this.hooks.log?.(name,count,detail);}
 debug(t){this.hooks.debug?.(t);}
 change(){this.hooks.change?.();}
 async persist(detail={phase:'journal_before',called:false}){try{await this.hooks.persist?.();}catch{this.stop('storage_error',{...detail,reason:'storage_error'});throw new C.RuleError('storage_error');}}
 healthState(){return {global:this.failure,holds:[...this.faultHolds.values()]};}
 restoreHealth(raw){const state=H.cleanState(raw);this.failure=state.global;this.faultHolds=new Map(state.holds.map(x=>[x.scope+':'+(x.scope==='account'?x.accountId:x.folderId),x]));if(this.failure)this.fault=this.failure.code;}
 async saveHealth(){
  try{await this.hooks.persistHealth?.(this.healthState());}
  catch{const called=this.failure?this.failure.called:false;this.fault='storage_error';this.epoch++;this.failure=this.issue('storage_error',{phase:'journal_confirmation',called,reason:'storage_error'});this.logIssue(this.failure);this.change();throw new C.RuleError('storage_error');}
 }
 issue(code,detail={}){
  return H.cleanIssue({id:'incident-'+this.now()+'-'+(++this.incidentSerial),at:this.now(),scope:'global',phase:'unknown',reason:H.reasons.includes(code)?code:'api_error',called:null,accountId:'',folderId:'',source:'',target:'',ruleId:'',...detail,code:H.codes.includes(code)?code:'internal_error'});
 }
 logIssue(x){this.log('error',0,'incident='+x.id+' code='+x.code+' scope='+x.scope+' phase='+x.phase+' reason='+x.reason+' move_started='+(x.called===null?'unknown':x.called?'yes':'no'));}
 stop(code,detail={}){
  if(['storage_error','uncertain_move','invalid_storage'].includes(this.fault)&&!['storage_error','uncertain_move','invalid_storage'].includes(code))return;
  this.fault=code;this.epoch++;this.failure=this.issue(code,detail);this.logIssue(this.failure);this.debug('motorn stoppad: '+code);this.change();this.saveHealth().catch(()=>{});
 }
 async step(phase,fn,context={}){
  try{return await fn();}catch(error){
   if(H.phases.includes(error?.phase))throw error;
   const e=new C.RuleError(H.reasons.includes(error?.code)?error.code:'internal_error');
   e.phase=phase;e.reason=H.reason(error);Object.assign(e,context);throw e;
  }
 }
 rememberFolder(folder){if(folder?.id&&folder.accountId)this.folderAccounts.set(folder.id,folder.accountId);return folder;}
 routeHeld(source,target,accountId=''){
  const sourceAccount=accountId||this.folderAccounts.get(source),targetAccount=this.folderAccounts.get(target);
  return this.faultHolds.has('folder:'+source)||this.faultHolds.has('folder:'+target)||!!sourceAccount&&this.faultHolds.has('account:'+sourceAccount)||!!targetAccount&&this.faultHolds.has('account:'+targetAccount);
 }
 async isolate(error,context={}){
  // Only folder/account checks before messages.move are eligible. Display,
  // storage and unknown operation state are always global.
  if(this.fault||!['source_read','target_read','source_capabilities','target_capabilities','source_validate','target_validate','accounts_validate','folder_query'].includes(error?.phase))return false;
  const folderId=error.folderId||'',accountId=error.accountId||this.folderAccounts.get(folderId)||'';
  if(!folderId&&!accountId)return false;
  const scope=accountId&&error.phase==='accounts_validate'?'account':'folder',key=scope+':'+(scope==='account'?accountId:folderId);
  if(this.faultHolds.has(key))return true;
  if(this.faultHolds.size>=100)return false;
  const issue=this.issue('move_error',{...context,scope,phase:error.phase,reason:H.reason(error),called:false,accountId,folderId});
  this.faultHolds.set(key,issue);this.logIssue(issue);await this.saveHealth();this.change();return true;
 }

 /* 1.0.75: självläkning av spärrar. En spärr på en mapp eller ett konto sattes
    före flyttanropet (called=false), så inget mejl är på väg. Mappen provas
    igen med samma kontroller som före en flytt: finns, går att använda, går
    att lägga till och ta bort i, och svarar på en sökning. Svarar den hävs
    spärren; annars provas den igen efter 2, 10, 30, 60 min och sedan var 3:e
    timme. Ingen gissning: bara ett lyckat svar häver. */
 holdRetryMs(n){const list=this.hooks.holdRetryMs||[2,10,30,60].map(m=>m*60000);return list[n-1]??180*60000;}
 async healHolds(){
  if(this.fault||this.healingHolds||this.sweeping||!this.faultHolds.size)return 0;
  this.healingHolds=true;let healed=0;
  try{
   this.holdProbes=this.holdProbes||new Map();
   const now=this.now(),due=[...this.faultHolds].filter(([k,h])=>h.called===false&&now>=(this.holdProbes.get(k)?.at||0)).slice(0,5);
   for(const [key,h] of due){
    if(this.fault||!this.faultHolds.has(key))break;
    const where=h.scope+' '+(h.scope==='account'?h.accountId:h.folderId);
    if(await this.probeHold(h).catch(()=>false)){
     if(!this.faultHolds.has(key))continue;
     this.faultHolds.delete(key);this.holdProbes.delete(key);healed++;
     if(h.folderId)this.invalidateFolders([h.folderId]);
     this.log('debug',0,'sparr havd automatiskt: '+where+' svarar igen (var '+h.phase+'/'+h.reason+')');
    }else{
     const p=this.holdProbes.get(key)||{n:0};p.n++;p.at=now+this.holdRetryMs(p.n);this.holdProbes.set(key,p);
     this.debug('sparr kvar: '+where+' svarar inte annu - nytt forsok om '+Math.round(this.holdRetryMs(p.n)/60000)+' min');
    }
   }
   /* 1.0.76: mejl som avvisades medan spärren låg kvar (även nya mejl i
      inkorgen) ligger kvar i sina mappar. Glöm mappbilden och be om ett svep,
      så att de flyttas nu i stället för om flera timmar. */
   if(healed){await this.saveHealth();this.invalidateFolders();this.change();this.hooks.kick?.();try{this.hooks.healed?.(healed);}catch{}}
  }finally{this.healingHolds=false;}
  return healed;
 }
 /* 1.0.77: användaren låser upp en mapp eller ett konto själv. En spärr sätts
    alltid före flyttanropet (called=false), så ingen flytt är på väg och inget
    osäkert släpps. Osäkra flyttar och globala stopp rörs inte här. */
 async unlockHolds(keys){
  const list=keys==='all'?[...this.faultHolds.keys()]:Array.isArray(keys)?keys:[];
  if(!list.length||list.some(k=>typeof k!=='string'||!this.faultHolds.has(k)||this.faultHolds.get(k).called!==false))throw new C.RuleError('bad_request');
  for(const key of list){
   const h=this.faultHolds.get(key);this.faultHolds.delete(key);this.holdProbes?.delete(key);
   this.log('debug',0,'sparr upplast av anvandaren: '+h.scope+' '+(h.scope==='account'?h.accountId:h.folderId)+' (var '+h.phase+'/'+h.reason+')');
  }
  await this.saveHealth();this.invalidateFolders();this.change();this.hooks.kick?.();
  return list.length;
 }
 async probeHold(h){
  if(h.scope==='account'){
   if(typeof this.api.accounts?.get!=='function')return false;
   const a=await this.withTimeout(this.api.accounts.get(h.accountId,false),5000);return a?.id===h.accountId;
  }
  if(!h.folderId)return false;
  const folder=await this.withTimeout(this.api.folders.get(h.folderId,false),5000);
  if(!C.usableFolder(folder))return false;
  const caps=await this.withTimeout(this.api.folders.getFolderCapabilities(h.folderId),5000);
  if(caps?.canAddMessages!==true||caps?.canDeleteMessages!==true)return false;
  let page;
  try{page=await this.withTimeout(this.api.messages.query({folderId:h.folderId}),this.hooks.queryTimeout??20000);return Array.isArray(page?.messages);}
  finally{if(page?.id)await this.withTimeout(this.api.messages.abortList(page.id),2000,()=>{}).catch(()=>{});}
 }

 enabled(){return !this.config.paused&&!this.fault&&!this.hold;}
 recordList(){return this.untrustedWork!==undefined?structuredClone(this.untrustedWork):[...this.records.values()].map(r=>({...r}));}
 blocked(){const active=new Set([...this.pending.values()].map(j=>j.record.key));return [...this.records.values()].filter(r=>r.stage==='attempted'&&!active.has(r.key)).length;}
 withTimeout(promise,ms, onTimeout){
  let timer;
  return Promise.race([
   Promise.resolve(promise).finally(()=>clearTimeout(timer)),
   new Promise((resolve,reject)=>{timer=setTimeout(()=>{if(typeof onTimeout==='function')resolve(onTimeout());else reject(Object.assign(new Error('timeout'),{name:'TimeoutError'}));},ms);})
  ]);
 }
 async displayed(strict=false){
  const ids=await this.step('display_check',()=>this.readDisplayed(strict));
  this.displayOk();
  return ids;
 }
 /* Tidsgränsen växer för varje misslyckat försök i rad: 2,5 s, 4 s, 5,5 s … högst 8 s.
    Thunderbird kan vara seg mitt i ett stort svep eller medan ett mejl ritas upp. */
 displayTimeoutMs(base){return this.hooks.displayTimeout??Math.min(8000,base+this.displayFailures*1500);}
 displayDelay(attempt){return [5000,15000,30000,60000,120000][attempt-1]??300000;}
 displayMaxFailures(){return this.hooks.displayMaxFailures??10;}
 displayOk(){
  if(this.displayFailures)this.log('debug',0,'visningskontrollen svarar igen efter '+this.displayFailures+' uppskjutning(ar)'+(this.displayWaits?.size?' - vantande regler ('+this.displayWaits.size+') fortsatter':''));
  this.displayFailures=0;this.displayRetryAt=0;this.displayWarned=false;this.displayWaitStart=0;this.displayWaits=new Map();this.displayOthersLogged=false;
  /* En flik som hoppas över (1.0.64) står kvar i listan tills den svarar. */
  for(const [id,t] of [...this.displayStuckTabs])if(!t.skipped)this.displayStuckTabs.delete(id);
  /* Thunderbird svarar igen: tillbaka till regeln som fick vänta på svaret. */
  for(const [id,park] of [...(this.ruleParks||new Map())].reverse())if(park.reason==='display')this.unparkRule(id,'Thunderbird svarar igen');
  try{this.hooks.displayOk?.();}catch{}
 }
 displayState(){
  const othersAt=this.displayWaitStart?this.displayWaitStart+this.displayParkMs():0;
  return {waiting:this.displayFailures>0&&this.pending.size>0,attempts:this.displayFailures,retryAt:this.displayRetryAt||0,othersAt,othersFree:this.displayOthersFree(),rules:[...(this.displayWaits||new Map()).keys()],
   waitMinutes:Number(this.config.ruleWaitMinutes)||1,tabs:[...this.displayStuckTabs.values()].map(t=>({id:t.id,type:t.type,windowId:t.windowId,index:t.index,folder:t.folder,windowType:t.windowType,since:t.since,count:t.count,skipped:t.skipped===true,closable:this.tabClosable(t)}))};
 }
 /* 1.0.56+: har visningskontrollen inte svarat på inställd tid (ruleWaitMinutes, standard 1 min sedan 1.0.60) får regler som inte
    själva väntar på svaret fortsätta. Regeln vars mejl väntar står kvar och tas
    igen först när Thunderbird svarar (displayOk nollställer allt). */
 displayParkMs(){return this.hooks.displayParkMs??(Number(this.config.ruleWaitMinutes)||1)*60000;}
 displayOthersFree(){return !!this.displayWaitStart&&this.displayFailures>0&&this.now()-this.displayWaitStart>=this.displayParkMs();}
 displayBlocks(ruleId){
  if(!(this.displayRetryAt&&this.now()<this.displayRetryAt))return false;
  if(this.displayWaits?.has(ruleId)||!this.displayOthersFree())return true;
  if(!this.displayOthersLogged){
   this.displayOthersLogged=true;
   this.log('debug',0,'visningskontrollen har inte svarat pa '+Math.round(this.displayParkMs()/60000)+' min - andra regler fortsatter, vantande regler: '+[...this.displayWaits.keys()].join(', '));
  }
  return false;
 }
 retryDisplay(){this.displayFailures=0;this.displayRetryAt=0;this.displayWarned=false;this.displayWaitStart=0;this.displayWaits=new Map();this.displayOthersLogged=false;this.change();}
 /* En osäker visningskontroll betyder "vet inte" – då flyttas ingenting just nu.
    Att vänta är lika säkert som att stoppa, men bevakningen ska inte fastna i
    en spärr bara för att Thunderbird är långsam. Vi fortsätter försöka med
    växande paus; efter taket väntar vi fem minuter i taget. */
 deferDisplay(error){
  const reason=H.reason(error),max=this.displayMaxFailures();
  if(!this.displayFailures||!this.displayWaitStart)this.displayWaitStart=this.now();
  this.displayFailures=Math.min(max,this.displayFailures+1);
  const wait=this.displayDelay(this.displayFailures);
  this.displayRetryAt=this.now()+wait;
  if(!this.displayWarned){
   this.displayWarned=true;
   this.log('debug',0,'visningskontrollen vantar ('+reason+') - inget flyttas, nytt forsok om '+Math.round(wait/1000)+' s');
  }
  this.change();
  return true;
 }
 /* Två oberoende API-vägar för samma fråga. I vissa Thunderbird-lägen kan
    getDisplayedMessages hänga medan getDisplayedMessage svarar (eller tvärtom).
    Vi accepterar bara ett svar som faktiskt beskriver en lista/ett meddelande;
    annars skjuts flytten upp. Båda vägarna har egen tidsgräns. */
 async readDisplayedTab(tab){
  const normalize=(raw,allowEmpty=false)=>{
   if(Array.isArray(raw))return raw;
   if(Array.isArray(raw?.messages))return raw.messages;
   if(raw&&typeof raw==='object'&&Number.isSafeInteger(raw.id))return [raw];
   /* En tom flik kan svara null. Det är ett giltigt "inget meddelande visas"
      i fallback-vägen; i förstavägen kräver vi en riktig lista för att inte
      missta ett trasigt svar för en tom flik. */
   if(allowEmpty&&(raw===null||raw===undefined))return [];
   return null;
  };
  /* 1.0.64: en flik som hoppas över frågas bara en gång i minuten. Däremellan
     räknas de mejl vi vet att den visar (senaste svaret eller Thunderbirds
     visningshändelse) som visade – de flyttas aldrig. */
  const skipped=this.displayStuckTabs.get(tab.id);
  if(skipped?.skipped&&this.now()-(skipped.triedAt||0)<this.tabSkipMs())return this.knownInTab(tab.id);
  const ok=messages=>{this.displayStuckTabs.delete(tab.id);this.tabKnown.set(tab.id,messages.filter(m=>Number.isSafeInteger(m?.id)).map(m=>({id:m.id,headerMessageId:m.headerMessageId,date:m.date,external:m.external===true})));return messages;};
  const limit=this.displayTimeoutMs(2000);
  try{
   const raw=await this.withTimeout(this.api.messageDisplay.getDisplayedMessages(tab.id),limit);
   const messages=normalize(raw,false);
   if(messages)return ok(messages);
  }catch{}
  if(typeof this.api.messageDisplay.getDisplayedMessage==='function'){
   try{
    const raw=await this.withTimeout(this.api.messageDisplay.getDisplayedMessage(tab.id),limit);
    const messages=normalize(raw,true);
    if(messages)return ok(messages);
   }catch{}
  }
  /* Tredje vägen, bara i mejlflikar: de markerade mejlen. Det som visas i en
     mejlflik är alltid markerat, så listan är minst lika stor som den visade –
     ett säkert svar, ingen gissning. Finns fler sidor räknas svaret som okänt. */
  if(tab.type==='mail'&&typeof this.api.mailTabs?.getSelectedMessages==='function'){
   try{
    const raw=await this.withTimeout(this.api.mailTabs.getSelectedMessages(tab.id),limit);
    if(Array.isArray(raw?.messages)&&!raw.id){
     if(!this.selectedFallbackLogged){this.selectedFallbackLogged=true;this.debug('visningskontroll: flik '+tab.id+' svarade via markerade mejl');}
     return ok(raw.messages);
    }
   }catch{}
  }
  /* Vilken flik är det? Typ, mapp och fönster sparas och visas i appen och i
     felrapporten, så att man kan gå till fliken eller stänga den. */
  const info=await this.describeTab(tab),prev=this.displayStuckTabs.get(tab.id);
  const stuck={...info,since:prev?.since||this.now(),count:(prev?.count||0)+1,skipped:prev?.skipped===true,triedAt:this.now()};
  this.displayStuckTabs.set(tab.id,stuck);
  /* 1.0.64: har fliken inte svarat på en minut hoppas den över i stället för att
     stoppa alla flyttar. Mejl vi vet att den visar skyddas fortfarande. */
  if(this.now()-stuck.since>=this.tabSkipMs()){
   if(!stuck.skipped){
    stuck.skipped=true;
    const known=this.knownInTab(tab.id).length;
    this.log('debug',0,'visningskontroll: flik '+tab.id+' ('+this.tabLabel(stuck)+') har inte svarat pa '+Math.round(this.tabSkipMs()/60000)+' min - hoppas over, ovriga mejl flyttas'+(known?' ('+known+' kant mejl i fliken skyddas)':''));
   }else if(stuck.count%60===0)this.debug('visningskontroll: flik '+tab.id+' hoppas fortfarande over - forsok '+stuck.count);
   return this.knownInTab(tab.id);
  }
  this.debug('visningskontroll: flik '+tab.id+' ('+this.tabLabel(stuck)+') svarade inte'+(stuck.count>1?' - forsok '+stuck.count:''));
  throw new C.RuleError('display_error');
 }
 tabSkipMs(){return this.hooks.tabSkipMs??60000;}
 knownInTab(id){return [...(this.tabKnown.get(id)||[])];}
 /* Thunderbirds visningshändelse: vilket mejl en flik visar. Används bara om
    fliken senare slutar svara. */
 noteDisplayed(tabId,messages){
  if(!Number.isSafeInteger(tabId))return;
  const list=(Array.isArray(messages)?messages:[messages]).filter(m=>Number.isSafeInteger(m?.id));
  this.tabKnown.set(tabId,list.map(m=>({id:m.id,headerMessageId:m.headerMessageId,date:m.date,external:m.external===true})));
  if(this.tabKnown.size>100)this.tabKnown.delete(this.tabKnown.keys().next().value);
 }
 /* Beskriv en flik utan mejlinnehåll: typ, mappnamn (mejlflik) och fönstertyp.
    Varje fråga har egen kort tidsgräns; svaret sparas en minut. */
 async describeTab(tab){
  const cached=this.tabInfo.get(tab.id);
  if(cached&&this.now()-cached.at<60000)return cached;
  const info={id:tab.id,type:String(tab.type||''),windowId:Number.isSafeInteger(tab.windowId)?tab.windowId:null,index:Number.isSafeInteger(tab.index)?tab.index:null,folder:'',windowType:'',at:this.now()};
  if(info.type==='mail'&&typeof this.api.mailTabs?.get==='function'){
   try{const mt=await this.withTimeout(this.api.mailTabs.get(tab.id),1500);info.folder=String(mt?.displayedFolder?.name||'').replace(/[<>"]/g,'').slice(0,80);}catch{}
  }
  if(info.windowId!==null&&typeof this.api.windows?.get==='function'){
   try{const w=await this.withTimeout(this.api.windows.get(info.windowId),1500);info.windowType=String(w?.type||'').slice(0,20);}catch{}
  }
  if(this.tabInfo.size>50)this.tabInfo.clear();
  this.tabInfo.set(tab.id,info);return info;
 }
 tabLabel(t){
  const kind=t.type==='mail'?'mejlflik':t.type==='messageDisplay'?'meddelandeflik':(t.type||'okand flik');
  const where=t.windowType==='normal'?'huvudfonster':t.windowType==='messageDisplay'?'eget fonster':t.windowType||'';
  return [kind,t.folder?'mapp '+t.folder:'',where].filter(Boolean).join(', ');
 }
 /* Huvudfönstrets första mejlflik går inte att stänga. Andra flikar går. */
 tabClosable(t){return t.type==='messageDisplay'||t.type==='mail'&&Number.isSafeInteger(t.index)&&t.index>0;}
 async readDisplayed(strict=false){
  const ids=new Set(),tabs=await this.withTimeout(this.api.tabs.query({}),this.displayTimeoutMs(2500));
  if(!Array.isArray(tabs))throw new C.RuleError('display_error');
  const mailTabs=tabs.filter(tab=>['mail','messageDisplay'].includes(tab?.type));
  for(const id of [...this.displayStuckTabs.keys()])if(!mailTabs.some(t=>t.id===id))this.displayStuckTabs.delete(id);
  for(const id of [...this.tabKnown.keys()])if(!mailTabs.some(t=>t.id===id))this.tabKnown.delete(id);
  await Promise.all(mailTabs.map(async tab=>{
   try{
    const messages=await this.readDisplayedTab(tab);
    for(const m of messages){
     if(Number.isSafeInteger(m?.id))ids.add(m.id);
     // External RFC822 views have a different session ID, including on restart.
     if(strict&&m?.external===true)for(const job of this.pending.values()){
      if(m.headerMessageId===job.record.headerMessageId&&+new Date(m.date)===job.record.date)ids.add(job.id);
     }
    }
   }catch(error){
    // En flik kan ha stängts mellan listning och kontroll. Bara en bekräftat
    // försvunnen flik får ignoreras; övriga fel skjuter upp flytten.
    const current=await this.withTimeout(this.api.tabs.query({}),this.displayTimeoutMs(2500));
    if(!Array.isArray(current)||current.some(t=>t.id===tab.id))throw error;
   }
  }));
  return ids;
 }
 async pair(rule){return this.pairFolders(rule.source,rule.target);}
 async pairFolders(sourceId,targetId){
  const get=(id,phase)=>this.step(phase,async()=>this.rememberFolder(await this.withTimeout(this.api.folders.get(id,false),5000)),{folderId:id});
  const [source,target]=await Promise.all([get(sourceId,'source_read'),get(targetId,'target_read')]);
  const verify=(folder,id,phase)=>this.step(phase,async()=>{if(!C.usableFolder(folder))throw new C.RuleError('unsafe_folder');},{folderId:id,accountId:folder?.accountId||''});
  await verify(source,sourceId,'source_validate');await verify(target,targetId,'target_validate');
  const cap=(folder,phase,key)=>this.step(phase,async()=>{
   const value=await this.withTimeout(this.api.folders.getFolderCapabilities(folder.id),5000);
   if(value?.[key]!==true)throw new C.RuleError('read_only');return value;
  },{folderId:folder.id,accountId:folder.accountId});
  const [sc,tc]=await Promise.all([cap(source,'source_capabilities','canDeleteMessages'),cap(target,'target_capabilities','canAddMessages')]);
  C.validatePair(source,target,sc,tc);return {source,target};
 }
 async validateRuleFolders(rule){
  if(rule.scope!=='account')return this.pair(rule);
  const [accounts,target,tc]=await Promise.all([this.api.accounts.list(true),this.api.folders.get(rule.target,false),this.api.folders.getFolderCapabilities(rule.target)]);
  if(!C.accountIds(rule).length||C.accountIds(rule).some(id=>!accounts.some(a=>a.id===id))||!C.usableFolder(target))throw new C.RuleError('unsafe_folder');
  if(tc.canAddMessages!==true)throw new C.RuleError('read_only');
  return {target};
 }
 makeRecord(m,rule,target,source=null,notify=false){
  const key=C.fingerprint(m);if(!key||!Number.isFinite(+new Date(m.date))||!Number.isSafeInteger(m.size))return null;
  return {key,headerMessageId:m.headerMessageId,date:+new Date(m.date),size:m.size,sourceAccount:m.folder?.accountId||'',source:source||(rule.scope==='account'?m.folder?.id:rule.source),target,ruleId:rule.id,notify:notify===true,
   unread:m.read!==true,rulesVersion:this.config.rulesVersion,stage:'pending',created:this.now()};
 }
 jobIdentity(message,record){
  const key=C.fingerprint(message);
  return !!key&&(key===record.key||(record.openedBefore===true&&message.headerMessageId===record.headerMessageId&&+new Date(message.date)===record.date));
 }
 ruleMode(rule){return rule?.readFilter||'default';}
 /* Årsmappar: målet blir <regelns mapp>/<årtal>, t.ex. Arkiv/2025. Mappen
    återanvänds om den finns och skapas annars en gång (högst LIMITS.yearFolders
    per session). Går det inte att skapa används regelns vanliga målmapp. */
 async resolveTarget(rule,message,{create=true}={}){
  const base=C.targetFor(rule,message);
  if(!rule?.yearFolders)return base;
  const year=C.yearFolderName(message);
  if(!year)return base;
  const key=base+'\0'+year;
  if(this.yearFolderIds.has(key))return this.yearFolderIds.get(key);
  let folderId='';
  try{
   const parent=await this.withTimeout(this.api.folders.get(base,true),5000);
   /* Målmappen är redan en årsmapp (t.ex. Arkiv/2025): lägg aldrig en årsmapp inuti den. */
   if(C.yearNameOf(parent?.name)){this.debug('arsmapp_hoppas_over: malmappen ar redan en arsmapp');return base;}
   const child=(parent?.subFolders||[]).find(f=>f&&f.id&&String(f.name||'')===year);
   if(child?.id)folderId=child.id;
   else if(create&&typeof this.api.folders?.create==='function'&&this.yearCreated<C.LIMITS.yearFolders){
    const made=await this.withTimeout(this.api.folders.create(base,year),8000);
    if(made?.id){folderId=made.id;this.yearCreated++;}
   }
  }catch{this.log('error',0,'arsmapp_kunde_inte_forberedas ar='+year);}
  if(!folderId){this.debug('arsmapp_saknas ar='+year+' anvander_ordinarie_mal');return base;}
  this.yearFolderIds.set(key,folderId);
  return folderId;
 }
 sameTarget(rule,message){
  if(!rule)return false;
  if(rule.yearFolders){
   const year=C.yearFolderName(message);
   return year?String(message?.folder?.name||'')===year:message?.folder?.id===rule.target;
  }
  return message?.folder?.id===C.targetFor(rule,message);
 }
 /* Inkorgen känns igen på specialUse/type och i andra hand på namnet, så att
    "nya mejl flyttas direkt" fungerar även när kontot inte märker ut mappen. */
 inboxFolder(folder){
  const uses=[...(folder?.specialUse||[]),folder?.type].map(x=>C.norm(String(x||'')));
  if(uses.includes('inbox'))return true;
  const name=C.norm(folder?.name||'');
  return name==='inkorg'||name==='inbox';
 }
 ruleAllows(rule,message,allowUnread=false){
  const rf=this.ruleMode(rule);
  if(rf==='unread')return message?.read!==true;
  if(rf==='read')return message?.read===true;
  if(rf==='both')return true;
  return message?.read===true||allowUnread||this.config.moveMode==='direct';
 }
 ruleDirect(rule,allowUnread=false){
  const rf=this.ruleMode(rule);
  if(rf==='both'||rf==='unread')return true;
  if(rf==='read')return false;
  return this.config.moveMode==='direct'||allowUnread;
 }
 firstMatchingRule(message,{allowUnread=false,inboxArrival=false}={}){
  return this.config.rules.find(r=>{
   if(this.trialActive(r))return false; /* provkörning flyttar ingenting */
   if(!C.match(r,message)||this.sameTarget(r,message))return false;
   const rf=this.ruleMode(r);
   if(inboxArrival){
    if(rf==='read')return message.read===true;
    if(rf==='unread')return message.read!==true;
    if(rf==='both')return true;
    return this.config.newInboxDirect||this.config.moveMode==='direct'||message.read===true;
   }
   return this.ruleAllows(r,message,allowUnread);
  })||null;
 }
 async newInboxMessages(messages){
  if(!this.enabled())return 0;
  this.invalidateFolders((messages||[]).map(m=>m?.folder?.id));
  const hasCustomRule=this.config.rules.some(r=>r.enabled&&['both','unread','read'].includes(r.readFilter));
  if(!this.config.newInboxDirect&&this.config.moveMode!=='direct'&&!hasCustomRule)return 0;
  this.sweeping++;let queued=0;
  try{
   for(const m of messages||[]){
    if(!this.enabled())break;
    const rule=this.firstMatchingRule(m,{allowUnread:true,inboxArrival:true});if(!rule)continue;
    const direct=this.ruleDirect(rule,true);
    if(await this.enqueue(m,{rule,target:await this.resolveTarget(rule,m),allowUnread:this.ruleAllows(rule,m,true),notify:direct}))queued++;
   }
   this.debug('nyinkommet inkorg antal='+(messages?.length||0)+' koade='+queued);return queued;
  }finally{this.sweeping--;if(!this.sweeping&&this.pending.size)this.hooks.kick?.();}
 }
 async readChanged(m,changed,old={}){
  if(changed.read===undefined)return false;
  this.invalidateFolders([m?.folder?.id]);
  if(this.pending.get(m.id)?.record.openedBefore)return false;
  if(changed.read===false){
   await this.dropId(m.id);
   if(!this.enabled())return false;
   const unreadRule=this.config.rules.find(r=>r.readFilter==='unread'&&!this.trialActive(r)&&C.match(r,m)&&m.folder?.id!==C.targetFor(r,m));
   if(unreadRule)return this.enqueue(m,{rule:unreadRule,target:await this.resolveTarget(unreadRule,m),allowUnread:true,notify:true});
   return false;
  }
  if(changed.read!==true||old.read===true||!this.enabled())return false;
  return this.enqueue(m);
 }
 async enqueue(message,forced=null){
  const candidateRule=forced?forced.rule:this.firstMatchingRule(message,{allowUnread:false});
  const allowUnread=forced?.allowUnread||['both','unread'].includes(candidateRule?.readFilter)||this.config.moveMode==='direct';
  if(!this.enabled()||!message||(message.read!==true&&!allowUnread)||(candidateRule?.readFilter==='unread'&&message.read===true)||(candidateRule?.readFilter==='read'&&message.read!==true)||!Number.isSafeInteger(message.id)||!message.folder?.id){this.debug('kö avvisad id='+(message?.id??'-')+' pausad='+(this.config.paused?'ja':'nej')+' stopp='+(this.fault||'nej')+' torrprov='+(this.config.dryRun?'ja':'nej')+' last='+(message?.read?'ja':'nej')+' tillat_olast='+(allowUnread?'ja':'nej'));return false;}
  this.stats.checks++;
  const rule=candidateRule;if(!rule){
   const domain=(C.email(message.author)||'').split('@')[1]||'okand';
   /* Säg varför: ett mejl som redan ligger i en regels målmapp (t.ex. när många
      mejl markeras lästa där) är inte samma sak som att ingen regel finns. */
   const placed=this.config.rules.find(r=>r.enabled&&this.sameTarget(r,message)&&C.match({...r,source:message.folder.id},message));
   const waiting=!placed&&this.config.rules.find(r=>C.match(r,message)&&!this.sameTarget(r,message));
   if(placed)this.debug('kö avvisad id='+message.id+' redan i malmappen for regel '+placed.id+' doman='+domain);
   else if(waiting&&this.trialActive(waiting))this.debug('kö avvisad id='+message.id+' regel '+waiting.id+' provkors doman='+domain);
   else if(waiting)this.debug('kö avvisad id='+message.id+' regel '+waiting.id+' matchar men lasläget tillater inte flytt nu doman='+domain);
   else this.debug('kö avvisad id='+message.id+' ingen regel matchar avsendar doman='+domain);
   return false;
  }
  const notify=forced?.notify===true||['both','unread'].includes(rule.readFilter);
  if(this.routeHeld(message.folder.id,C.targetFor(rule,message),message.folder.accountId)){this.debug('kö avvisad id='+message.id+' vagen ar sparrad (kalla '+message.folder.id+')');return false;}
  const target=forced?forced.target:await this.step('target_resolve',()=>this.resolveTarget(rule,message));
  if(!target||target===message.folder.id){this.debug('kö avvisad id='+message.id+' mejlet ligger redan i målmappen');return false;}
  this.rememberFolder(message.folder);
  if(this.routeHeld(message.folder.id,target,message.folder.accountId)){this.debug('kö avvisad id='+message.id+' vagen till malmappen ar sparrad');return false;}
  const record=this.makeRecord(message,rule,target,forced?message.folder.id:null,notify);
  if(record)record.fromSweep=forced?.fromSweep===true;
  if(!record){this.log('skipped',1);this.debug('kö avvisad id='+message.id+' saknar fingeravtryck (Message-ID/datum/storlek)');return false;}
  if(this.done.has(record.key)||this.records.has(record.key)||this.pending.has(message.id)){this.debug('kö avvisad id='+message.id+' redan hanterad eller köad');return false;}
  if(this.records.size>=C.LIMITS.queue){this.debug('kö full: meddelandet lämnas till nästa automatiska svep');return false;}
  const job={id:message.id,record,hiddenSince:forced?.fromSweep?this.now()-2000:null,persisted:false};
  this.records.set(record.key,record);this.pending.set(message.id,job);
  await this.persist();if(this.pending.get(message.id)!==job){this.debug('kö avvisad id='+message.id+' jobbet togs bort medan det sparades');return false;}
  job.persisted=true;this.stats.matched++;this.log('queued',1);this.change();this.hooks.kick?.();return true;
 }
 async dropId(id){
  const job=this.pending.get(id);if(!job||job.record.stage==='attempted')return;
  this.pending.delete(id);this.records.delete(job.record.key);this.stats.skipped++;await this.persist();this.change();
 }
 async clearPending(){
  this.epoch++;
  for(const [id,job] of this.pending){if(job.record.stage==='pending'){this.pending.delete(id);this.records.delete(job.record.key);}}
  for(const [key,r] of this.records)if(r.stage==='pending')this.records.delete(key);
  this.done=new Set([...this.records.values()].filter(r=>r.stage==='attempted').map(r=>r.key));
  await this.persist();this.change();
 }
 async clearBlocked(){
  if(this.inflight.size||this.busy||this.sweeping)throw new C.RuleError('operation_running');
  for(const [key,r] of this.records)if(r.stage==='attempted'){this.done.add(key);this.records.delete(key);}
  this.untrustedWork=undefined;this.trimDone();this.fault='';this.failure=null;this.faultHolds.clear();this.invalidateFolders();await this.persist();await this.saveHealth();this.change();if(this.pending.size)this.hooks.kick?.();
 }
 /* Automatisk omstart efter ett stopp. Rör aldrig en osäker flytt eller en
    trasig journal: de kräver fortfarande att användaren rensar spärren. */
 canAutoRestart(){
  return !!this.fault&&!['uncertain_move','invalid_storage'].includes(this.fault)&&this.untrustedWork===undefined&&
   !this.blocked()&&!this.inflight.size&&!this.busy&&!this.sweeping;
 }
 async autoRestart(){
  if(!this.canAutoRestart())return false;
  const code=this.fault;
  this.fault='';this.failure=null;this.displayFailures=0;this.displayRetryAt=0;this.displayWaitStart=0;this.displayWaits=new Map();this.displayOthersLogged=false;this.activeRule=null;this.ruleParks=new Map();this.ruleWaitReason=new Map();this.invalidateFolders();
  try{await this.saveHealth();}catch{return false;}
  this.log('debug',0,'motorn startades om automatiskt efter stopp ('+code+')');
  this.change();if(this.pending.size)this.hooks.kick?.();
  return true;
 }
 /* ── Självläkning ───────────────────────────────────────────────────────
    1. En kontroll som hängt sig (ett Thunderbird-anrop som aldrig svarar)
       släpps efter tre minuter. Epoken höjs, så den gamla kontrollen kan inte
       flytta något om den vaknar senare. En startad flytt rörs aldrig. */
 releaseStuck(now=this.now()){
  const limit=this.hooks.stuckMs??180000,since=Number(this.lastCheck)||now;
  if(!this.busy||this.inflight.size||now-since<limit)return false;
  this.tickToken=++this.tickSerial;this.epoch++;this.busy=false;
  for(const job of this.pending.values())if(job.record.stage==='pending'){job.hiddenSince=null;job.waitingWindow=false;}
  this.log('debug',0,'sjalvlakning: en kontroll hade hangt sig i '+Math.round((now-since)/1000)+' s och slapptes - ingen flytt hade startat');
  this.change();if(this.enabled()&&this.pending.size)this.hooks.kick?.();
  return true;
 }
 /* 2. Ett osäkert flyttförsök utreds i efterhand med mejlets Message-ID:
       – exakt ett mejl i målet och inget i källan  → flytten blev klar,
       – exakt ett mejl i källan och inget i målet  → flytten blev aldrig av,
       – allt annat (båda, inget, flera, fel)       → spärren ligger kvar.
       Först när varje försök är känt hävs spärren. Ett mejl som aldrig flyttades
       provas inte igen i denna session; nästa start eller svep tar det. */
 async healAttempted(){
  if(this.inflight.size||this.busy||this.sweeping||this.untrustedWork!==undefined)return null;
  if(['invalid_storage','storage_error'].includes(this.fault))return null;
  const active=new Set([...this.pending.values()].map(j=>j.record.key));
  const list=[...this.records.values()].filter(r=>r.stage==='attempted'&&!active.has(r.key));
  const probe=async(folderId,headerMessageId)=>{
   let page;
   try{page=await this.withTimeout(this.api.messages.query({folderId,headerMessageId}),8000);if(page?.id||!Array.isArray(page?.messages))return null;return page.messages;}
   catch{return null;}finally{if(page?.id)await this.withTimeout(this.api.messages.abortList(page.id),2000,()=>{}).catch(()=>{});}
  };
  let confirmed=0,notMoved=0,unresolved=0;
  for(const r of list){
   if(!r.source||!r.target||r.source===r.target){unresolved++;continue;}
   const dst=await probe(r.target,r.headerMessageId),src=await probe(r.source,r.headerMessageId);
   const same=(m,folderId,strict)=>m&&m.folder?.id===folderId&&m.headerMessageId===r.headerMessageId&&+new Date(m.date)===r.date&&(!strict||m.size===r.size);
   if(dst?.length===1&&src?.length===0&&same(dst[0],r.target,false)){
    this.records.delete(r.key);this.done.add(r.key);confirmed++;this.stats.moved++;this.log('moved',1);
   }else if(src?.length===1&&dst?.length===0&&same(src[0],r.source,true)){
    this.records.delete(r.key);this.done.add(r.key);notMoved++;
   }else unresolved++;
  }
  if(!list.length&&this.fault!=='uncertain_move')return {confirmed,notMoved,unresolved};
  this.trimDone();
  if(confirmed||notMoved)await this.persist({phase:'journal_confirmation',called:null});
  if(list.length)this.log('debug',0,'sjalvlakning: osakra flyttar kontrollerade bekraftade='+confirmed+' ej_flyttade='+notMoved+' oklara='+unresolved);
  if(!unresolved&&this.fault==='uncertain_move'&&!this.blocked()){
   this.fault='';this.failure=null;this.displayFailures=0;this.displayRetryAt=0;this.displayWaitStart=0;this.displayWaits=new Map();this.displayOthersLogged=false;this.activeRule=null;this.ruleParks=new Map();this.ruleWaitReason=new Map();this.invalidateFolders();
   await this.saveHealth();
   this.log('debug',0,'sjalvlakning: sparren for osaker flytt havdes automatiskt - alla forsok ar nu kanda');
   if(this.pending.size)this.hooks.kick?.();
  }
  this.invalidateFolders();this.change();
  return {confirmed,notMoved,unresolved};
 }
 async confirmMove(id,op,after=null){
  if(op.confirmed)return true;
  op.confirmed=true;
  const afterKey=after?C.fingerprint(after):'';if(afterKey){this.done.add(afterKey);this.trimDone();}
  this.records.delete(op.record.key);this.pending.delete(id);this.inflight.delete(id);
  this.stats.moved++;this.log('moved',1);this.invalidateFolders([op.record.source,op.record.target,after?.folder?.id].filter(Boolean));
  if(op.record.unread&&!op.record.openedBefore){
   /* Målmapp och Message-ID följer alltid med: öppnaren väntar in mejlet där i
      stället för att öppna ett id som redan lämnat källmappen (tom ruta). */
   Promise.resolve(this.hooks.notify?.(Number.isSafeInteger(after?.id)?after.id:null,op.record.ruleId,op.record.target||'',op.record.headerMessageId||'',op.record.source||'',op.record.date,op.record.fromSweep===true)).catch(()=>this.log('error',0,'oppna_mejl_misslyckades'));
  }
  /* Flytta först, visa sedan: alla mejl som regeln flyttat (lästa som olästa)
     visas i SortBros läsfönster, ett i taget. Anropet görs direkt så att nästa
     kontroll ser att ett fönster är på väg. */
  const rule=this.config.rules.find(r=>r.id===op.record.ruleId);
  if(rule?.readAfterMove===true&&!this.config.dryRun){
   try{Promise.resolve(this.hooks.readAfter?.({ruleId:op.record.ruleId,targetFolderId:after?.folder?.id||op.record.target||'',sourceFolderId:op.record.source||'',headerMessageId:op.record.headerMessageId||'',date:op.record.date})).catch(()=>this.log('error',0,'lasfonster_efter_flytt_misslyckades'));}
   catch{this.log('error',0,'lasfonster_efter_flytt_misslyckades');}
  }
  /* 1.0.74: mejlet var öppet när det flyttades – öppna det igen i målmappen.
     Regler med "flytta först, visa sedan" visar det redan i läsfönstret. */
  if(op.reopen&&rule?.readAfterMove!==true&&!this.config.dryRun){
   try{Promise.resolve(this.hooks.reopenShown?.({location:op.reopen.location,messageId:Number.isSafeInteger(after?.id)?after.id:null,targetFolderId:after?.folder?.id||op.record.target||'',sourceFolderId:op.record.source||'',headerMessageId:op.record.headerMessageId||'',date:op.record.date})).catch(()=>this.log('error',0,'oppna_igen_efter_flytt_misslyckades'));}
   catch{this.log('error',0,'oppna_igen_efter_flytt_misslyckades');}
  }
  op.resolve(true);await this.persist({phase:'journal_confirmation',called:true});this.change();return true;
 }
 async verifyMoved(job,op){
  if(op.confirmed)return true;
  const probe=async folderId=>{
   let page;
   try{page=await this.withTimeout(this.api.messages.query({folderId,headerMessageId:job.record.headerMessageId}),5000);if(page?.id||!Array.isArray(page?.messages))return null;return page.messages;}
   catch{return null;}finally{if(page?.id)await this.withTimeout(this.api.messages.abortList(page.id),2000,()=>{}).catch(()=>{});}
  };
  const target=await probe(job.record.target),source=await probe(job.record.source);
  if(target?.length===1&&source?.length===0&&target[0].folder?.id===job.record.target&&target[0].headerMessageId===job.record.headerMessageId&&+new Date(target[0].date)===job.record.date)return this.confirmMove(job.id,op,target[0]);
  return false;
 }
 async restore(rows){
  if(rows===undefined)return;
  if(!Array.isArray(rows)){this.untrustedWork=structuredClone(rows);this.stop('invalid_storage',{phase:'restore_attempted',called:null,reason:'invalid_storage'});return;}
  if(rows.length>C.LIMITS.queue||rows.some(r=>r?.stage==='attempted'&&(typeof r.headerMessageId!=='string'||!r.headerMessageId||r.headerMessageId.length>4096||!Number.isFinite(r.date)||!Number.isSafeInteger(r.size)||typeof r.source!=='string'||typeof r.target!=='string'||typeof r.ruleId!=='string'||!Number.isFinite(r.created)||r.key!==JSON.stringify([r.headerMessageId,r.date,r.size])))){this.untrustedWork=structuredClone(rows);this.stop('invalid_storage',{phase:'restore_attempted',called:null,reason:'invalid_storage'});return;}
  for(const raw of rows.slice(0,C.LIMITS.queue)){
   if(!raw||typeof raw.key!=='string'||typeof raw.headerMessageId!=='string'||raw.headerMessageId.length>4096||!raw.headerMessageId||
     !Number.isFinite(raw.date)||!Number.isSafeInteger(raw.size)||typeof raw.source!=='string'||typeof raw.target!=='string'||
     !['pending','attempted'].includes(raw.stage)||typeof raw.ruleId!=='string'||!Number.isFinite(raw.created))continue;
   const r={key:raw.key,headerMessageId:raw.headerMessageId,date:raw.date,size:raw.size,source:raw.source,target:raw.target,
    sourceAccount:typeof raw.sourceAccount==='string'?raw.sourceAccount:'',ruleId:raw.ruleId,rulesVersion:raw.rulesVersion,stage:raw.stage,created:raw.created,unread:raw.unread===true||raw.notify===true,openedBefore:raw.openedBefore===true,fromSweep:raw.fromSweep===true};
   if(r.key!==JSON.stringify([r.headerMessageId,r.date,r.size]))continue;
   if(r.stage==='attempted'){this.records.set(r.key,r);continue;}
   if(r.rulesVersion!==this.config.rulesVersion||this.now()-r.created>7*86400000)continue;
   const notify=raw.notify===true;
   let page;
   try{
    page=await this.withTimeout(this.api.messages.query({folderId:r.source,headerMessageId:r.headerMessageId}),4000);
    const found=page.messages||[];
    if(page.id){await this.withTimeout(this.api.messages.abortList(page.id),2000,()=>{}).catch(()=>{});continue;}
    // Ett enda entydigt resultat krävs; återanvänd aldrig det gamla sessions-id:t.
    if(found.length!==1)continue;
    const m=found[0],rule=this.config.rules.find(x=>x.id===r.ruleId&&x.enabled),first=C.firstMatch(this.config.rules,m);
    if(first&&first.id!==r.ruleId)continue;
    if(r.openedBefore&&(!r.unread||rule?.openTiming!=='before'))continue;
    const rf=this.ruleMode(rule),allowUnread=notify||['both','unread'].includes(rf)||this.config.moveMode==='direct';
    const expected=rule?await this.resolveTarget(rule,m,{create:false}):'';
    if((!allowUnread&&m.read!==true)||(rf==='unread'&&m.read===true&&!r.openedBefore)||m.folder?.id!==r.source||!this.jobIdentity(m,r)||!rule||!C.match(rule,m,false,true)||expected!==r.target)continue;
    r.notify=notify;this.records.set(r.key,r);this.pending.set(m.id,{id:m.id,record:r,persisted:true,hiddenSince:null});
   }catch(error){this.log('error',0,'ko_aterstallning_misslyckades reason='+H.reason(error)+' - jobbet slapptes, mejlet ligger kvar i kallmappen');}
  }
  if(this.blocked()&&!['uncertain_move','storage_error','invalid_storage'].includes(this.fault))this.stop('uncertain_move',{phase:'restore_attempted',called:null,reason:'not_confirmed'});
  await this.persist();this.log('restored',this.pending.size);this.change();if(this.pending.size)this.hooks.kick?.();
 }
 /* Regelns kontomappar. Målmapparna (grundmål och fördelningar) utesluts för
    svep; diagnosen tar med dem för att kunna förklara var mejlen ligger. */
 async ruleFolders(rule,{excludeTargets=true,isolateMissing=false}={}){
  const accounts=await this.step('accounts_read',()=>this.withTimeout(this.api.accounts.list(true),5000));
  const remember=f=>{if(!f)return;this.rememberFolder(f);for(const child of f.subFolders||[])remember(child);};
  for(const a of accounts){remember(a.rootFolder);for(const f of a.folders||[])remember(f);}
  let selected;
  if(rule.scope==='account'){
   selected=[];
   for(const id of C.accountIds(rule)){
    if(excludeTargets&&this.faultHolds.has('account:'+id))continue;
    const account=accounts.find(a=>a.id===id);
    if(account){selected.push(account);continue;}
    const error=Object.assign(new C.RuleError('unsafe_folder'),{phase:'accounts_validate',reason:'missing_account',accountId:id});
    if(isolateMissing&&await this.isolate(error,{ruleId:rule.id,source:rule.source,target:rule.target}))continue;
    throw error;
   }
  }
  else{const src=await this.step('source_read',async()=>this.rememberFolder(await this.withTimeout(this.api.folders.get(rule.source,false),5000)),{folderId:rule.source});selected=[accounts.find(a=>a.id===src?.accountId)];}
  // Missing selected accounts are an error, never permission to scan a substitute.
  if(selected.some(a=>!a))throw new C.RuleError('unsafe_folder');
  const excluded=excludeTargets?new Set([rule.target,...(rule.branches||[]).map(b=>b.target)]):new Set();
  const folders=[],seen=new Set();
  const walk=f=>{if(!f||seen.has(f.id))return;seen.add(f.id);if(C.usableFolder(f)&&!excluded.has(f.id))folders.push(f);for(const c of f.subFolders||[])walk(c);};
  for(const account of selected){walk(account.rootFolder);for(const f of account.folders||[])walk(f);}
  return {account:selected[0],accounts:selected,excluded,folders};
 }
 /* Läsbar diagnos: varför flyttas inte mejlen? Rör ingenting – köar inte, skapar
    inga mappar och ändrar ingen status. Kan köras i testläge och vid paus. */
 async diagnose(rule){
  const out={ruleId:rule.id,ruleName:rule.name,readFilter:this.ruleMode(rule),yearFolders:rule.yearFolders===true,
   folders:0,scanned:0,searchedFolders:0,skippedFolders:0,emptyFolders:0,matched:0,wouldMove:0,waitingUnread:0,
   alreadyInTarget:0,alreadyQueued:0,unmatched:0,anyMatched:0,examples:[],near:[],conditions:[],engineEnabled:this.enabled(),dryRun:this.config.dryRun,
   moveMode:this.config.moveMode,paused:this.config.paused,fault:this.fault};
  const {folders}=await this.ruleFolders(rule,{excludeTargets:false});
  out.folders=folders.length;
  const example=(m,reason)=>{if(out.examples.length<C.LIMITS.examples)out.examples.push({reason,subject:(m.subject||'').slice(0,120),domain:C.email(m.author).split('@')[1]||''});};
  /* När inget matchar är det mest användbara att visa vad som faktiskt ligger i mapparna.
     Inkorgen först, eftersom det är där användaren tittar. */
  /* Varje villkor testas för sig: då syns det direkt om ett enskilt villkor aldrig kan stämma. */
  const conds=(rule.conditions||[]).slice(0,8);
  const condHits=new Array(conds.length).fill(0);
  const hitsFor=m=>{for(let i=0;i<conds.length;i++)if(C.match({...rule,enabled:true,conditions:[conds[i]],match:'all'},m,false,true))condHits[i]++;};
  /* Räknar även hur många mejl som skulle matcha om villkoren var ELLER i stället för OCH. */
  const anyRule=(conds.length>1&&rule.match!=='any')?{...rule,match:'any',conditions:conds}:null;
  const nearInbox=[],nearOther=[];
  const near=(m,isInbox)=>{const bucket=isInbox?nearInbox:nearOther;if(bucket.length<C.LIMITS.examples)bucket.push({subject:(m.subject||'').slice(0,120),domain:C.email(m.author).split('@')[1]||'',inbox:isInbox});};
  for(const folder of folders){
   const isInbox=this.inboxFolder(folder);
   const info=await this.folderInfo(folder.id);
   if(info&&info.total===0){out.emptyFolders++;continue;}
   let page=null;
   try{
    page=await this.withTimeout(this.api.messages.query({folderId:folder.id}),this.hooks.queryTimeout??10000);
    out.searchedFolders++;
    for(;;){
     for(const m of page.messages||[]){
      if(out.scanned>=C.LIMITS.diagnose)break;
      out.scanned++;
      hitsFor(m);
      if(anyRule&&C.match(anyRule,m,false,true))out.anyMatched++;
      if(!C.match(rule,m,false,true)){out.unmatched++;near(m,isInbox);continue;}
      out.matched++;
      const fk=C.fingerprint(m);
      if(!fk||this.done.has(fk)||this.records.has(fk)||this.pending.has(m.id)){out.alreadyQueued++;example(m,'queued');continue;}
      const target=await this.resolveTarget(rule,m,{create:false});
      if(!target||target===m.folder.id){out.alreadyInTarget++;example(m,'target');continue;}
      if(!this.ruleAllows(rule,m,false)){out.waitingUnread++;example(m,'unread');continue;}
      out.wouldMove++;example(m,'move');
     }
     if(!page.id||out.scanned>=C.LIMITS.diagnose)break;
     page=await this.step('folder_query',()=>this.withTimeout(this.api.messages.continueList(page.id),this.hooks.queryTimeout??10000),{folderId:folder.id,accountId:folder.accountId});
    }
   }catch(error){
    out.skippedFolders++;this.log('error',0,'diagnos_query_failed');
   }finally{if(page?.id)await this.withTimeout(this.api.messages.abortList(page.id),2000,()=>{}).catch(()=>{});}
  }
  out.near=[...nearInbox,...nearOther].slice(0,C.LIMITS.examples);
  out.conditions=conds.map((c,i)=>({field:c.field,op:c.op,value:String(c.value??'').slice(0,40),hits:condHits[i]}));
  out.matchMode=rule.match==='any'?'any':'all';
  if(out.matchMode==='any')out.anyMatched=out.matched;
  this.debug('diagnos regel '+rule.id+': mappar='+out.folders+' skannade='+out.scanned+' matchade='+out.matched+' med_eller='+out.anyMatched+' utan_traff='+out.unmatched+' flyttbara='+out.wouldMove+' olasta='+out.waitingUnread+' i_mal='+out.alreadyInTarget+' klara='+out.alreadyQueued);
  return out;
 }
 async sweepRule(rule,options={}){
  try{return await this.sweepRuleChecked(rule,options);}
  catch(error){if(await this.isolate(error,{ruleId:rule?.id||'',source:rule?.source||'',target:rule?.target||''}))return {...ZERO_SWEEP,isolated:true};throw error;}
 }
 async sweepRuleChecked(rule,{includeInboxUnread=false,force=false}={}){
  if(!this.enabled())throw new C.RuleError('paused');
  if(!rule||!rule.enabled)throw new C.RuleError('disabled');
  if(this.sweeping===0){this.sweepCancel=false;this.slowNoted=false;}
  if(!this.sweepProgress||this.sweepProgress.top!=='all')this.sweepProgress={top:'one',rule:1,rules:1,ruleName:rule.name||'',folder:0,folders:0,shownAt:0,started:this.now()};
  else{this.sweepProgress.ruleName=rule.name||'';this.sweepProgress.folder=0;this.sweepProgress.folders=0;}
  this.sweeping++;
  try{
   const trial=this.trialActive(rule);
   const rf=this.ruleMode(rule);
   const direct=rf==='both'||rf==='unread'||(rf==='default'&&this.config.moveMode==='direct');
   if(this.routeHeld(rule.scope==='account'?'':rule.source,rule.target))return {...ZERO_SWEEP,isolated:true};
   const {excluded,folders}=await this.ruleFolders(rule,{isolateMissing:true});
   let scanned=0,queued=0,deferred=0,searchedFolders=0,skippedFolders=0,emptyFolders=0,cachedFolders=0,matched=0,inTarget=0,handled=0;
   let wouldQueue=0,trialNew=0;
   /* 1.0.73: inget får försvinna tyst. Spärrade vägar och avvisade mejl räknas
      och syns i svepraden, med vilken spärr det gäller. */
   let held=0,rejected=0,heldFolders=0;const heldKeys=new Set();
   const holdKeys=(source,target,accountId)=>{
    const sa=accountId||this.folderAccounts.get(source),ta=this.folderAccounts.get(target);
    for(const k of ['folder:'+source,'folder:'+target,sa?'account:'+sa:'',ta?'account:'+ta:''])if(k&&this.faultHolds.has(k))heldKeys.add(k);
   };
   let folderIndex=0,lastQueryMs=0;
   for(const folder of folders){
    if(this.sweepStopped())break;
    folderIndex++;
    if(this.sweepProgress){this.sweepProgress.folder=folderIndex;this.sweepProgress.folders=folders.length;if(this.now()-(this.sweepProgress.shownAt||0)>=1000){this.sweepProgress.shownAt=this.now();this.change();}}
    if(this.routeHeld(folder.id,rule.target,folder.accountId)){heldFolders++;holdKeys(folder.id,rule.target,folder.accountId);continue;}
    const isInbox=this.inboxFolder(folder);
    const folderDirect=rf==='read'?false:rf==='both'||rf==='unread'?true:(direct||(includeInboxUnread&&this.config.newInboxDirect&&isInbox));
    // Mapp-cachen: hoppa över tomma mappar och mappar som är oförändrade sedan
    // förra svepet utan träffar. Invalideras vid nya mejl, lässtatus, flytt och
    // regeländring, så inget kan missas.
    const info=await this.folderInfo(folder.id);
    /* 1.0.65: cachen gäller per regel. Förr delade alla regler samma post, så
       när första regeln hade läst Inkorgen hoppade alla andra regler över den –
       deras mejl hittades aldrig av svepet. */
    const cached=force?null:this.folderCache.get(folder.id)?.byRule?.get(rule.id);
    const remember=entry=>{entry.at=this.now();const f=this.folderCache.get(folder.id);const byRule=f?.byRule instanceof Map?f.byRule:new Map();byRule.set(rule.id,entry);this.folderCache.set(folder.id,{byRule});};
    if(info&&info.total===0){
     emptyFolders++;this.cacheStats.empty++;
     remember({total:0,unread:info.unread??0,scanned:true,rulesVersion:this.config.rulesVersion});
     continue;
    }
    /* 1.0.66: en cachepost gäller högst tre timmar. Två mejl som byter plats ger
       samma antal – efter tre timmar läses mappen ändå om. */
    if(info&&cached&&cached.scanned&&cached.rulesVersion===this.config.rulesVersion&&cached.total===info.total&&cached.unread===info.unread&&this.now()-(cached.at||0)<this.cacheTtlMs()){
     cachedFolders++;this.cacheStats.hits++;continue;
    }
    this.cacheStats.misses++;
    // Manifest V2 använder `unread: false` för lästa mejl. `read: true`
    // är MV3-syntax och gör att Thunderbird 140 avvisar hela frågan.
    const q={folderId:folder.id};
    if(rf==='unread')q.unread=true;
    else if(!folderDirect)q.unread=false;
    const deferredBefore=deferred;
    let page=null,finished=false;const queryStart=Date.now(),limit=this.queryTimeoutFor(folder.id);
    try{
     page=await this.step('folder_query',()=>this.withTimeout(this.api.messages.query(q),limit),{folderId:folder.id,accountId:folder.accountId});searchedFolders++;
     lastQueryMs=Date.now()-queryStart;
     if(this.slowFolders.has(folder.id)&&lastQueryMs<(this.hooks.queryTimeout??10000)/2)this.slowFolders.delete(folder.id);
     for(;;){
      for(const m of page.messages||[]){
       if(this.sweepStopped())break;
       scanned++;
       if(!m.folder?.id||excluded.has(m.folder.id))continue;
       if(rf==='unread'&&m.read===true)continue;
       if(!folderDirect&&m.read!==true)continue;
       if(!C.match(rule,m,false,true))continue;
       matched++;
       /* Redan i målmappen eller i sin årsmapp: räkna som klar utan att ens slå upp målet. */
       if(this.sameTarget(rule,m)){inTarget++;continue;}
       /* Provkörning får inte skapa årsmappar: ett test ska inte lämna spår. */
       const target=await this.step('target_resolve',async()=>trial?(await this.resolveTarget(rule,m,{create:false}))||C.targetFor(rule,m):await this.resolveTarget(rule,m));
       if(!target){rejected++;continue;}
       if(target===m.folder.id){inTarget++;continue;}
       /* Provkörning: räkna mejlet och gå vidare. Inget köas eller flyttas. */
       if(trial){wouldQueue++;trialNew+=this.noteTrial(rule,m);continue;}
       const fk=C.fingerprint(m);
       if(!fk||this.done.has(fk)||this.records.has(fk)||this.pending.has(m.id)){handled++;continue;}
       if(this.records.size>=C.LIMITS.queue){
        if(this.hooks.ackTimeout===undefined&&!this.config.dryRun&&this.enabled()){
         this.hooks.kick?.();
         const waitStart=Date.now();
         while(this.records.size>=C.LIMITS.queue&&this.enabled()&&Date.now()-waitStart<15000){
          // Window jobs cannot drain until the user closes them (or this sweep
          // ends). Defer overflow rather than busy-waiting 15 seconds per mail.
          if(this.pending.size&&[...this.pending.values()].every(j=>j.waitingWindow))break;
          if(!this.busy)await this.tick();
          await new Promise(r=>setTimeout(r,40));
         }
        }
        if(this.records.size>=C.LIMITS.queue){deferred++;continue;}
       }
       if(this.routeHeld(m.folder.id,target,m.folder.accountId)){held++;holdKeys(m.folder.id,target,m.folder.accountId);continue;}
       wouldQueue++;
       const accepted=await this.enqueue(m,{rule,target,allowUnread:folderDirect,notify:folderDirect&&(m.read!==true||rf==='both'),fromSweep:true});
       if(!accepted)rejected++;
       if(accepted){
        queued++;
        if(this.hooks.ackTimeout===undefined&&!this.config.dryRun){
         if(!this.busy)this.tick().catch(()=>{});
         await new Promise(r=>setTimeout(r,0));
        }
       }
      }
      if(!page.id||this.sweepStopped())break;
      page=await this.withTimeout(this.api.messages.continueList(page.id),limit);
     }
     finished=true;
    }catch(error){
     // Only a failed folder query is safe to isolate here. Storage, target
     // resolution and unknown errors must propagate to the global stop.
     /* 1.0.75: en stor mapp som inte hann svara är inte trasig. Den hoppas
        över i det här svepet och provas igen nästa gång – ingen spärr, för en
        spärr stoppade även flyttar TILL mappen i flera dagar. */
     if(error.phase==='folder_query'&&H.reason(error)==='timeout'){
      skippedFolders++;lastQueryMs=limit;
      const already=this.slowFolders.has(folder.id);this.slowFolders.set(folder.id,this.now());
      if(this.slowFolders.size>200)this.slowFolders.delete(this.slowFolders.keys().next().value);
      this.debug('svep regel '+rule.id+': mappen '+folder.id+' svarade inte i tid ('+Math.round(limit/1000)+' s) - hoppas over i detta svep, provas igen nasta svep'+(already?'':' med '+Math.round(this.queryTimeoutFor(folder.id)/1000)+' s')+' (ingen sparr)');
     }else{
      if(error.phase!=='folder_query'||!await this.isolate(error,{ruleId:rule.id,source:folder.id,target:rule.target}))throw error;
      skippedFolders++;
     }
    }finally{
     if(page?.id)await this.withTimeout(this.api.messages.abortList(page.id),2000,()=>{}).catch(()=>{});
     // Queue overflow must be revisited even if message counts stay unchanged
     // (for example in test mode). It is batching, not a permanent count limit.
     if(info)remember({total:info.total,unread:info.unread,scanned:finished===true&&deferred===deferredBefore,rulesVersion:this.config.rulesVersion});
    }
    const gap=this.sweepGap(lastQueryMs);
    if(gap>this.folderGap()&&!this.slowNoted){this.slowNoted=true;this.debug('Thunderbird svarar langsamt ('+Math.round(lastQueryMs/100)/10+' s) - svepet tar langre pauser mellan mapparna');}
    if(gap&&!this.sweepStopped())await new Promise(r=>setTimeout(r,gap));
   }
   if(this.sweepCancel){this.debug('svep regel '+rule.id+' ('+rule.name+'): avbrutet efter '+searchedFolders+' av '+folders.length+' mappar');this.log('catchup',queued);this.change();return {...ZERO_SWEEP,cancelled:true,scanned,queued,searchedFolders,emptyFolders,cachedFolders,skippedFolders,matched,inTarget,handled};}
   if(folders.length&&searchedFolders===0&&emptyFolders+cachedFolders+skippedFolders===0)throw new C.RuleError('sweep_error');
   if(trial){
    const trialTotal=this.trialCount(rule.id);
    this.log('simulated',trialNew);
    this.debug('provkorning regel '+rule.id+': nya='+trialNew+' totalt='+trialTotal+' skulle_flyttats='+wouldQueue);
    this.change();
    return {scanned,queued:0,deferred,searchedFolders,skippedFolders,emptyFolders,cachedFolders,matched,inTarget,handled,wouldQueue,trial:true,trialNew,trialTotal};
   }
   this.debug('svep regel '+rule.id+' ('+rule.name+'): mappar='+folders.length+' lyckade='+searchedFolders+' hoppade='+skippedFolders+' tomma='+emptyFolders+' cachade='+cachedFolders+' skannade='+scanned+' matchade='+matched+' i_mal='+inTarget+' klara='+handled+' koade='+queued+' nasta_batch='+deferred+' sparrade='+held+' avvisade='+rejected+(heldFolders?' sparrade_mappar='+heldFolders:'')+' lage='+(this.config.dryRun?'torrprov':'flytt')+(direct?' direkt':' last')+(force?' tvingad':''));
   if(held||heldFolders)this.debug('svep regel '+rule.id+': '+held+' mejl och '+heldFolders+' mappar vantar pa en sparr ('+[...heldKeys].slice(0,4).join(', ')+') - inget flyttas dit forran sparren havs (automatiskt eller Las upp under Aktivitet)');
   this.log('catchup',queued);this.change();
   return {holdBlocked:held,rejected,heldFolders,scanned,queued,deferred,searchedFolders,skippedFolders,emptyFolders,cachedFolders,matched,inTarget,handled,wouldQueue};
  }finally{this.sweeping=Math.max(0,this.sweeping-1);if(this.sweeping===0){this.sweepProgress=null;this.sweepCancel=false;this.change();}if(this.pending.size)this.hooks.kick?.();}
 }
 async sweepAll({force=false}={}){
  if(this.sweeping>0){if(this.pending.size)this.hooks.kick?.();return {...ZERO_SWEEP};}
  this.lastSweep=this.now();
  let scanned=0,queued=0,deferred=0,searchedFolders=0,skippedFolders=0,emptyFolders=0,cachedFolders=0,matched=0,inTarget=0,handled=0;
  const trialRules=[];
  const list=this.config.rules.filter(r=>r.enabled);
  this.sweepCancel=false;this.slowNoted=false;
  this.sweepProgress={top:'all',rule:0,rules:list.length,ruleName:'',folder:0,folders:0,shownAt:0,started:this.now()};
  let cancelled=false;
  try{
  for(const [index,rule] of list.entries()){
   if(this.trialActive(rule))trialRules.push(rule.id);
   if(!this.enabled())break;
   if(this.sweepCancel){cancelled=true;break;}
   this.sweepProgress.rule=index+1;
   /* sweeping hålls uppe mellan reglerna så att avbrottet gäller hela svepet. */
   this.sweeping++;
   try{const r=await this.sweepRule(rule,{includeInboxUnread:true,force});
    if(r.cancelled)cancelled=true;
    /* Persist trial counters after a completed sweep. */
    try{this.hooks.ruleDone?.(rule,r);}catch{}
    scanned+=r.scanned;queued+=r.queued;deferred+=r.deferred||0;searchedFolders+=r.searchedFolders||0;skippedFolders+=r.skippedFolders||0;emptyFolders+=r.emptyFolders||0;cachedFolders+=r.cachedFolders||0;matched+=r.matched||0;inTarget+=r.inTarget||0;handled+=r.handled||0;}
   catch(error){if(!this.fault)this.stop('sweep_error',{phase:error.phase||'unknown',reason:H.reason(error),called:false,ruleId:rule.id});throw new C.RuleError('sweep_error');}
   finally{this.sweeping=Math.max(0,this.sweeping-1);}
   if(cancelled)break;
  }
  }finally{if(this.sweeping===0){this.sweepProgress=null;this.sweepCancel=false;this.change();}}
  return {scanned,queued,deferred,searchedFolders,skippedFolders,emptyFolders,cachedFolders,matched,inTarget,handled,trialRules,...(cancelled?{cancelled:true}:{})};
 }
 async catchUp(ruleId){
  return this.sweepRule(this.config.rules.find(r=>r.id===ruleId),{includeInboxUnread:false});
 }
 async onMoved(original,moved){
  for(const before of original?.messages||[]){
   const op=this.inflight.get(before.id);
   if(op){
    const list=moved?.messages||[];
    const after=!moved?.id&&list.length===1?list[0]:list.find(m=>m.folder?.id===op.record.target&&(!m.headerMessageId||m.headerMessageId===op.record.headerMessageId));
    const folderOk=after?.folder?.id===op.record.target;
    const headerOk=!after?.headerMessageId||!op.record.headerMessageId||after.headerMessageId===op.record.headerMessageId;
    if(after&&folderOk&&headerOk){
     await this.confirmMove(before.id,op,after);
    }else{
     this.debug('onMoved avvikelse id='+before.id+' target='+(after?.folder?.id||'okand'));
     op.resolve(false);
    }
   }else{await this.dropId(before.id);}
  }
 }
 async tick(){
  if(this.busy||!this.enabled()||!this.pending.size)return;
  /* Viloperiod (1.0.64): alla regler vilar. Bara ett mejl vars läsfönster du
     själv just stängde får flyttas. */
  const rest=this.restState();
  if(rest.resting!==!!this.restLogged){
   this.restLogged=rest.resting;
   this.log('debug',0,rest.resting?'viloperiod: alla regler vilar till '+new Date(rest.until).toString().slice(0,21)+' - inget flyttas':'viloperiod slut - sorteringen fortsatter');
   this.change();
  }
  if(rest.resting&&![...this.pending.values()].some(j=>j.userClosed))return;
  /* Ett mejl i taget: efter en flytt får Thunderbird en kort paus innan nästa
     kontroll får flytta. Kommer en kontroll för tidigt skjuts den upp. */
  const gap=this.moveGap(),since=this.now()-this.lastMoveAt;
  if(gap&&this.lastMoveAt&&since>=0&&since<gap){this.hooks.kick?.(gap-since);return;}
  /* Varje kontroll får en egen biljett. Släpper vakten en kontroll som hängt
     sig får den gamla inte nollställa "upptagen" för en ny kontroll. */
  const token=this.tickToken=++this.tickSerial;
  this.busy=true;const epoch=this.epoch;this.lastCheck=this.now();let moved=false;
  try{
   const jobs=[...this.pending.values()];
   const allDirect=this.config.moveMode==='direct'||jobs.every(j=>{
    const rule=this.config.rules.find(r=>r.id===j.record.ruleId);
    return j.record.notify===true||['both','unread'].includes(this.ruleMode(rule));
   });
   /* null = okänt visningsläge: jobb som väntar på stängd visning får vänta,
      direktjobb påverkas inte. */
   let shown=allDirect?new Set():null;
   /* Direktjobb behöver ingen visningskontroll, så en gammal uppskjutning nollställs.
      Väntar något Före-mejl gäller väntetiden fortfarande – annars började
      uppskjutningen om från 5 s vid varje kontroll. */
   const anyBefore=jobs.some(j=>this.beforeRule(this.config.rules.find(r=>r.id===j.record.ruleId),j.record));
   if(allDirect&&!anyBefore&&this.displayFailures){this.displayFailures=0;this.displayRetryAt=0;this.displayWarned=false;this.displayWaitStart=0;this.displayWaits=new Map();this.displayOthersLogged=false;}
   if(!allDirect&&this.now()>=this.displayRetryAt){
    try{shown=await this.displayed();}
    catch(error){if(error?.phase!=='display_check')throw error;if(!this.deferDisplay(error))return;}
   }
   if(!this.enabled()||epoch!==this.epoch)return;
   /* Samma rad om och om igen säger inget nytt och trycker ut viktiga rader ur
      loggen. Skriv den bara när läget ändras, eller en gång i minuten. */
   const note='tick pending='+this.pending.size+' direct='+(allDirect?'ja':'blandat')+' displayed='+(shown?shown.size:'okant');
   if(note!==this.lastTickNote||this.now()-(this.lastTickNoteAt||0)>=60000){this.lastTickNote=note;this.lastTickNoteAt=this.now();this.debug(note);}
   const batchState=jobs.length>1&&shown?{shown,shownAt:this.now(),pairs:new Map()}:null;
   if(rest.resting)jobs.splice(0,jobs.length,...jobs.filter(j=>j.userClosed));
   let active=rest.resting?(jobs[0]?.record.ruleId||''):this.pickRule(jobs);
   for(const job of jobs){
    if(!this.enabled()||epoch!==this.epoch)break;
    if(!job.persisted||job.record.stage!=='pending')continue;
    /* En regel i taget: bara regeln som har turen, plus väntande regler som
       provas för att se om orsaken är borta. */
    if(job.record.rulesVersion!==this.config.rulesVersion){await this.dropId(job.id);continue;}
    /* Spärrad väg (mappfel): jobbet släpps som förut och tar ingen tur. */
    if(this.routeHeld(job.record.source,job.record.target,job.record.sourceAccount)){await this.dropId(job.id);continue;}
    const ruleId=job.record.ruleId,parkedRule=this.ruleParks.has(ruleId);
    if(ruleId!==active&&!parkedRule)continue;
    if(job.retryAt&&this.now()<job.retryAt){this.noteRuleWait(ruleId,'slow');continue;}
    if(job.record.rulesVersion!==this.config.rulesVersion){await this.dropId(job.id);continue;}
    const rule=this.config.rules.find(r=>r.id===job.record.ruleId);
    const direct=allDirect||job.record.notify===true||['both','unread'].includes(this.ruleMode(rule));
    if(!direct&&!shown){this.noteRuleWait(ruleId,'display');continue;}
    /* 1.0.74: ett öppet mejl får gå vidare till process(), som släpper fliken
       först när mejlet bevisligen ska flyttas. */
    const canRelease=!direct&&this.config.reopenShown!==false&&!!this.hooks.releaseShown&&!this.beforeRule(rule,job.record);
    const showing=!direct&&!job.reopen&&shown.has(job.id);
    if(showing&&!canRelease){job.hiddenSince=null;this.noteRuleWait(ruleId,'shown');continue;}
    if(!direct&&!showing&&!job.reopen&&job.hiddenSince===null){job.hiddenSince=this.now();continue;}
    if(!direct&&!showing&&!job.reopen&&this.now()-job.hiddenSince<2000)continue;
    const callsBefore=this.moveCalls;
    /* Svarade mejlet inte i tid är Thunderbird upptaget: avsluta kontrollen. */
    const outcome=await this.process(job,epoch,batchState);
    if(outcome==='display_wait'||outcome==='display_deferred')this.noteRuleWait(ruleId,'display');
    else if(outcome==='read_deferred'||job.retryAt&&this.now()<job.retryAt)this.noteRuleWait(ruleId,'slow');
    else if(outcome==='shown')this.noteRuleWait(ruleId,'shown');
    else if(job.waitingWindow)this.noteRuleWait(ruleId,'window');
    if(outcome==='read_deferred'||outcome==='display_deferred')break;
    /* Släpptes jobbet utan flytt (t.ex. spärrad väg) kan regeln ha slut på mejl:
       då går turen vidare redan i den här kontrollen. */
    if(this.moveCalls===callsBefore&&this.pending.get(job.id)!==job)active=this.pickRule([...this.pending.values()]);
    /* Högst en flytt per kontroll. Nästa mejl tas i nästa kontroll, efter pausen. */
    if(this.moveCalls!==callsBefore){
     moved=true;
     if(parkedRule)this.unparkRule(ruleId,'mejlet gick att flytta');
     else if(this.activeRule?.id===ruleId)this.activeRule.progressAt=this.now();
     break;
    }
   }
   /* Har regeln med turen stått still i 3 minuter får den vänta. */
   const a=this.activeRule;
   if(!moved&&a&&this.now()-a.progressAt>=this.ruleParkMs()&&[...this.pending.values()].some(j=>j.record.ruleId===a.id))this.parkRule(a.id);
  }catch(error){
   if(error?.phase==='display_check'){this.deferDisplay(error);return;}
   if(!this.fault)this.stop('internal_error',{phase:error?.phase||'unknown',reason:H.reason(error),called:false});
  }
  finally{
   if(this.tickToken!==token)return;
   this.busy=false;this.change();
   if(this.enabled()&&this.pending.size){
    /* Ett jobb som väntar på stängd visning är bara redo om vi faktiskt får
       fråga Thunderbird nu. Väntar visningskontrollen (displayRetryAt) skulle en
       ny kontroll direkt hoppa över samma jobb igen – och starta nästa, i all
       oändlighet. Pulsen tar det i stället när väntetiden är slut. */
    const displayOpen=this.now()>=this.displayRetryAt;
    /* Bara jobb som kontrollen faktiskt får ta räknas (en regel i taget) –
       annars skulle ett jobb från en annan regel ge en tät slinga. */
    const mayRun=j=>j.record.ruleId===this.activeRule?.id||this.ruleParks.has(j.record.ruleId);
    const ready=[...this.pending.values()].some(j=>mayRun(j)&&!j.waitingWindow&&!(j.retryAt&&this.now()<j.retryAt)&&j.persisted&&j.record.stage==='pending'&&(this.config.moveMode==='direct'||j.record.notify===true||['both','unread'].includes(this.ruleMode(this.config.rules.find(r=>r.id===j.record.ruleId)))||(displayOpen&&j.hiddenSince!==null&&this.now()-j.hiddenSince>=2000)));
    if(moved)this.hooks.kick?.(this.moveGap());
    else if(ready)this.hooks.kick?.();
   }
  }
 }
 /* ── En regel i taget ─────────────────────────────────────────────────────
    Kön körs alltid en regel åt gången, i den ordning mejlen köades. Regeln
    som körs behåller turen tills den inte har fler mejl. Står den still i
    3 minuter (Thunderbird svarar inte, läsfönstret är öppet, mejlet går inte
    att läsa) får den vänta – orsaken och tiden sparas och visas – och nästa
    regel tas. När orsaken är borta går turen tillbaka till den väntande
    regeln. Väntande regler provas fortfarande (utan tur), så att vi märker
    när svaret kommer. */
 /* 1.0.62: du stängde läsfönstret för ett Före-mejl. Just det mejlet tas först,
    direkt – inte efter att resten av kön har visats. Regeln får turen, jobbet
    läggs först i kön och osynligheten räknas från stängningen. */
 readerClosed(key){
  const job=[...this.pending.values()].find(j=>j.record.key===key&&j.record.stage==='pending');
  if(!job)return false;
  const rest=[...this.pending].filter(([id])=>id!==job.id);
  this.pending=new Map([[job.id,job],...rest]);
  job.hiddenSince=this.now();job.waitingWindow=false;job.retryAt=0;job.readTimeouts=0;
  const ruleId=job.record.ruleId;
  if(this.ruleParks.has(ruleId))this.ruleParks.delete(ruleId);
  this.ruleWaitReason.delete(ruleId);
  this.activeRule={id:ruleId,since:this.now(),progressAt:this.now()};
  job.userClosed=true;
  this.change();return true;
 }
 /* 1.0.64: läsfönstret visade inget på en minut – mejlet läggs sist i kön och
    nästa mejl tas. */
 skipJob(key){
  const job=[...this.pending.values()].find(j=>j.record.key===key);
  if(!job)return false;
  this.pending.delete(job.id);this.pending.set(job.id,job);
  job.hiddenSince=null;job.waitingWindow=false;
  if(this.activeRule?.id===job.record.ruleId)this.activeRule.progressAt=this.now();
  this.change();return true;
 }
 cacheTtlMs(){return this.hooks.cacheTtlMs??3*3600000;}
 restState(){return this.hooks.restState?this.hooks.restState():C.restState(this.config,this.now());}
 ruleParkMs(){return this.hooks.ruleParkMs??this.displayParkMs();}
 ruleState(){
  return {active:this.activeRule?.id||'',activeSince:this.activeRule?.since||0,
   parked:[...this.ruleParks].map(([id,p])=>({id,since:p.since,reason:p.reason}))};
 }
 pickRule(jobs){
  const eligible=jobs.filter(j=>j.persisted&&j.record.stage==='pending'&&j.record.rulesVersion===this.config.rulesVersion&&!this.routeHeld(j.record.source,j.record.target,j.record.sourceAccount));
  const has=id=>eligible.some(j=>j.record.ruleId===id);
  for(const id of [...this.ruleParks.keys()])if(!has(id)){this.ruleParks.delete(id);this.ruleWaitReason.delete(id);}
  const current=this.activeRule?.id;
  if(current&&has(current)&&!this.ruleParks.has(current))return current;
  const next=eligible.find(j=>!this.ruleParks.has(j.record.ruleId))?.record.ruleId||'';
  if(next!==(current||'')){
   this.activeRule=next?{id:next,since:this.now(),progressAt:this.now()}:null;
   if(next&&this.ruleParks.size)this.log('debug',0,'en regel i taget: nu kors regel '+next+' medan '+[...this.ruleParks.keys()].join(', ')+' vantar');
   this.change();
  }
  return next;
 }
 noteRuleWait(ruleId,reason){if(ruleId)this.ruleWaitReason.set(ruleId,reason);}
 parkRule(ruleId){
  const a=this.activeRule;if(!a||a.id!==ruleId)return;
  const reason=this.ruleWaitReason.get(ruleId)||'wait';
  this.ruleParks.set(ruleId,{since:a.progressAt,reason});this.activeRule=null;
  this.log('debug',0,'en regel i taget: regel '+ruleId+' har statt still i '+Math.round((this.now()-a.progressAt)/60000)+' min (orsak '+reason+') - nasta regel tas, tillbaka hit nar orsaken ar borta');
  this.change();
 }
 unparkRule(ruleId,why){
  const park=this.ruleParks.get(ruleId);if(!park)return;
  this.ruleParks.delete(ruleId);this.ruleWaitReason.delete(ruleId);
  this.activeRule={id:ruleId,since:this.now(),progressAt:this.now()};
  this.log('debug',0,'en regel i taget: tillbaka till regel '+ruleId+' ('+why+')');
  this.change();
 }
 /* Regeln visar mejlet i läsfönstret före flytten (och inte "flytta först"). */
 beforeRule(rule,record){return !!(rule&&record?.unread&&rule.readAfterMove!==true&&rule.openTiming==='before'&&(rule.unreadAction==='window'||((rule.unreadAction||'default')==='default'&&this.config.openWindow!==false)));}
 readRetryMs(){return this.hooks.readRetryMs??[60000,120000,300000,600000];}
 /* Paus mellan två flyttar (ms). I tester (ackTimeout satt) är den 0. */
 moveGap(){return this.hooks.moveGapMs??(this.hooks.ackTimeout!==undefined?0:1000);}
 async currentDisplayed(batchState){
  if(batchState&&this.now()-batchState.shownAt<1500)return batchState.shown;
  const shown=await this.displayed();
  if(batchState){batchState.shown=shown;batchState.shownAt=this.now();}
  return shown;
 }
 async process(job,epoch,batchState=null){
  /* A setting change may have removed this job after tick took its snapshot. */
  if(this.pending.get(job.id)!==job||job.record.stage!=='pending')return;
  let called=false,op=null,phase='message_read';
  try{
   if(this.routeHeld(job.record.source,job.record.target,job.record.sourceAccount)){await this.dropId(job.id);return;}
   const m=await this.withTimeout(this.api.messages.get(job.id),5000);
   job.readTimeouts=0;job.retryAt=0;
   phase='target_resolve';
   const rule=this.config.rules.find(r=>r.id===job.record.ruleId);
   const rf=this.ruleMode(rule);
   const allowUnread=job.record.notify||rf==='both'||rf==='unread'||this.config.moveMode==='direct';
   const expected=rule?await this.resolveTarget(rule,m,{create:false}):'';
   if((rf==='unread'&&m.read===true&&!job.record.openedBefore)||(m.read!==true&&!allowUnread)||m.folder?.id!==job.record.source||!this.jobIdentity(m,job.record)||!rule||!C.match(rule,m,false,true)||expected!==job.record.target){this.debug('jobb '+job.id+' slappt: villkor/kalla/ fingeravtryck stammer inte langre');await this.dropId(job.id);return;}
   // Kontrollera den faktiska källan och det faktiska målet. Detta är viktigt
   // för svep från undermappar, fördelningsmål och flyttar mellan konton.
   const pairKey=job.record.source+'\0'+job.record.target;
   if(!batchState?.pairs.has(pairKey)){
    await this.pairFolders(job.record.source,job.record.target);batchState?.pairs.set(pairKey,true);
   }
   if(this.routeHeld(job.record.source,job.record.target,m.folder?.accountId)){await this.dropId(job.id);return;}
   phase='window_check';
   if(!this.enabled()||epoch!==this.epoch)return;
   job.waitingWindow=false;
   // A window opened by SortBro protects its message even if another rule would
   // otherwise move it directly. Unknown tab state is not evidence of closure.
   if(await this.hooks.windowOpen?.(m)){job.waitingWindow=true;job.hiddenSince=null;return;}
   /* Flytta först, visa sedan: nästa mejl från en sådan regel väntar tills
      läsfönstret för det förra är stängt – ett fönster åt gången, som Före. */
   const readAfter=rule.readAfterMove===true&&!this.config.dryRun&&!this.trialActive(rule);
   if(readAfter&&await this.hooks.afterBusy?.()){job.waitingWindow=true;job.hiddenSince=null;return;}
   const before=!readAfter&&this.beforeRule(rule,job.record);
   if(before&&this.trialActive(rule)){await this.dropId(job.id);return;}
   if(before&&!this.config.dryRun){
    /* Visningskontrollen svarar inte just nu: inget Före-mejl kan flyttas förrän
       den svarar igen. Öppna inga nya läsfönster under tiden – förr öppnades ett
       nytt fönster för nästa mejl varje gång kontrollen misslyckades. */
    if(this.displayBlocks(rule.id)){job.waitingWindow=true;job.hiddenSince=null;return 'display_wait';}
    if(!job.record.openedBefore){job.record.openedBefore=true;job.hiddenSince=null;phase='journal_before';await this.persist();}
    if(!this.enabled()||epoch!==this.epoch)return;
    if(!this.hooks.beforeMove||!await this.step('reader_receipt',()=>this.hooks.beforeMove(m,job.record))){job.waitingWindow=true;return;}
    if((await this.displayed(true)).has(job.id)){job.hiddenSince=null;job.waitingWindow=true;return;}
    if(job.hiddenSince===null){job.hiddenSince=this.now();job.waitingWindow=true;return;}
    if(this.now()-job.hiddenSince<2000){job.waitingWindow=true;return;}
   }
   const direct=!before&&(this.config.moveMode==='direct'||job.record.notify===true||rf==='both'||rf==='unread');
   if(!direct&&!job.reopen&&(before?await this.displayed(true):await this.currentDisplayed(batchState)).has(job.id)){
    /* 1.0.74: ett öppet mejl väntar inte längre. Fliken markeras och stängs
       (förhandsvisningen släpper markeringen), mejlet flyttas och öppnas igen
       i målmappen. Går fliken inte att släppa säkert väntar mejlet som förut. */
    const released=!before&&this.config.reopenShown!==false&&this.hooks.releaseShown?await this.hooks.releaseShown(m,job.record).catch(()=>null):null;
    if(!released?.ok){if(!job.shownSince)job.shownSince=this.now();this.quietDebug('shown:'+job.id,'jobb '+job.id+' vantar: visas fortfarande i nagon flik');job.hiddenSince=null;return 'shown';}
    job.reopen={location:released.location==='window'?'window':'tab'};
    this.log('debug',0,'jobb '+job.id+' var oppet ('+(released.what||'flik')+') - stangt for flytt, oppnas igen efter flytten');
    if(!this.enabled()||epoch!==this.epoch)return;
   }
   job.shownSince=null;
   if(!this.enabled()||epoch!==this.epoch)return;
   if(this.config.dryRun){
    this.pending.delete(job.id);this.records.delete(job.record.key);this.done.add(job.record.key);this.trimDone();
    await this.persist();this.stats.simulated++;this.log('simulated',1);return;
   }
   phase='message_recheck';const latest=await this.withTimeout(this.api.messages.get(job.id),5000);
   const visible=direct||job.reopen?new Set():before?await this.displayed(true):await this.currentDisplayed(batchState);
   phase='target_resolve';const expectedLatest=await this.resolveTarget(rule,latest,{create:false});
   if(!this.enabled()||epoch!==this.epoch||(rf==='unread'&&latest.read===true&&!job.record.openedBefore)||(latest.read!==true&&!allowUnread)||latest.folder?.id!==job.record.source||
      !this.jobIdentity(latest,job.record)||(!direct&&visible.has(job.id))||!C.match(rule,latest,false,true)||expectedLatest!==job.record.target){
    if(job.record.rulesVersion===this.config.rulesVersion){this.quietDebug('recheck:'+job.id,'jobb '+job.id+' vantar: last/visas/utanfor kalla just nu');job.record.stage='pending';job.hiddenSince=null;}
    else{this.records.delete(job.record.key);this.pending.delete(job.id);}
    await this.persist();return;
   }
   // Journalen skrivs FÖRE flytt. Ett osäkert försök återupptas aldrig automatiskt.
   phase='journal_attempt';job.record.stage='attempted';await this.persist({phase:'journal_attempt',called:false});phase='final_gate';
   if(!this.enabled()||epoch!==this.epoch||job.record.rulesVersion!==this.config.rulesVersion||await this.hooks.windowOpen?.(latest)||(before&&(await this.displayed(true)).has(job.id))){job.record.stage='pending';job.hiddenSince=null;await this.persist();return;}
   /* Aldrig två flyttar samtidigt. Pågår redan en väntar det här mejlet kvar. */
   if(this.inflight.size){job.record.stage='pending';job.hiddenSince=null;await this.persist();return;}
   let resolve;const ack=new Promise(r=>resolve=r);
   op={record:job.record,resolve,confirmed:false,reopen:job.reopen||null};this.inflight.set(job.id,op);this.moveCalls++;
   this.done.add(job.record.key);this.trimDone();called=true;
   phase='move_call';await this.withTimeout(this.api.messages.move([job.id],job.record.target,{isUserAction:true}),20000);
   phase='move_receipt';
   if(!op.confirmed){
    const steps=this.hooks.ackTimeout!==undefined?[this.hooks.ackTimeout]:[1500,3000,5000,6000];
    for(const waitMs of steps){
     if(op.confirmed)break;
     let timer;await Promise.race([ack,new Promise(r=>timer=setTimeout(()=>r(false),waitMs))]);clearTimeout(timer);
     if(!op.confirmed)await this.verifyMoved(job,op);
    }
   }
   if(!op.confirmed){
    this.pending.delete(job.id);this.inflight.delete(job.id);
    this.stop('uncertain_move',{phase,reason:'not_confirmed',called:true,ruleId:job.record.ruleId,source:job.record.source,target:job.record.target});
   }
  }catch(error){
   /* Osäker visningskontroll före flyttanropet: jobbet ligger kvar och provas
      igen senare. Inget har flyttats, så inget är osäkert. */
   if(!called&&error?.phase==='display_check'&&this.pending.get(job.id)===job){
    job.hiddenSince=null;job.waitingWindow=false;
    if(job.record.stage!=='pending'){job.record.stage='pending';await this.persist().catch(()=>{});}
    if(job.record.ruleId&&!this.displayWaits.has(job.record.ruleId))this.displayWaits.set(job.record.ruleId,this.now());
    this.deferDisplay(error);return 'display_deferred';
   }
   /* Mejlet kunde inte läsas i tid (Thunderbird var upptaget). Ingen flytt har
      startat, så jobbet väntar och provas igen: 1, 2, 5 och 10 minuter. Först
      efter fyra försök i rad stoppas bevakningen som förut. */
   const readPhase=error?.phase||phase;
   if(!called&&H.reason(error)==='timeout'&&['message_read','message_recheck'].includes(readPhase)&&this.pending.get(job.id)===job){
    const tries=(job.readTimeouts||0)+1,waits=this.readRetryMs();
    if(tries<=waits.length){
     job.readTimeouts=tries;job.retryAt=this.now()+waits[tries-1];job.hiddenSince=null;job.waitingWindow=false;
     if(job.record.stage!=='pending'){job.record.stage='pending';await this.persist().catch(()=>{});}
     this.log('debug',0,'mejlet svarade inte i tid ('+readPhase+') - inget flyttat, forsok '+tries+' av '+waits.length+', nytt forsok om '+Math.round(waits[tries-1]/60000)+' min');
     return 'read_deferred';
    }
   }
   this.pending.delete(job.id);this.inflight.delete(job.id);
   const context={ruleId:job.record.ruleId,source:job.record.source,target:job.record.target};
   if(!called){this.records.delete(job.record.key);await this.persist().catch(()=>{});}
   if(!op?.confirmed){
    if(this.fault==='storage_error')return;
    if(!called&&await this.isolate(error,context))return;
    this.stop(called?'uncertain_move':this.fault==='storage_error'?'storage_error':'move_error',{...context,phase:error.phase||phase,reason:H.reason(error),called});
   }
  }finally{if(called)this.lastMoveAt=this.now();this.change();}
 }
 trimDone(){while(this.done.size>4096)this.done.delete(this.done.values().next().value);}
}
root.LasEngine=Engine;if(typeof module!=='undefined')module.exports=Engine;
})(globalThis);
