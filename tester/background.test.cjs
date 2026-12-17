/* Regressionstester för bakgrundslagret (addon/background.js) med stubbad webbläsare.
   Kör: node --test tester/background.test.cjs
   Testar det som användaren möter i loggen:
   – pausad eller stoppad bevakning ska vara tyst, inte larma "Tekniskt fel",
   – knappen "Kör alla regler nu" ska vänta in ett pågående svep i stället för att visa nollor,
   – ett misslyckat automatiskt svep ska försöka om en gång och sedan skriva en läsbar rad. */
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('fs'),vm=require('vm'),path=require('path');
const ROOT=path.join(__dirname,'..');
const C=require(path.join(ROOT,'addon','core.js'));

/* Permissiv webbläsarstubbe: okända anrop blir funktioner som svarar tomt. */
function stubApi(){
 const make=()=>new Proxy(function(){return Promise.resolve([]);},{
  get(target,prop){
   if(prop==='then'||prop==='catch'||prop==='finally')return target[prop]?.bind(target);
   if(prop==='addListener'||prop==='removeListener'||prop==='hasListener')return typeof target[prop]==='function'?target[prop]:(()=>{});
   if(prop in target)return target[prop];
   target[prop]=make();return target[prop];
  },
  apply(){return Promise.resolve([]);},
  set(target,prop,value){target[prop]=value;return true;}
 });
 return make();
}
function clock(){
 const RealDate=Date;let now=RealDate.now();const timers=new Map();let seq=1;
 class FakeDate extends RealDate{static now(){return now;}}
 FakeDate.parse=RealDate.parse;FakeDate.UTC=RealDate.UTC;
 const api={Date:FakeDate,now:()=>now,advance:ms=>now+=ms,
  setTimeout:(fn,ms=0)=>{const id=seq++;timers.set(id,{fn,at:now+(Number(ms)||0)});return id;},
  clearTimeout:id=>{timers.delete(id);},
  setInterval:()=>seq++,clearInterval:()=>{},
  pending:()=>timers.size,
  /* Kör ett löfte färdigt genom att turas om att släppa mikrouppgifter och köra timers. */
  async settle(promise,rounds=40){
   let done=false,value;
   promise.then(v=>{done=true;value={v};},e=>{done=true;value={e};});
   for(let i=0;i<rounds&&!done;i++){
    await new Promise(r=>setImmediate(r));
    await tickFlush();
   }
   if(!done)throw new Error('löftet blev aldrig klart');
   if(value.e)throw value.e;
   return value.v;
  },
  /* Kör alla väntande tidsinställningar i tidsordning och flyttar klockan framåt. */
  async flush(limit=200){
   return tickFlush(limit);
  },
  flushNow:tickFlush};
 async function tickFlush(limit=200){
  for(let i=0;i<limit;i++){
   const next=[...timers.entries()].sort((a,b)=>a[1].at-b[1].at)[0];
   if(!next)return;
   timers.delete(next[0]);
   if(next[1].at>now)now=next[1].at;
   next[1].fn();
   await new Promise(r=>setImmediate(r));
  }
 }
 return api;
}
async function loadBackground(api=stubApi(),options={}){
 const tick=clock();
 const browser=api;
 const sandbox={console,JSON,Math,Number,String,Array,Object,Map,Set,WeakMap,Promise,Error,TypeError,RegExp,Symbol,Boolean,isNaN,parseInt,parseFloat,structuredClone,
  crypto:require('node:crypto').webcrypto,Date:tick.Date,setTimeout:tick.setTimeout,clearTimeout:tick.clearTimeout,setInterval:tick.setInterval,clearInterval:tick.clearInterval,
  LasCore:C,
  LasFilters:require(path.join(ROOT,'addon','filters.js')),
  /* Blob/URL behövs för att skriva loggfilen. Testet kan fånga innehållet
     genom att sätta api.__captureBlob innan bakgrunden laddas. */
  Blob:class{constructor(parts){this.parts=parts;}},
  URL:{createObjectURL:typeof api.__captureBlob==='function'?api.__captureBlob:()=>'blob:x',revokeObjectURL:()=>{}},
  /* Stubbmotorn får samma grundbeteende som den riktiga: den är bara igång när den har
     en giltig konfiguration med minst en aktiv regel. Annars kan startvägen inte testas. */
  LasEngine:options.LasEngine||class{constructor(api,cfg){this.config=cfg&&typeof cfg==='object'?cfg:{};this.fault='';this.pending=new Map();this.inflight=new Map();this.lastSweep=null;this.sweeping=0;
   this.stats={checks:0,matched:0,moved:0,simulated:0,skipped:0};}
   enabled(){return !this.config.paused&&Array.isArray(this.config.rules)&&this.config.rules.some(r=>r&&r.enabled);}
   sweepAll(){return Promise.resolve({scanned:0,queued:0,deferred:0,searchedFolders:0,skippedFolders:0,emptyFolders:0,cachedFolders:0});}
   tick(){return Promise.resolve();}restore(){return Promise.resolve();}stop(){}clearPending(){return Promise.resolve();}
   invalidateFolders(){}recordList(){return [];}blocked(){return 0;}},
  browser};
 sandbox.globalThis=sandbox;
 const source=fs.readFileSync(path.join(ROOT,'addon','background.js'),'utf8')+'\nglobalThis.__app=App;';
 vm.runInNewContext(source,sandbox,{filename:'background.js'});
 const app=sandbox.__app;
 await app.ready.catch(()=>{}); /* låt startsvepet bli klart innan testet tar över motorn */
 return {app,tick,api:browser};
}
/* Fejkad motor motsvarande den riktiga motorns kontrakt. */
function fakeEngine(app,over={}){
 const engine={enabled:()=>true,fault:'',pending:new Map(),sweeping:0,lastSweep:null,hold:false,epoch:0,
  inflight:new Map(),stats:{},logs:[],backups:[],
  config:{paused:false,hourly:true,sweepMinutes:60,moveMode:'read',newInboxDirect:true,openWindow:true,rules:[{id:'r1',enabled:true}],revision:0,rulesVersion:0},
  sweepAll:async()=>({scanned:0,queued:0,deferred:0,searchedFolders:0,skippedFolders:0,emptyFolders:0,cachedFolders:0}),
  tick:async()=>{},debug(){},stop(code){engine.fault=code;},
  clearPending:async()=>{},invalidateFolders(){},recordList:()=>[],blocked:()=>0,validateRuleFolders:async()=>{},
  sweepRule:async()=>({scanned:0,queued:0}),...over};
 app.engine=engine;
 return engine;
}
const errorLogs=app=>app.logs.filter(l=>l.event==='error');
/* Ett konto med Inkorg och en målmapp, plus mejl som liknar användarens vardag. */
function inboxAccount(api){
 api.accounts.list=async()=>[{
  id:'a',name:'Testkonto',
  rootFolder:{id:'root',accountId:'a',name:'',specialUse:[],subFolders:[
   {id:'inbox',accountId:'a',name:'Inkorg',specialUse:['inbox'],subFolders:[]},
   {id:'fin',accountId:'a',name:'Fakturor',specialUse:[],subFolders:[]}]}}];
 api.messages.query=async q=>({id:null,messages:[
  {id:1,author:'Order <order@klarna.se>',subject:'Order bekräftad',folder:{id:q.folderId,accountId:'a'},read:true},
  {id:2,author:'Order <order@klarna.se>',subject:'Order skickad',folder:{id:q.folderId,accountId:'a'},read:true},
  {id:3,author:'Order <order@klarna.se>',subject:'Order levererad',folder:{id:q.folderId,accountId:'a'},read:true},
  {id:4,author:'Faktura <faktura@fortnox.se>',subject:'Faktura 1042',folder:{id:q.folderId,accountId:'a'},read:true}]});
}
function fakeEngineWithRules(app,over={}){
 /* Fullt giltig konfiguration – App.save validerar den (C.config). */
 return fakeEngine(app,{config:{schema:1,revision:0,rulesVersion:0,paused:false,dryRun:true,moveMode:'read',hourly:true,sweepMinutes:60,
  newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,rules:[]},...over});
}

/* Konto med sökväg på målmappen – exporten behöver hela vägen, inte bara namnet. */
function exportAccount(api,rootName){
 api.accounts.list=async()=>[{
  id:'a',name:rootName,
  rootFolder:{id:'root',accountId:'a',name:'',specialUse:[],subFolders:[
   {id:'inbox',accountId:'a',name:'Inkorg',specialUse:['inbox'],subFolders:[]},
   {id:'fin',accountId:'a',name:'Fakturor',path:'Ekonomi/Fakturor',specialUse:[],subFolders:[]}]}}];
}
const exportRule={id:'r1',name:'Fakturor',enabled:true,target:'fin',match:'all',branches:[],conditions:[{field:'sender',op:'contains',value:'faktura@fortnox.se'}]};

test('exporten skriver lokala mappar med Thunderbirds egen adress',async()=>{
 const {app,api}=await loadBackground();
 exportAccount(api,'Lokala mappar');
 fakeEngineWithRules(app,{config:{schema:1,revision:0,rulesVersion:0,paused:false,dryRun:true,moveMode:'read',hourly:true,sweepMinutes:60,newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,rules:[exportRule]}});
 const list=await app.folderList();
 assert.equal(list.find(f=>f.id==='fin').path,'Ekonomi/Fakturor','mapplistan bär hela sökvägen');
 const out=await app.filterExport({accountId:'a'});
 assert.equal(out.written,1);
 assert.equal(out.needsUri.length,0,'ingen regel väntar på en adress');
 assert.ok(out.text.includes('actionValue="mailbox://nobody@Local%20Folders/Ekonomi/Fakturor"'),'lokala mappar får mailbox-adressen: '+out.text.split('\r\n').filter(l=>l.startsWith('actionValue')));
 assert.ok(out.text.includes('condition="AND (from,contains,faktura@fortnox.se)"'));
});

test('utan känd kontoadress säger exporten vilka regler som väntar på den',async()=>{
 const {app,api}=await loadBackground();
 exportAccount(api,'Testkonto');
 fakeEngineWithRules(app,{config:{schema:1,revision:0,rulesVersion:0,paused:false,dryRun:true,moveMode:'read',hourly:true,sweepMinutes:60,newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,rules:[exportRule]}});
 const out=await app.filterExport({accountId:'a'});
 assert.equal(out.written,0,'inget skrivs utan adress');
 assert.equal(out.needsUri.length,1,'en regel väntar på adressen');
 assert.equal(out.needsUri[0].ruleId,'r1');
 assert.equal(out.needsUri[0].name,'Fakturor');
 assert.ok(!out.text.includes('actionValue="imap'),'ingen påhittad adress');
 const withPrefix=await app.filterExport({accountId:'a',uriPrefix:'imap://u%40h.se@imap.h.se/'});
 assert.equal(withPrefix.written,1);
 assert.equal(withPrefix.storedPrefix,'imap://u%40h.se@imap.h.se/');
 assert.ok(withPrefix.text.includes('actionValue="imap://u%40h.se@imap.h.se/Ekonomi/Fakturor"'),'kontoadressen används direkt');
});

test('en inklistrad kontoadress sparas när den är giltig och avvisas när den inte är det',async()=>{
 const {app,api}=await loadBackground();
 exportAccount(api,'Testkonto');
 fakeEngineWithRules(app,{config:{schema:1,revision:0,rulesVersion:0,paused:false,dryRun:true,moveMode:'read',hourly:true,sweepMinutes:60,newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,rules:[exportRule]}});
 const bad=await app.filterExport({accountId:'a',uriPrefix:'hej/Ekonomi'});
 assert.equal(bad.written,0,'en påhittad adress ger ingen fil');
 assert.equal(bad.needsUri.length,1);
 assert.equal(app.prefs.filterUris?.a,undefined,'skräp sparas inte');
 const good=await app.filterExport({accountId:'a',uriPrefix:'imap://u%40h.se@imap.h.se/'});
 assert.equal(good.written,1);
 assert.equal(good.text.includes('actionValue="imap://u%40h.se@imap.h.se/Ekonomi/Fakturor"'),true,'adressen hamnar i filen');
 assert.equal(app.prefs.filterUris.a,'imap://u%40h.se@imap.h.se/','adressen sparas för nästa gång');
 const again=await app.filterExport({accountId:'a'});
 assert.equal(again.written,1,'nästa export klarar sig utan att adressen klistras in igen');
 assert.equal(again.storedPrefix,'imap://u%40h.se@imap.h.se/');
});

/* ── Automatisk säkerhetskopia av reglerna ────────────────────────────── */
function backupApi(){
 const api=stubApi();
 const files={},written=[],removed=[];
 let capture='',query=null;
 api.__captureBlob=blob=>{capture=String(blob?.parts?.[0]||'');return 'blob:x';};
 api.downloads.download=async arg=>{written.push(arg.filename);files[arg.filename]=capture;return written.length;};
 api.downloads.search=async q=>{query=q;return api.__searchResult||[];};
 api.downloads.removeFile=async id=>{removed.push(id);};
 return {api,files,written,removed,getQuery:()=>query};
}
const backupConfig=rules=>({schema:1,revision:0,rulesVersion:0,paused:false,dryRun:true,moveMode:'read',hourly:true,sweepMinutes:60,
 newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,autoBackup:true,rules});

test('allt som skrivs hamnar i en undermapp till appmappen – inget löst i Hämtade filer',async()=>{
 const {api,written}=backupApi();
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app,{config:backupConfig([exportRule])});
 await app.autoBackup({force:true});
 await app.writeTextLog();
 assert.ok(written.length>=2,'både loggfilen och kopian skrevs');
 for(const file of written){
  assert.match(file,/^Lasfilter\//,'allt ligger i appmappen: '+file);
  assert.match(file,/^Lasfilter\/[^/]+\/.+/,'och i en undermapp till den, inte löst i appmappen: '+file);
 }
 /* deepEqual går inte över vm-gränsen: jämför JSON i stället. */
 assert.equal(JSON.stringify(app.paths),JSON.stringify({root:'Lasfilter/',logs:'Lasfilter/logs/',archive:'Lasfilter/logs/arkiv/',backups:'Lasfilter/Regelbackuper/',rules:'Lasfilter/Regler/',filters:'Lasfilter/Filterfiler/'}),'mappordningen är den utlovade');
 const snap=app.snapshot();
 assert.equal(snap.paths.logs,'Lasfilter/logs/','gränssnittet får samma sökvägar som filskrivningen använder');
 assert.equal(app.backupFolder,app.paths.backups,'kopian använder sökvägen från samma källa');
});

test('säkerhetskopian skriver reglerna till Hämtade filer – och de kan läsas tillbaka',async()=>{
 const {api,files,written}=backupApi();
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app,{config:backupConfig([exportRule])});
 const r=await app.autoBackup({force:true});
 assert.equal(r.written,true,'kopian skrevs');
 assert.equal(r.count,1,'en regel i kopian');
 assert.ok(written.includes('Lasfilter/Regelbackuper/sortbro-regler-backup.json'),'senaste kopian hamnar i backupernas egen undermapp');
 assert.match(r.dated,/^Lasfilter[\\/]Regelbackuper[\\/]sortbro-regler-\d{4}-\d{2}-\d{2}\.json$/,'en daterad veckokopia');
 assert.match(r.week,/^\d{4}-W\d{2}$/,'veckan anges som 2026-W43');
 const payload=JSON.parse(files['Lasfilter/Regelbackuper/sortbro-regler-backup.json']);
 assert.equal(payload.format,'lasfilter-rules','samma format som den manuella exporten');
 assert.equal(payload.app,'SortBro');
 assert.equal(payload.rules.length,1);
 assert.ok(payload.exported,'tidsstämpel finns');
 const back=app.extractImportedRules(payload,[{id:'fin',accountId:'a',name:'Fakturor'}],[]);
 assert.equal(back.length,1,'filen går att importera tillbaka');
 assert.equal(back[0].name,'Fakturor');
 assert.equal(back[0].target,'fin');
});

test('kopian skrivs en gång i veckan – inte vid varje regeländring',async()=>{
 const {api,written}=backupApi();
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app,{config:backupConfig([exportRule])});
 await app.autoBackup({force:true});
 const after=written.length;
 const sameWeek=await app.autoBackup();
 assert.equal(sameWeek.written,false,'samma vecka skrivs ingenting');
 assert.equal(sameWeek.reason,'not_due');
 assert.equal(written.length,after,'ingen ny fil i onödan');
 /* Huvudpoängen: en ändrad regel mitt i veckan väntar till veckokörningen. En
    kopia som skrivs vid varje sparning är ett extra skrivsteg, inte en kopia. */
 app.engine.config={...app.engine.config,rules:[{...exportRule,name:'Fakturor 2'}]};
 const changed=await app.autoBackup();
 assert.equal(changed.written,false,'en ändrad regel skrivs inte förrän veckan byts');
 assert.equal(changed.reason,'not_due');
 assert.equal(written.length,after,'inga skrivningar alls');
 /* Ny vecka: båda filerna skrivs, med det nya innehållet. */
 app.lastBackupWeek='2020-W01';
 const next=await app.autoBackup();
 assert.equal(next.written,true,'ny vecka skriver');
 assert.equal(written.length,after+2,'senaste + veckokopia');
 app.engine.config={...app.engine.config,autoBackup:false};
 const off=await app.autoBackup();
 assert.equal(off.written,false,'avstängd ruta skriver ingenting');
 assert.equal(off.reason,'off');
 const forced=await app.autoBackup({force:true});
 assert.equal(forced.written,true,'knappen Backa upp nu fungerar även med rutan av');
});

test('en misslyckad kopiering larmar i loggen utan att kasta',async()=>{
 const {api}=backupApi();
 api.downloads.download=async()=>{throw new Error('nekad');};
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app,{config:backupConfig([exportRule])});
 const r=await app.autoBackup({force:true});
 assert.equal(r.written,false);
 assert.equal(r.reason,'failed');
 assert.ok(app.logs.some(l=>/kunde inte backas upp/.test(l.data?.detail||'')),'orsaken skrivs i loggen');
});

test('gamla veckokopior städas – men bara våra egna i vår egen mapp',async()=>{
 const {api,removed,getQuery}=backupApi();
 const old=new Date(Date.now()-100*86400000).toISOString();
 api.__searchResult=[
  {id:11,startTime:old,filename:'Lasfilter/Regelbackuper/sortbro-regler-2025-01-01.json'},
  {id:12,startTime:new Date().toISOString(),filename:'Lasfilter/Regelbackuper/sortbro-regler-2026-10-16.json'}
 ];
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app,{config:backupConfig([exportRule])});
 await app.autoBackup({force:true});
 assert.deepEqual(removed,[11],'bara den för gamla filen tas bort');
 const re=new RegExp(getQuery().filenameRegex);
 assert.ok(re.test('C:'+String.fromCharCode(92)+'Downloads'+String.fromCharCode(92)+'Lasfilter'+String.fromCharCode(92)+'Regelbackuper'+String.fromCharCode(92)+'sortbro-regler-2026-10-16.json'),'våra dagsfiler matchas');
 assert.ok(!re.test('C:'+String.fromCharCode(92)+'Downloads'+String.fromCharCode(92)+'sortbro-regler-2026-10-16.json'),'en manuell export i Hämtade filer rörs inte');
 assert.ok(!re.test('C:'+String.fromCharCode(92)+'Downloads'+String.fromCharCode(92)+'Lasfilter'+String.fromCharCode(92)+'sortbro-regel-fakturor.json'),'exporten av en enstaka regel rörs inte');
});

test('kontoadresser sparas bara i rimlig form och överlever en omstart',async()=>{
 const {app}=await loadBackground();
 const next=await app.handle({type:'prefs',prefs:{filterUris:{a:'imap://u@h.se/',x:'y'.repeat(300),'':'tom nyckel'}}});
 assert.equal(JSON.stringify(next.filterUris),'{"a":"imap://u@h.se/"}','bara giltiga rader sparas');
 assert.equal(JSON.stringify(app.prefs.filterUris),'{"a":"imap://u@h.se/"}');
 const bogus=await app.handle({type:'prefs',prefs:{filterUris:['inte','ett','objekt']}});
 assert.equal(JSON.stringify(bogus.filterUris),'{"a":"imap://u@h.se/"}','en lista får inte förstöra det som redan finns');
});

/* ── Autostart: ta igen det som missades medan datorn var av ──────────── */

test('senaste svepet sparas och läses tillbaka – starten vet om det är försenat',async()=>{
 const {api}=backupApi();
 const stored={};
 api.storage={local:{get:async keys=>{
  const out={};
  for(const k of [].concat(keys||[]))if(k in stored)out[k]=stored[k];
  return out;
 },set:async obj=>{Object.assign(stored,obj);}}};
 const {app}=await loadBackground(api);
 fakeEngine(app,{config:{paused:false,hourly:true,sweepMinutes:60,moveMode:'read',dryRun:true,rules:[{id:'r1',enabled:true}],revision:0,rulesVersion:0}});
 app.lastAutoSweep=null;app.engine.lastSweep=null;
 assert.equal(app.sweepOverdue(Date.now()),true,'utan sparat svep är det alltid dags');
 await app.saveSweepState(1000);
 assert.equal(stored.sweepAt,1000,'tiden skrivs till lagringen');
 app.lastAutoSweep=null;app.engine.lastSweep=null;
 assert.equal(await app.loadSweepState(),1000,'och läses tillbaka');
 app.lastAutoSweep=Date.now()-30*60000;app.engine.lastSweep=null;
 assert.equal(app.sweepOverdue(),false,'en halvtimme sedan är inte försenat med en timmes intervall');
 app.lastAutoSweep=Date.now()-90*60000;
 assert.equal(app.sweepOverdue(),true,'90 minuter sedan är försenat med en timmes intervall');
 app.engine.config.hourly=false;
 assert.equal(app.sweepOverdue(),false,'med timersvepet avstängt är inget försenat');
});

test('ett försenat svep tas igen direkt vid start i stället för att vänta en timme',async()=>{
 const {api}=backupApi();
 const stored={sweepAt:1000,config:{schema:1,revision:0,rulesVersion:0,paused:false,dryRun:true,moveMode:'read',hourly:true,sweepMinutes:60,
  newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,autoBackup:true,rules:[{id:'r1',name:'Test',enabled:true,scope:'folder',source:'inbox',sourceAccount:'a',target:'fin',match:'all',readFilter:'both',unreadAction:'keep',yearFolders:false,branches:[],conditions:[{field:'domain',op:'equals',value:'x.se'}]}]}};
 api.storage={local:{get:async keys=>{const out={};for(const k of [].concat(keys||[]))if(k in stored)out[k]=stored[k];return out;},set:async obj=>{Object.assign(stored,obj);}}};
 const calls=[];
 const {app,tick}=await loadBackground(api);
 fakeEngine(app,{config:{paused:false,hourly:true,sweepMinutes:60,moveMode:'read',dryRun:true,rules:[{id:'r1',enabled:true}],revision:0,rulesVersion:0},
  sweepAll:async opts=>{calls.push(opts);return {scanned:5,queued:2,deferred:0,searchedFolders:3,skippedFolders:0,emptyFolders:0,cachedFolders:2};}});
 app.lastAutoSweep=1000;
 /* Starten har redan lagt sitt svep i timern (800 ms eftersom det är försenat). */
 await tick.flush(20);
 assert.ok(calls.length>=1,'starten sveper direkt när förra svepet är gammalt');
 assert.equal(app.startSweepDone,true,'startsvepet markeras som gjort');
 assert.equal(app.logs.some(l=>/svep vid start om 2 min .*forsenat/.test(l.data?.detail||'')),true,'loggen säger att det är försenat och väntar 2 min');
});

test('startar alltid med ett svep när bevakningen är på, även utan timersvep',async()=>{
 const {api}=backupApi();
 const stored={config:{schema:1,revision:0,rulesVersion:0,paused:false,dryRun:true,moveMode:'read',hourly:false,sweepMinutes:60,
  newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,autoBackup:true,rules:[{id:'r1',name:'Test',enabled:true,scope:'folder',source:'inbox',sourceAccount:'a',target:'fin',match:'all',readFilter:'both',unreadAction:'keep',yearFolders:false,branches:[],conditions:[{field:'domain',op:'equals',value:'x.se'}]}]}};
 api.storage={local:{get:async keys=>{const out={};for(const k of [].concat(keys||[]))if(k in stored)out[k]=stored[k];return out;},set:async obj=>{Object.assign(stored,obj);}}};
 const calls=[];
 const {app,tick}=await loadBackground(api);
 fakeEngine(app,{config:{paused:false,hourly:false,sweepMinutes:60,moveMode:'read',dryRun:true,rules:[{id:'r1',enabled:true}],revision:0,rulesVersion:0},
  sweepAll:async opts=>{calls.push(opts);return {scanned:4,queued:1,deferred:0,searchedFolders:2,skippedFolders:0,emptyFolders:0,cachedFolders:1};}});
 await tick.flush(20);
 assert.equal(calls.length,1,'ett svep vid start även om timersvepet är avstängt');
 assert.equal(app.startSweepDone,true);
});

test('pausad eller utan regler sveper starten aldrig',async()=>{
 const {api}=backupApi();
 api.storage={local:{get:async()=>({}),set:async()=>{}}};
 const calls=[];
 const {app,tick}=await loadBackground(api);
 fakeEngine(app,{enabled:()=>false,config:{paused:true,hourly:true,sweepMinutes:60,moveMode:'read',dryRun:true,rules:[{id:'r1',enabled:true}],revision:0,rulesVersion:0},
  sweepAll:async opts=>{calls.push(opts);return {scanned:0,queued:0,deferred:0,searchedFolders:0,skippedFolders:0,emptyFolders:0,cachedFolders:0};}});
 await tick.flush(20);
 assert.equal(calls.length,0,'pausad bevakning ska vara tyst');
});

test('efter datorns sömn tas ett försenat svep igen vid första ticken',async()=>{
 const {app,tick}=await loadBackground();
 const calls=[];
 fakeEngine(app,{config:{paused:false,hourly:true,sweepMinutes:60,moveMode:'read',dryRun:true,rules:[{id:'r1',enabled:true}],revision:0,rulesVersion:0},
  sweepAll:async opts=>{calls.push(opts);return {scanned:4,queued:1,deferred:0,searchedFolders:2,skippedFolders:0,emptyFolders:0,cachedFolders:1};}});
 app.lastAutoSweep=Date.now()-3*60*60000;app.engine.lastSweep=null;
 /* Simulera tre timmars sömn: klockan hoppar fram och nästa tick ser ett stort glapp. */
 app.lastTickAt=Date.now()-3*60*60000;
 await tick.flush(5);
 await tick.settle(app.autoSweep());
 assert.ok(calls.length>=1,'glappet upptäcks och svepet tas igen');
});

test('pausad bevakning kör ingenting och larmar inte i loggen',async()=>{
 const {app,tick}=await loadBackground();
 fakeEngine(app,{enabled:()=>false,config:{paused:true,hourly:true,sweepMinutes:60,rules:[],revision:0,rulesVersion:0}});
 const r=await app.runAllRules();
 assert.equal(r.skipped,'paused');
 assert.deepEqual([r.scanned,r.queued],[0,0]);
 await tick.settle(app.autoSweep());
 assert.equal(errorLogs(app).length,0,'pausat läge får aldrig bli en teknisk felrad');
});

test('stoppad motor rapporterar orsaken i stället för att kasta',async()=>{
 const {app,tick}=await loadBackground();
 fakeEngine(app,{enabled:()=>false,fault:'uncertain_move'});
 const r=await app.runAllRules();
 assert.equal(r.skipped,'stopped');
 assert.equal(r.fault,'uncertain_move');
 await tick.settle(app.autoSweep());
 assert.equal(errorLogs(app).length,0);
 assert.equal(app.logs.filter(l=>l.data?.detail?.includes('motorn är stoppad')).length<=1,true,'högst en notis om stoppad motor');
});

test('knappen väntar in ett pågående svep i stället för att visa nollor',async()=>{
 const {app,tick}=await loadBackground();
 const engine=fakeEngine(app,{sweeping:1,
  sweepAll:async()=>({scanned:12,queued:4,deferred:0,searchedFolders:9,skippedFolders:0,emptyFolders:1,cachedFolders:6})});
 const running=app.runAllRules();
 await new Promise(r=>setImmediate(r));
 engine.sweeping=0; /* det pågående svepet blir klart medan vi väntar */
 await tick.flush(5);
 const r=await running;
 assert.equal(r.waited,true,'resultatet ska säga att en körning redan pågick');
 assert.equal(r.scanned,12);
 assert.equal(r.queued,4);
 assert.equal(r.busy,undefined);
});

test('knappen Kör alla regler nu tvingar en full genomsökning',async()=>{
 const {app,tick}=await loadBackground();
 const calls=[];
 fakeEngine(app,{sweepAll:async opts=>{calls.push(opts);return {scanned:3,queued:1,deferred:0,searchedFolders:2,skippedFolders:0,emptyFolders:0,cachedFolders:0};}});
 await app.handle({type:'sweepNow'});
 assert.equal(calls[0]?.force,true,'knappen ska läsa om allt, inte lita på cachen');
 await tick.settle(app.autoSweep());
 assert.equal(calls[calls.length-1]?.force,true,'1.0.66: dagens första automatiska svep är ett kontrollsvep utan cache');
 await tick.settle(app.autoSweep());
 assert.equal(calls[calls.length-1]?.force,false,'därefter får det tidsstyrda svepet använda cachen');
 tick.advance(24*3600000);await tick.settle(app.autoSweep());
 assert.equal(calls[calls.length-1]?.force,true,'nästa dag: nytt kontrollsvep');
 assert(app.logs.some(l=>/kontrollsvep: alla mappar lases om/.test(l.data?.detail||'')));
});
test('1.0.66: svepvakten sveper när viloperioden slutar och när ett svep uteblivit',async()=>{
 const {app,tick}=await loadBackground();let resting=true;const calls=[];
 const e=fakeEngine(app,{restState:()=>({resting,until:0}),sweepAll:async opts=>{calls.push(opts);return {scanned:0,queued:0,deferred:0,searchedFolders:1,skippedFolders:0,emptyFolders:0,cachedFolders:0};}});
 app.lastAutoSweep=tick.now();
 assert.equal(app.sweepGuard(tick.now()),null,'vilar: inget svep');
 resting=false;await tick.settle(app.sweepGuard(tick.now()));
 assert.equal(calls.length,1,'vilan slut: svep direkt');
 assert(app.logs.some(l=>/svepvakt: viloperioden slut/.test(l.data?.detail||'')));
 assert.equal(app.sweepGuard(tick.now()),null,'nyss svept: inget nytt');
 tick.advance((e.config.sweepMinutes+6)*60000);await tick.settle(app.sweepGuard(tick.now()));
 assert.equal(calls.length,2,'uteblivet svep körs');
 assert(app.logs.some(l=>/svepvakt: automatiska svepet uteblev/.test(l.data?.detail||'')));
 e.enabled=()=>false;tick.advance(3*3600000);assert.equal(app.sweepGuard(tick.now()),null,'pausad: ingen vakt');
});

test('Inkorgen skannas en gång och ger både avsändare och ämnesord',async()=>{
 const {app,api}=await loadBackground();
 inboxAccount(api);
 fakeEngineWithRules(app);
 const scan=await app.scanInbox();
 assert.equal(scan.inboxId,'inbox');
 assert.equal(scan.sourceAccount,'a');
 assert.equal(scan.scanned,4);
 const hints=await app.inboxHints();
 assert.deepEqual(hints.senders.map(x=>x.domain),['klarna.se'],'återkommande avsändare föreslås');
 assert.equal(hints.senders[0].count,3);
 assert.deepEqual(hints.words.map(x=>x.word),['order'],'vanliga ämnesord föreslås, avsändarens namn hoppas över');
 assert.equal(hints.scanned,4);
 assert.equal(hints.inboxId,'inbox');
});

test('quickPreview räknar träffar i Inkorgen utan att spara något',async()=>{
 const {app,api}=await loadBackground();
 inboxAccount(api);
 const engine=fakeEngineWithRules(app);
 const byDomain=await app.quickPreview({field:'domain',value:'klarna.se'});
 assert.equal(byDomain.matches,3);
 assert.deepEqual(byDomain.condition,{field:'domain',op:'equals',value:'klarna.se'});
 const byWord=await app.quickPreview({field:'subject',value:'Order'});
 assert.equal(byWord.matches,3,'löst ord i ämnet fångar alla tre');
 const bySender=await app.quickPreview({field:'sender',value:'faktura'});
 assert.equal(bySender.matches,1,'avsändare som innehåller ett ord');
 assert.equal(engine.config.rules.length,0,'inget skapas av en förhandsvisning');
});

test('quickPreview räknar bara kontot regeln gäller – och bara mejl som flyttas',async()=>{
 const {app,api}=await loadBackground();
 api.accounts.list=async()=>[
  {id:'a',name:'Jobbet',rootFolder:{id:'root-a',accountId:'a',name:'',specialUse:[],subFolders:[
   {id:'in-a',accountId:'a',name:'Inkorg',specialUse:['inbox'],subFolders:[]},
   {id:'fin-a',accountId:'a',name:'Fakturor',specialUse:[],subFolders:[]}]}},
  {id:'b',name:'Privat',rootFolder:{id:'root-b',accountId:'b',name:'',specialUse:[],subFolders:[
   {id:'in-b',accountId:'b',name:'Inkorg',specialUse:['inbox'],subFolders:[]},
   {id:'fin-b',accountId:'b',name:'Fakturor',specialUse:[],subFolders:[]}]}}];
 api.messages.query=async q=>{const acc=q.folderId==='in-b'?'b':'a';return {id:null,messages:[
  {id:1,author:'Order <order@klarna.se>',subject:'Order bekräftad',folder:{id:q.folderId,accountId:acc},read:true},
  {id:2,author:'Order <order@klarna.se>',subject:'Order skickad',folder:{id:q.folderId,accountId:acc},read:true},
  {id:3,author:'Order <order@klarna.se>',subject:'Order levererad',folder:{id:q.folderId,accountId:acc},read:false},
  {id:4,author:'Order <order@klarna.se>',subject:'Order arkiverad',folder:{id:q.folderId,accountId:acc},read:false}]};};
 fakeEngineWithRules(app);
 const everything=await app.quickPreview({field:'domain',value:'klarna.se'});
 assert.equal(everything.matched,8,'båda kontonas inkorgar skannas');
 const jobbet=await app.quickPreview({field:'domain',value:'klarna.se',accountId:'a'});
 assert.equal(jobbet.matched,4,'bara jobbkontots mejl räknas när målmappen ligger där');
 assert.equal(jobbet.unread,2);
 assert.equal(jobbet.matches,4,'olästa får följa med när kryssrutan är i');
 assert.equal(jobbet.allowUnread,true);
 const utanOlästa=await app.quickPreview({field:'domain',value:'klarna.se',accountId:'a',allowUnread:false});
 assert.equal(utanOlästa.matches,2,'utan olästa flyttas bara de två lästa');
 assert.equal(utanOlästa.matched,4,'men texten kan säga hur många som matchar totalt');
 assert.equal(utanOlästa.unread,2);
 assert.equal(utanOlästa.allowUnread,false);
 const privat=await app.quickPreview({field:'domain',value:'klarna.se',accountId:'b'});
 assert.equal(privat.matched,4,'det andra kontot har sina egna fyra');
 assert.equal(privat.unread,2);
 assert.equal(app.engine.config.rules.length,0,'fortfarande inget sparat');
});

test('Inkorgen läses en gång, och siffran säger när den inte är hela sanningen',async()=>{
 const {app,api}=await loadBackground();
 inboxAccount(api);
 let calls=0;const real=api.messages.query;
 api.messages.query=async q=>{calls++;return real(q);};
 fakeEngineWithRules(app);
 const tight=await app.scanInbox({limit:2});
 assert.equal(calls,1,'en läsning räcker för en inkorg');
 assert.equal(tight.scanned,4);
 assert.equal(tight.capped,true,'taket rapporteras i stället för att låtsas');
 const again=await app.scanInbox({limit:2});
 assert.equal(calls,1,'cachen används – Inkorgen läses inte om för varje bokstav');
 assert.equal(again.capped,true);
 const roomy=await app.scanInbox();
 assert.equal(calls,2,'ett större tak kräver en ny läsning');
 assert.equal(roomy.capped,false,'allt ryms och siffran är hela sanningen');
 const forced=await app.scanInbox({force:true});
 assert.equal(calls,3,'force läser om Inkorgen');
 assert.equal(forced.capped,false);
 app.invalidateScan();
 await app.scanInbox();
 assert.equal(calls,4,'efter en flyttning läses Inkorgen om');
 const hints=await app.inboxHints({force:true});
 assert.equal(calls,5,'↻-knappen läser om allt');
 assert.equal(hints.capped,false);
 const cached=await app.inboxHints();
 assert.equal(calls,5,'förslagen återanvänder samma läsning');
 assert.equal(cached.scanned,4);
});

test('förslagen räcker till "visa fler" – bakgrunden skickar fler än de åtta som visas',async()=>{
 const {app,api}=await loadBackground();
 inboxAccount(api);
 const messages=[];let id=0;
 for(let i=0;i<12;i++)for(let j=0;j<2;j++)messages.push({id:++id,author:'Avsändare <info@domain'+i+'.se>',subject:'Nyhet nummer '+i,folder:{id:'inbox',accountId:'a'},read:true});
 api.messages.query=async()=>({id:null,messages});
 fakeEngineWithRules(app);
 const hints=await app.inboxHints();
 assert.equal(hints.senders.length,12,'tolv avsändare, varav de åtta första visas direkt');
 assert.ok(hints.senders.length>8,'fler än gränssnittet visar, alltså finns "visa fler" att klicka på');
 assert.equal(hints.words.length>0,true,'ämnesorden följer med som förut');
});

test('quickRule skapar, validerar och sparar en färdig regel',async()=>{
 const {app,api}=await loadBackground();
 inboxAccount(api);
 const engine=fakeEngineWithRules(app);
 const res=await app.handle({type:'quickRule',revision:0,field:'domain',value:'klarna.se',target:'fin',sourceAccount:'a'});
 assert.ok(res.ruleId,'regeln får ett id');
 assert.equal(engine.config.rules.length,1);
 const rule=engine.config.rules[0];
 assert.deepEqual(rule.conditions,[{field:'domain',op:'equals',value:'klarna.se'}]);
 assert.equal(rule.name,'klarna.se','namnet blir det man valde');
 assert.equal(rule.target,'fin');
 assert.equal(rule.source,'inbox','källan blir Inkorgen');
 assert.equal(rule.sourceAccount,'a');
 assert.equal(rule.readFilter,'both','olästa mejl får flyttas som standard');
 assert.equal(rule.unreadAction,'keep');
 assert.equal(rule.enabled,true);
 assert.equal(engine.config.revision,1,'sparningen höjer revisionen');
 assert.equal(engine.config.rulesVersion,1,'cachen läses om efter en ny regel');
 assert.equal(res.snapshot.config.rules.length,1);
 assert.ok(app.logs.some(l=>l.event==='rules_saved'),'sparningen syns i loggen');
});

test('quickRule vägrar en målmapp som inte finns',async()=>{
 const {app,api}=await loadBackground();
 inboxAccount(api);
 fakeEngineWithRules(app);
 await assert.rejects(()=>app.handle({type:'quickRule',revision:0,field:'domain',value:'x.se',target:'saknas'}),
  err=>err.code==='choose_target');
});

test('ett svep som inte blir klart i tid svarar "pågår redan" i stället för nollor',async()=>{
 const {app,tick}=await loadBackground();
 fakeEngine(app,{sweeping:1}); /* ett svep som aldrig blir klart */
 const r=await tick.settle(app.runAllRules(),150);
 assert.equal(r.busy,true);
 assert.equal(r.scanned,0);
 assert.equal(errorLogs(app).length,0);
});

test('ett automatiskt svep som misslyckas vid start försöker om i tysthet',async()=>{
 const {app,tick}=await loadBackground();
 let first=true;
 fakeEngine(app,{sweepAll:async()=>{if(first){first=false;throw new C.RuleError('sweep_error');}return {scanned:7,queued:2,deferred:0,searchedFolders:5,skippedFolders:0,emptyFolders:0,cachedFolders:3};}});
 const r=await tick.settle(app.autoSweep());
 assert.equal(r.scanned,7,'andra försöket lyckas');
 assert.equal(r.skipped,undefined);
 assert.equal(errorLogs(app).length,0,'ett övergående startfel ska inte larma');
});

test('först efter ett andra misslyckande skrivs en läsbar felrad',async()=>{
 const {app,tick}=await loadBackground();
 const engine=fakeEngine(app,{sweepAll:async()=>{throw new C.RuleError('sweep_error');}});
 const r=await tick.settle(app.autoSweep());
 assert.equal(r.skipped,'error');
 assert.equal(r.code,'sweep_error');
 assert.equal(engine.fault,'','motorn ska inte stoppas av ett misslyckat svep');
 const rows=errorLogs(app);
 assert.equal(rows.length,1,'exakt en felrad, inte en storm');
 const text=rows[0].data.detail;
 assert.match(text,/^Automatiskt svep misslyckades \(sweep_error\)/);
 assert.ok(text.includes('kontrollera att regelns käll- och målmappar'),'texten ska gå att läsa och förstå: '+text);
 assert.ok(!/^svep_misslyckades code=/.test(text),'råa nycklar ska inte läckas till loggen');
});

test('villkor importeras in i en regel som redan finns',async()=>{
 const {app,api}=await loadBackground();
 inboxAccount(api);
 const existing=C.validateRule({id:'r9',name:'Webbsupport',enabled:true,source:'inbox',sourceAccount:'a',target:'fin',match:'all',readFilter:'read',
  conditions:[{field:'subject',op:'contains',value:'WordPress'}],branches:[]});
 const engine=fakeEngineWithRules(app,{config:{schema:1,revision:3,rulesVersion:2,paused:false,dryRun:true,moveMode:'read',hourly:true,sweepMinutes:60,
  newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,rules:[existing]}});
 const res=await app.handle({type:'importConditions',revision:3,ruleId:'r9',text:'wordpress@limoeurope.com\nfortnox.se'});
 assert.equal(res.added,2);
 assert.equal(res.skipped,0);
 assert.equal(res.match,'any','flera avsändare kopplas med minst ett av villkoren');
 const saved=engine.config.rules[0];
 assert.equal(saved.conditions.length,3,'det gamla villkoret är kvar');
 assert.deepEqual(saved.conditions[0],{field:'subject',op:'contains',value:'WordPress'});
 assert.deepEqual(saved.conditions[1],{field:'sender',op:'equals',value:'wordpress@limoeurope.com'});
 assert.deepEqual(saved.conditions[2],{field:'domain',op:'equals',value:'fortnox.se'});
 assert.equal(saved.target,'fin','målmappen rörs inte');
 assert.equal(saved.readFilter,'read','läsläget rörs inte');
 assert.equal(saved.name,'Webbsupport','namnet rörs inte');
 assert.equal(engine.config.revision,4,'sparningen höjer revisionen');
 assert.equal(engine.config.rulesVersion,3,'cachen läses om så gamla mejl matchas av det nya villkoret');
 assert.ok(app.logs.some(l=>l.event==='rules_saved'));
});

/* Verifierad öppning: realistiska tab-ID:n, meddelandehuvud och MIME-innehåll. */
function unreadEngine(app,over={}){
 return fakeEngine(app,{records:new Map(),config:{...C.defaults(),dryRun:false,moveMode:'direct',rules:[{id:'r1',enabled:true,name:'Mejl',unreadAction:'window',openTiming:'after'}]},...over});
}
function windowApi(api,app){
 const message={id:99,folder:{id:'fin',accountId:'a'},headerMessageId:'<h@x>',read:false,date:new Date('2026-10-08'),size:100,author:'a@example.se',subject:'Hej'};
 const tabs=new Map(),opened=[],removed=[],updated=[];
 api.messages.query=async q=>({messages:q.folderId===message.folder.id&&q.headerMessageId===message.headerMessageId?[{...message}]:[]});
 api.messages.get=async id=>{if(id!==message.id)throw Error('old id');return {...message};};
 api.messages.getFull=async()=>({headers:{subject:['Hej']},parts:[{contentType:'text/plain',body:'Innehållet'}]});
 api.messages.update=async(id,patch)=>{updated.push({id,patch});Object.assign(message,patch);};
 api.tabs.query=async()=>[...tabs.values()];
 api.tabs.remove=async id=>{removed.push(id);tabs.delete(id);};
 api.messageDisplay.open=async args=>{opened.push(args);const tab={id:10+opened.length,windowId:100+opened.length,type:'messageDisplay'};tabs.set(tab.id,tab);return tab;};
 api.messageDisplay.getDisplayedMessages=async id=>({messages:tabs.has(id)?[{...message}]:[]});
 const fixture={message,tabs,opened,removed,updated,readerReady:true};
 api.runtime.id='test-addon';api.runtime.getURL=p=>'moz-extension://test/'+p;
 api.windows.create=async args=>{
  opened.push(args);const tab={id:10+opened.length,windowId:100+opened.length,type:'content',url:args.url};tabs.set(tab.id,tab);
  const token=args.url.split('#')[1],sender={id:api.runtime.id,url:args.url,tab};
  await app.readerRequest({type:'readerData',token},sender);
  if(fixture.readerReady)await app.readerRequest({type:'readerReady',token},sender);
  return {id:tab.windowId,tabs:[tab]};
 };
 api.windows.remove=async id=>{for(const tab of tabs.values())if(tab.windowId===id){removed.push(tab.id);tabs.delete(tab.id);app.windowClosed(tab.id);}};
 return fixture;
}
test('efter: öppnar mål-ID först efter entydigt mål, tom källa och läsbart innehåll',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 let attempts=0;const query=api.messages.query;
 api.messages.query=async q=>{if(q.folderId==='fin'&&++attempts<3)return {messages:[]};return query(q);};
 const id=await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+new Date('2026-10-08')),100);
 assert.equal(id,99);assert(attempts>=3);assert.deepEqual(JSON.parse(JSON.stringify(w.opened)),[{messageId:99,location:'window'}]);
 assert(app.logs.some(x=>/verifierat visat/.test(x.data.detail)));assert.equal(app.mailWindows.size,1);
});
test('efter: kopia kvar i källan är inte en verifierad flytt',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 const query=api.messages.query;api.messages.query=async q=>q.folderId==='inbox'?{messages:[{...w.message,id:7,folder:{id:'inbox'}}]}:query(q);
 assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+new Date('2026-10-08')),100),null);assert.equal(w.opened.length,0);
});
test('efter: okänd källstatus, saknat mål och tvetydigt Message-ID öppnar inget',async()=>{
 for(const mode of ['source-error','missing','duplicate','paged']){
  const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);const query=api.messages.query;
  api.messages.query=async q=>{
   if(mode==='source-error'&&q.folderId==='inbox')throw Error('offline');
   if(q.folderId==='fin'&&mode==='missing')return {messages:[]};
   if(q.folderId==='fin'&&mode==='duplicate')return {messages:[w.message,{...w.message,id:100}]};
   if(q.folderId==='fin'&&mode==='paged')return {id:'more',messages:[w.message]};return query(q);
  };
  assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+new Date('2026-10-08')),100),null,mode);assert.equal(w.opened.length,0,mode);
 }
});
test('efter: oläsbar kropp eller återanvänt sessions-ID får aldrig öppnas',async()=>{
 for(const mode of ['body-error','empty-api','reused-id']){
  const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
  if(mode==='body-error')api.messages.getFull=async()=>{throw Error('offline');};
  if(mode==='empty-api')api.messages.getFull=async()=>[];
  if(mode==='reused-id')api.messages.get=async()=>({...w.message,headerMessageId:'<different@x>'});
  assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+new Date('2026-10-08')),100),null);assert.equal(w.opened.length,0);
 }
});
test('tomt eller felaktigt mejlfönster stängs och ger aldrig ett falskt visningskvitto',async()=>{
 for(const wrong of [false,true]){
  const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
  api.messageDisplay.getDisplayedMessages=async()=>wrong?[{...w.message,id:500}]:[];
  assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+new Date('2026-10-08')),150),null);
  assert.equal(w.opened.length,1);assert.deepEqual(w.removed,[11]);assert.equal(app.mailWindows.size,0);
  assert(!app.logs.some(x=>/verifierat visat/.test(x.data.detail)));
 }
});
test('fel vid öppning ger ingen global headerMessageId-reservväg',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);let calls=0;
 api.messageDisplay.open=async args=>{calls++;assert.equal(args.messageId,99);assert.equal(args.headerMessageId,undefined);throw Error('gone');};
 assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+new Date('2026-10-08')),100),null);assert.equal(calls,1);assert.equal(w.removed.length,0);
});
test('read/keep och popup-skydd behålls efter verifierad flytt',async()=>{
 for(const mode of ['read','keep','sweep','queue']){
  const {app,tick,api}=await loadBackground();const w=windowApi(api,app);const e=unreadEngine(app);
  e.config.rules[0].unreadAction=['read','keep'].includes(mode)?mode:'window';
  if(mode==='sweep')e.sweeping=1;if(mode==='queue')e.pending=new Map([[1,{}],[2,{}],[3,{}],[4,{}]]);
  assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+new Date('2026-10-08')),100),99);assert.equal(w.opened.length,0);
  await tick.flush(20);assert(w.updated.some(x=>x.patch.read===(mode==='read')));
 }
});
test('före: källa öppnas och klartecken ges först när det verifierade fönstret stängts',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);
 const record={key:'job',ruleId:'r1'};e.records.set('job',record);
 assert.equal(await tick.settle(app.beforeMove(w.message,record),100),false);assert.equal(app.beforeWindows.get('job').confirmed,true);
 assert.equal(await app.beforeMove(w.message,record),false);assert.equal(w.opened.length,1);
 w.tabs.delete(11);app.windowClosed(11);
 assert.equal(await app.beforeMove(w.message,record),true);assert.equal(w.opened.length,1);
});
test('1.0.61: obekräftad visning lämnar fönstret öppet – ingen flytt, inget stopp, inget nytt fönster',async()=>{
 const {app,tick,api}=await loadBackground();app.watchReader=()=>{};/* minutgränsen (1.0.64) testas separat */const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);e.records.set('job',{});
 w.readerReady=false;
 assert.equal(await tick.settle(app.beforeMove(w.message,{key:'job',ruleId:'r1'}),100),false);
 assert.equal(e.fault,'','bevakningen stoppas inte');assert.deepEqual(w.removed,[],'fönstret stängs inte av SortBro');assert.equal(app.beforeWindows.size,0,'ingen flytt godkänd');
 assert(app.logs.some(l=>/lamnas oppet tills du stanger det/.test(l.data?.detail||'')));
 assert.equal(await tick.settle(app.beforeMove(w.message,{key:'job',ruleId:'r1'}),100),false);assert.equal(w.opened.length,1,'inget nytt fönster medan det är öppet');
 /* Mejltexten visas sent: visningen bekräftas, flytten väntar på att du stänger. */
 const [token,entry]=[...app.readers.entries()][0];
 await app.readerRequest({type:'readerReady',token},{id:api.runtime.id,url:api.runtime.getURL('reader.html')+'#'+token,tab:{id:entry.tabId}});
 await tick.flush(20);
 assert.equal(app.beforeWindows.get('job')?.confirmed,true,'sen visning bekräftas');assert.equal(app.beforeWindows.get('job')?.closed,false);
 assert.equal(await tick.settle(app.beforeMove(w.message,{key:'job',ruleId:'r1'}),100),false,'flyttas inte förrän du stänger');
 app.windowClosed(entry.tabId);
 assert.equal(await tick.settle(app.beforeMove(w.message,{key:'job',ruleId:'r1'}),100),true,'du stängde: nu får mejlet flyttas');
});
test('före: högst ett källfönster åt gången – även mitt under ett svep (1.0.54)',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);e.records.set('a',{});e.records.set('b',{});
 e.sweeping=1;
 await tick.settle(app.beforeMove(w.message,{key:'a'}));assert.equal(w.opened.length,1,'fönstret öppnas trots pågående svep');
 assert.equal(await app.beforeMove(w.message,{key:'b'}),false);assert.equal(w.opened.length,1,'men aldrig två samtidigt');e.sweeping=0;
});
test('fönsterstatus som inte går att läsa behandlas inte som ett stängt fönster',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+new Date('2026-10-08')));
 api.tabs.query=async()=>{throw Error('unknown');};assert.equal(await app.windowOpen(w.message),true);
});

test('startraden och loggfilen bär både tilläggets och Thunderbirds version',async()=>{
 const api=stubApi();
 api.runtime.getBrowserInfo=async()=>({name:'Thunderbird',version:'140.4.2'});
 const downloaded=[];
 let logText='',technicalText='',capture='';
 api.__captureBlob=blob=>{capture=String(blob?.parts?.[0]||'');return 'blob:x';};
 api.downloads.download=async arg=>{downloaded.push(arg);if(arg.filename.endsWith('/lasfilter-logg.txt'))technicalText=capture;if(arg.filename.endsWith('/sortbro-aktivitet.txt'))logText=capture;return 1;};
 const {app,tick}=await loadBackground(api);
 fakeEngineWithRules(app,{config:{schema:1,revision:0,rulesVersion:0,paused:false,dryRun:true,moveMode:'read',hourly:true,sweepMinutes:60,newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,rules:[]}});
 assert.equal(await app.readTbVersion(),'140.4.2','Thunderbirds version läses in');
 app.log('debug',0,app.startDetail());
 const start=app.logs.find(l=>/thunderbird /.test(l.data?.detail||''));
 assert.ok(start,'versionsraden hamnar i loggen');
 assert.match(start.data.detail,/thunderbird 140\.4\.2/,'Thunderbirds version står i raden');
 assert.match(start.data.detail,/sortbro /,'tilläggsversionen står där också');
 assert.equal(start.event,'debug','raden är en debug-rad – bara de bär detaljtext');
 app.scheduleTextLog();
 await tick.flush(20);
 await tick.settle(Promise.resolve(),20);
 const logs=[...new Set(downloaded.map(d=>d.filename))].filter(f=>/lasfilter-logg\.txt$/.test(f));
 assert.deepEqual(logs,['Lasfilter/logs/lasfilter-logg.txt'],'loggfilen skrivs till logs-mappen, inte löst i appmappen');
 assert.match(technicalText,/Thunderbird: 140\.4\.2/,'loggfilens huvud visar Thunderbirds version');
 assert.match(technicalText,/sortbro /,'och startraden med båda versionerna finns i filen');
 assert.match(logText,/SORTBRO – AKTIVITETSLOGG/,'den läsbara aktivitetsloggen skrivs också');
});

test('utan svar om Thunderbirds version skrivs raden ändå, utan att ljuga',async()=>{
 const api=stubApi();
 api.runtime.getBrowserInfo=async()=>{throw new Error('inte tillgängligt');};
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app);
 assert.equal(await app.readTbVersion(),'','ingen version kunde läsas');
 app.log('debug',0,app.startDetail());
 const start=app.logs.find(l=>/thunderbird /.test(l.data?.detail||''));
 assert.ok(start,'versionsraden hamnar i loggen ändå');
 assert.match(start.data.detail,/thunderbird okand/,'okänd version skrivs som okänd');
 assert.match(start.data.detail,/sortbro /,'tilläggsversionen är med ändå');
});

test('importen vägrar dubbletter, tom text och okänd regel',async()=>{
 const {app,api}=await loadBackground();
 inboxAccount(api);
 const existing=C.validateRule({id:'r9',name:'Klarna',enabled:true,source:'inbox',sourceAccount:'a',target:'fin',match:'any',
  conditions:[{field:'domain',op:'equals',value:'klarna.se'}],branches:[]});
 fakeEngineWithRules(app,{config:{schema:1,revision:0,rulesVersion:0,paused:false,dryRun:true,moveMode:'read',hourly:true,sweepMinutes:60,
  newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,rules:[existing]}});
 await assert.rejects(()=>app.handle({type:'importConditions',revision:0,ruleId:'r9',text:'KLARNA.SE'}),err=>err.code==='duplicate_id');
 await assert.rejects(()=>app.handle({type:'importConditions',revision:0,ruleId:'r9',text:'   ,  '}),err=>err.code==='bad_value');
 await assert.rejects(()=>app.handle({type:'importConditions',revision:0,ruleId:'finns-inte',text:'x.se'}),err=>err.code==='bad_id');
});

/* ── Cachen ───────────────────────────────────────────────────────────────
   Mappcachen gör svepen snabba men kan bli gammal. Den töms automatiskt en gång
   i dygnet. Det farliga vore att tömma något annat på vägen: kön, journalen
   eller minnet av redan hanterade mejl. Då kan samma mejl hanteras två gånger. */
function cacheEngine(app,over={}){
 const engine=fakeEngine(app,{folderCache:new Map([['inbox',{total:10,unread:2}],['fin',{total:4,unread:0}]]),
  yearFolderIds:new Map([['fin|2025','y2025']]),
  invalidateFolders(){engine.folderCache.clear();},...over});
 return engine;
}

test('1.0.54: ändrad mappinfo glömmer bara den mappen i cachen',async()=>{
 const api=stubApi();let onInfo=null;
 api.folders.onFolderInfoChanged.addListener=fn=>{onInfo=fn;};
 const {app}=await loadBackground(api);
 const calls=[];const engine=fakeEngine(app,{busy:true,invalidateFolders(ids){calls.push(ids);}});
 assert.equal(typeof onInfo,'function');
 onInfo({id:'fin',accountId:'a'},{unreadMessageCount:1});
 onInfo(undefined,{});
 assert.equal(JSON.stringify(calls),JSON.stringify([['fin'],[null]]),'mapp-id skickas vidare; okänd mapp ger full rensning i motorn');
 assert.ok(engine);
});

test('cachen kan rensas för hand',async()=>{
 const {app}=await loadBackground();
 const engine=cacheEngine(app);
 app.scanCache={at:Date.now(),data:{x:1},limit:0};
 const out=await app.handle({type:'clearCache'});
 assert.equal(out.result.ok,true,'rensningen ska lyckas');
 assert.equal(out.result.folders,2,'antalet mappar som fanns i cachen rapporteras');
 assert.equal(engine.folderCache.size,0,'mappcachen är tömd');
 assert.equal(engine.yearFolderIds.size,0,'årsmapparnas id-karta är tömd');
 assert.equal(app.scanCache.data,null,'sökningen räknas om');
 assert.match(out.result.day,/^\d{4}-\d{2}-\d{2}$/,'dagen sparas som ÅÅÅÅ-MM-DD');
 assert.equal(out.status.cache.on,true,'statusen säger att automatiken är på');
 assert.equal(out.status.cache.at>0,true,'statusen vet när den senast rensades');
});

test('cache-rensningen rör aldrig kön eller minnet av hanterade mejl',async()=>{
 const {app}=await loadBackground();
 const engine=cacheEngine(app,{pending:new Map(),inflight:new Map()});
 engine.pending.set('m1',{});
 engine.records=new Map([['abc',{stage:'attempted'}]]);
 engine.done=new Set(['abc','def']);
 /* Kön är inte tom – då ska rensningen vägra i stället för att röja runt. */
 const busy=await app.handle({type:'clearCache'});
 assert.equal(busy.result.ok,false,'mitt i en flytt rensas ingenting');
 assert.equal(busy.result.reason,'busy');
 assert.equal(engine.folderCache.size,2,'cachen står kvar när det är upptaget');
 assert.equal(engine.done.size,2,'minnet av hanterade mejl är orört');
 engine.pending.clear();
 const r=await app.handle({type:'clearCache'});
 assert.equal(r.result.ok,true,'när kön är tom går det bra');
 assert.equal(engine.done.has('abc'),true,'done rensas aldrig – annars kan ett mejl hanteras två gånger');
 assert.equal(engine.done.size,2,'hela minnet finns kvar');
 assert.equal(engine.records.size,1,'journalen är orörd');
});

test('cachen rensas automatiskt en gång per dygn, inte oftare',async()=>{
 const {app,tick}=await loadBackground();
 cacheEngine(app);
 app.lastCacheDay='';
 app.lastCacheClear=0;
 const first=app.maybeClearCache();
 assert.equal(first.ok,true,'första kontrollen på dygnet rensar');
 assert.equal(app.lastCacheDay,app.cacheDayOf(),'dagens datum sparas');
 const second=app.maybeClearCache();
 assert.equal(second,null,'samma dygn rensas inte igen');
 /* En ny dag (som om dygnet gått) ska rensa igen. */
 app.lastCacheDay='2000-01-01';
 const third=app.maybeClearCache();
 assert.equal(third.ok,true,'en ny dag rensar igen');
});

test('avstängd automatisk rensning rör ingenting, men knappen fungerar',async()=>{
 const {app}=await loadBackground();
 const engine=cacheEngine(app);
 engine.config={...engine.config,autoClear:false};
 app.lastCacheDay='';
 app.lastCacheClear=0;
 assert.equal(app.maybeClearCache(),null,'avstängd automatisk rensning gör ingenting');
 assert.equal(engine.folderCache.size,2,'cachen står kvar');
 const manual=await app.handle({type:'clearCache'});
 assert.equal(manual.result.ok,true,'den manuella knappen fungerar ändå');
 assert.equal(engine.folderCache.size,0,'och tömmer cachen');
 assert.equal(app.snapshot().cache.on,false,'statusen säger att automatiken är av');
});

/* ── Hela vägen: bakgrunden + den riktiga motorn + lagringen ───────────── */

test('äldre konfiguration med brake=true tillåter över 50 träffar vid start',async()=>{
 const Engine=require(path.join(ROOT,'addon','engine.js'));
 const api=stubApi();
 const inbox=[];
 for(let i=1;i<=60;i++)inbox.push({id:i,read:true,folder:{id:'inbox',accountId:'a'},
  author:'Butik <butik@lojal.se>',subject:'Din order '+i,date:new Date('2026-10-01T08:00:00Z'),size:1000,headerMessageId:'m'+i+'@lojal.se'});
 const root={id:'root',accountId:'a',isRoot:true,name:'',specialUse:[],subFolders:[
  {id:'inbox',accountId:'a',name:'Inkorg',specialUse:['inbox'],subFolders:[]},
  {id:'fin',accountId:'a',name:'Fakturor',specialUse:[],subFolders:[]}]};
 api.accounts.list=async()=>[{id:'a',rootFolder:root}];
 api.folders.get=async id=>({id,accountId:'a',name:id,specialUse:[]});
 api.folders.getFolderCapabilities=async()=>({canAddMessages:true,canDeleteMessages:true});
 api.messages.query=async q=>({messages:q.folderId==='inbox'?inbox:[]});
 api.messages.get=async id=>structuredClone(inbox.find(m=>m.id===id));
 api.messages.continueList=async()=>({messages:[]});
 api.messages.abortList=async()=>{};
 api.tabs.query=async()=>[];
 const stored={brake:{r1:[1,2,3]},config:{...C.defaults(),restOn:false,dryRun:true,brake:true,hourly:false,
  rules:[{id:'r1',name:'Lojal',enabled:true,scope:'folder',source:'inbox',sourceAccount:'',target:'fin',match:'all',readFilter:'both',unreadAction:'keep',yearFolders:false,branches:[],conditions:[{field:'domain',op:'equals',value:'lojal.se'}]}]}};
 api.storage={local:{get:async keys=>{const out={};for(const k of [].concat(keys||[]))if(k in stored)out[k]=stored[k];return out;},set:async o=>{Object.assign(stored,o);}}};
 const {app,tick}=await loadBackground(api,{LasEngine:Engine});
 /* Låt startens svep köra klart. */
 await tick.flush(50);
 const snap=await app.handle({type:'status'});
 assert.equal(snap.brakeHolds,undefined);
 assert.equal(snap.config.brake,undefined);
 assert.equal(snap.stats.simulated,60,'alla 60 provsorteras trots det äldre brake-fältet');
 assert.equal(app.logs.some(l=>l.event==='brake'),false);
 assert.equal(app.engine.pending.size,0);
 assert.equal(app.engine.fault,'');
});

/* ── Veckovis säkerhetskopia + manuell knapp ───────────────────────────── */

test('veckonyckeln följer ISO 8601: måndag till söndag hör till samma vecka',async()=>{
 const {app}=await loadBackground();
 assert.equal(app.weekKey(new Date('2026-10-19T12:00:00Z')),'2026-W43','måndag');
 assert.equal(app.weekKey(new Date('2026-10-25T12:00:00Z')),'2026-W43','söndag samma vecka');
 assert.equal(app.weekKey(new Date('2026-10-26T12:00:00Z')),'2026-W44','nästa måndag');
 assert.equal(app.weekKey(new Date('2027-01-04T12:00:00Z')),'2027-W01','första veckan i ett nytt år');
 assert.equal(app.weekKey(new Date('2026-01-01T12:00:00Z')),'2026-W01','årets första dag');
 assert.equal(app.weekKey(new Date('2026-12-31T12:00:00Z')),'2026-W53','ett år med 53 veckor');
});

test('en ny veckokopia skrivs när veckan byts – och bara en per vecka',async()=>{
 const {api,written}=backupApi();
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app,{config:backupConfig([exportRule])});
 /* Första körningen skriver senaste + veckokopia. */
 const first=await app.autoBackup();
 assert.equal(first.written,true);
 assert.match(first.dated,/sortbro-regler-\d{4}-\d{2}-\d{2}\.json$/,'veckokopian har datum i namnet');
 const week1=first.week;
 assert.equal(app.lastBackupWeek,week1);
 const countAfterFirst=written.length;
 /* Samma vecka igen: ingen ny fil. */
 const again=await app.autoBackup();
 assert.equal(again.written,false,'redan skrivet den här veckan');
 assert.equal(written.length,countAfterFirst);
 /* Nästa vecka: en ny daterad kopia. */
 app.lastBackupWeek='2020-W01';
 const next=await app.autoBackup();
 assert.equal(next.written,true,'ny vecka ger en ny kopia');
 assert.equal(written.length,countAfterFirst+2,'senaste + veckokopia skrivs');
 assert.notEqual(next.week,'2020-W01');
});

test('veckan sparas i lagringen så en omstart inte skriver en extra kopia',async()=>{
 const {api}=backupApi();
 const stored={};
 api.storage={local:{get:async keys=>{const out={};for(const k of [].concat(keys||[]))if(k in stored)out[k]=stored[k];return out;},set:async obj=>{Object.assign(stored,obj);}}};
 const {app,tick}=await loadBackground(api);
 fakeEngineWithRules(app,{config:backupConfig([exportRule])});
 await app.autoBackup();
 assert.match(String(stored.backupWeek),/^\d{4}-W\d{2}$/,'veckan skrivs till lagringen');
 /* En ny session läser tillbaka veckan och avstår från att skriva igen. */
 const week=stored.backupWeek;
 const second=await loadBackground(api);
 assert.equal(second.app.lastBackupWeek,week,'veckan läses tillbaka vid start');
 const skip=await second.app.autoBackup();
 assert.equal(skip.written,false,'ingen ny kopia samma vecka efter omstart');
 assert.equal(skip.reason,'not_due','veckan är redan gjord');
 assert.equal(skip.week,week,'samma vecka');
 await tick.flush(20);
});

test('veckokopian skrivs även om Thunderbird står öppen i veckor',async()=>{
 const {api,written}=backupApi();
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app,{config:backupConfig([exportRule])});
 await app.autoBackup({force:true});
 const after=written.length;
 /* Samma vecka: pulsen ska inte göra något. */
 assert.equal(app.maybeWeeklyBackup(),null,'ingen kopia inom samma vecka');
 await app.maybeWeeklyBackup();
 /* Ny vecka utan omstart: pulsen ser det och schemalägger kopian. */
 app.lastBackupWeek='2020-W01';
 app.lastBackupTry=0;
 assert.equal(app.maybeWeeklyBackup(),true,'en ny vecka upptäcks av pulsen');
 assert.equal(app.lastBackupTry>0,true,'försöket bokförs så det inte upprepas varje minut');
 /* Ett försök som inte hann skriva görs inte om direkt – högst en gång i timmen. */
 app.lastBackupWeek='2019-W01';
 assert.equal(app.maybeWeeklyBackup(),null,'inget nytt försök direkt efter ett misslyckat');
 assert.equal(written.length,after,'ingenting skrevs av pulsen i sig');
});

test('veckokopian stängs av med rutan, men pulsen frågar aldrig när den är av',async()=>{
 const {api}=backupApi();
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app,{config:backupConfig([exportRule])});
 app.engine.config={...app.engine.config,autoBackup:false};
 app.lastBackupWeek='2019-W01';
 app.lastBackupTry=0;
 assert.equal(app.maybeWeeklyBackup(),null,'avstängd ruta ger ingen veckokoll');
});

test('knappen Backa upp reglerna nu skriver båda filerna direkt, även mitt i veckan',async()=>{
 const {api,written}=backupApi();
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app,{config:backupConfig([exportRule])});
 await app.autoBackup({force:true});
 const after=written.length;
 /* Mitt i veckan, inget har ändrats – knappen ska ändå skriva. */
 const forced=await app.handle({type:'backupNow'});
 assert.equal(forced.written,true,'knappen skriver direkt');
 assert.equal(written.length,after+2,'både senaste filen och veckokopian skrivs');
 assert.match(forced.filename,/sortbro-regler-backup\.json$/);
 assert.match(forced.dated,/sortbro-regler-\d{4}-\d{2}-\d{2}\.json$/);
});

test('knappen fungerar även när den automatiska rutan är avstängd',async()=>{
 const {api,written}=backupApi();
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app,{config:backupConfig([exportRule])});
 app.engine.config={...app.engine.config,autoBackup:false};
 const off=await app.autoBackup();
 assert.equal(off.reason,'off','automatiken är av');
 const before=written.length;
 const forced=await app.handle({type:'backupNow'});
 assert.equal(forced.written,true,'knappen är manuell och tar inte hänsyn till rutan');
 assert.equal(written.length,before+2,'båda filerna skrivs');
});

test('veckokopior behålls i tolv veckor',async()=>{
 const {app}=await loadBackground();
 assert.equal(app.backupKeepWeeks,12,'tolv veckor sparas');
});

/* ── "Varför ligger det här mejlet här?" ──────────────────────────────── */

test('uppslaget svarar med mappnamn i klartext, inte bara id',async()=>{
 const {app}=await loadBackground();
 const engine=fakeEngineWithRules(app,{config:{schema:1,revision:0,rulesVersion:0,paused:false,dryRun:false,moveMode:'read',hourly:false,sweepMinutes:60,
  newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,brake:true,
  rules:[{id:'r1',name:'Fakturor',enabled:true,scope:'folder',source:'inbox',sourceAccount:'',target:'fin',match:'all',readFilter:'read',unreadAction:'keep',yearFolders:false,branches:[],conditions:[{field:'domain',op:'equals',value:'x.se'}]}]},
  displayed:async()=>new Set()});
 app.folderList=async()=>[{id:'inbox',accountId:'a',accountName:'Jobb',name:'Inkorg',label:'Jobb · Inkorg'},
  {id:'fin',accountId:'a',accountName:'Jobb',name:'Fakturor',label:'Jobb · Fakturor'}];
 const out=await app.handle({type:'whyHere',message:{id:1,read:true,folder:{id:'inbox',accountId:'a'},author:'Anna <anna@x.se>',subject:'Faktura 1',date:new Date(),size:900,headerMessageId:'h@x'}});
 assert.equal(out.winner,'r1','regeln hittas');
 assert.equal(out.winnerTarget,'fin');
 assert.equal(out.winnerName,'Jobb · Fakturor','målmappen skrivs i klartext');
 assert.equal(out.message.folderName,'Jobb · Inkorg','och källmappen likaså');
 assert.equal(out.message.subject,'Faktura 1','ämnet följer med');
 assert.equal(out.rules[0].conditions[0].actual,'x.se','regelinspektören får det faktiska värdet');
 assert.equal(out.rules[0].decision,'ready','och en tydlig slutsats');
 assert.equal(engine.config.rules.length,1);
});

test('uppslaget använder markerat mejl när inget skickas in',async()=>{
 const {app,api}=await loadBackground();
 fakeEngineWithRules(app,{config:{schema:1,revision:0,rulesVersion:0,paused:false,dryRun:false,moveMode:'read',hourly:false,sweepMinutes:60,
  newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,brake:true,rules:[]},displayed:async()=>new Set()});
 const picked={id:7,read:true,folder:{id:'inbox',accountId:'a'},author:'Bo <bo@x.se>',subject:'Hej',date:new Date(),size:10,headerMessageId:'p@x'};
 api.tabs.query=async()=>[{id:1,type:'mail',active:true}];
 api.tabs.get=async()=>({id:1,type:'mail'});
 api.mailTabs.getSelectedMessages=async()=>({messages:[{id:7}]});
 api.messages.get=async()=>picked;
 const out=await app.handle({type:'whyHere'});
 assert.equal(out.message.subject,'Hej','det markerade mejlet läses');
 assert.equal(out.winner,'','inga regler – ingen vinnare');
 assert.equal(out.rules.length,0);
});

test('uppslaget avvisar när inget mejl är markerat',async()=>{
 const {app,api}=await loadBackground();
 fakeEngineWithRules(app,{displayed:async()=>new Set()});
 api.tabs.query=async()=>[];
 await assert.rejects(()=>app.handle({type:'whyHere'}),'inget markerat mejl');
});

/* ── Provkörning och "lär av din flytt" ─────────────────────────────────── */
function storeApi(){
 const api=stubApi();
 const stored={};
 api.storage={local:{get:async keys=>{const out={};for(const k of [].concat(keys||[]))if(k in stored)out[k]=stored[k];return out;},set:async obj=>{Object.assign(stored,obj);}}};
 return {api,stored};
}
const trialRule=over=>C.validateRule({id:'r1',name:'Fakturor',enabled:true,scope:'account',source:'inbox',sourceAccount:'a',target:'fin',
 match:'all',readFilter:'default',unreadAction:'default',conditions:[{field:'domain',op:'equals',value:'klarna.se'}],branches:[],...over});

test('provkörning: aktivera, förläng och stäng av',async()=>{
 const {api}=storeApi();
 const {app,tick}=await loadBackground(api);
 const rule=trialRule({trialUntil:Date.now()-1000});
 fakeEngineWithRules(app,{config:{schema:1,revision:0,rulesVersion:0,paused:false,dryRun:false,moveMode:'read',hourly:true,sweepMinutes:60,
  newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,rules:[rule]}});
 app.engine.clearTrial=()=>{};app.engine.trialList=()=>({});
 const act=await tick.settle(app.handle({type:'trialResolve',ruleId:'r1',action:'activate'}));
 assert.equal(act.rule.trialUntil,0,'aktiverad regel har ingen provkörning kvar');
 assert.equal(act.rule.enabled,true);
 const ext=await tick.settle(app.handle({type:'trialResolve',ruleId:'r1',action:'extend'}));
 assert.ok(ext.rule.trialUntil>Date.now()+6*86400000,'förlängningen är en vecka');
 assert.equal(ext.rule.enabled,true);
 const off=await tick.settle(app.handle({type:'trialResolve',ruleId:'r1',action:'off'}));
 assert.equal(off.rule.enabled,false,'avstängd regel flyttar inget');
 assert.equal(off.rule.trialUntil,0);
});

test('provkörningen syns i statusen med dagar kvar',async()=>{
 const {api}=storeApi();
 const {app}=await loadBackground(api);
 const rule=trialRule({trialUntil:Date.now()+2*86400000});
 fakeEngineWithRules(app,{config:{schema:1,revision:0,rulesVersion:0,paused:false,dryRun:false,moveMode:'read',hourly:true,sweepMinutes:60,
  newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,rules:[rule]}});
 app.engine.trialCount=()=>4;
 const snap=app.snapshot();
 assert.equal(snap.trials.length,1);
 assert.equal(snap.trials[0].active,true);
 assert.equal(snap.trials[0].left,2);
 assert.equal(snap.trials[0].count,4,'räkningen följer med till gränssnittet');
});

test('inlärda flyttar: gamla och trasiga poster rensas',async()=>{
 const {app}=await loadBackground();
 const now=Date.now();
 const clean=app.cleanLearned({off:false,entries:[
  {domain:'klarna.se',source:'inbox',target:'fin',count:3,first:now,last:now},
  {domain:'gammal.se',source:'inbox',target:'fin',count:9,first:now-30*86400000,last:now-30*86400000},
  {domain:'utan-mapp.se',source:'',target:'fin',count:2,first:now,last:now},
  {domain:'<script>',source:'inbox',target:'fin',count:2,first:now,last:now}
 ],snooze:{}});
 assert.equal(clean.entries.length,1,'bara den färska, giltiga posten blir kvar');
 assert.equal(clean.entries[0].domain,'klarna.se');
});

test('lär av din flytt: egen flytt räknas, vår egen räknas inte',async()=>{
 const {api}=storeApi();
 const {app,tick}=await loadBackground(api);
 fakeEngineWithRules(app);
 const before={messages:[{id:1,author:'A <a@klarna.se>',folder:{id:'inbox'}},{id:2,author:'B <b@klarna.se>',folder:{id:'inbox'}}]};
 const after={messages:[{id:11,folder:{id:'fin',specialUse:[]}},{id:12,folder:{id:'fin',specialUse:[]}}]};
 await tick.settle(app.learnMove(before,after));
 assert.equal(app.learned.entries.length,1);
 assert.equal(app.learned.entries[0].domain,'klarna.se');
 assert.equal(app.learned.entries[0].count,2,'båda mejlen från samma domän räknas');
 await tick.settle(app.learnMove(before,after,{ours:true}));
 assert.equal(app.learned.entries[0].count,2,'SortBros egen flytt räknas aldrig');
});

test('papperskorgen lär inte ut någon regel',async()=>{
 const {api}=storeApi();
 const {app,tick}=await loadBackground(api);
 fakeEngineWithRules(app);
 await tick.settle(app.learnMove({messages:[{id:1,author:'a@klarna.se',folder:{id:'inbox'}}]},{messages:[{id:2,folder:{id:'trash',specialUse:['trash']}}]}));
 assert.equal(app.learned.entries.length,0);
});

test('tre likadana flyttar blir ett förslag – två blir inget',async()=>{
 const {api}=storeApi();
 const {app,tick}=await loadBackground(api);
 fakeEngineWithRules(app);
 const before={messages:[{id:1,author:'a@klarna.se',folder:{id:'inbox'}}]};
 const after={messages:[{id:2,folder:{id:'fin',specialUse:[]}}]};
 await tick.settle(app.learnMove(before,after));
 await tick.settle(app.learnMove(before,after));
 assert.equal(app.learnSuggestions().length,0,'två flyttar är ingen vana');
 await tick.settle(app.learnMove(before,after));
 const list=app.learnSuggestions();
 assert.equal(list.length,1);
 assert.equal(list[0].domain,'klarna.se');
 assert.equal(list[0].target,'fin');
 assert.equal(list[0].key,'klarna.se|fin');
});

test('"inte nu" döljer förslaget och "sluta föreslå" stänger av',async()=>{
 const {api}=storeApi();
 const {app,tick}=await loadBackground(api);
 fakeEngineWithRules(app);
 const before={messages:[{id:1,author:'a@klarna.se',folder:{id:'inbox'}}]};
 const after={messages:[{id:2,folder:{id:'fin',specialUse:[]}}]};
 for(let i=0;i<3;i++)await tick.settle(app.learnMove(before,after));
 assert.equal(app.learnSuggestions().length,1);
 await tick.settle(app.handle({type:'learnSnooze',key:'klarna.se|fin'}));
 assert.equal(app.learnSuggestions().length,0,'"inte nu" döljer förslaget');
 await tick.settle(app.handle({type:'learnOff'}));
 assert.equal(app.learned.off,true);
 assert.equal(app.learnSuggestions().length,0);
});

test('skapa regel av en inlärd flytt',async()=>{
 const {api}=storeApi();
 api.folders.get=async id=>({id,accountId:'a',name:id,specialUse:[]});
 const {app,tick}=await loadBackground(api);
 fakeEngineWithRules(app);
 app.learned={off:false,entries:[{domain:'klarna.se',source:'inbox',target:'fin',count:4,first:Date.now(),last:Date.now()}],snooze:{}};
 const out=await tick.settle(app.handle({type:'learnCreate',key:'klarna.se|fin'}));
 assert.equal(out.rule.conditions[0].field,'domain');
 assert.equal(out.rule.conditions[0].value,'klarna.se');
 assert.equal(out.rule.target,'fin');
 assert.equal(out.rule.sourceAccount,'a');
 assert.equal(out.rule.match,'any','nya inlärda regler använder minst ett villkor');
 assert.equal(out.rule.enabled,true);
 assert.equal(app.learned.entries.length,0,'förslaget försvinner när regeln finns');
});

/* Sidan som var öppen när tillägget uppdaterades kör kvar sin gamla kod och visar
   därför den gamla versionen i sidfoten. Utan behörigheten "tabs" kan bakgrunden
   inte läsa tabbarnas adresser, så den känner igen sidan på versionsmarkeringen
   som varje ärende bär med sig – och laddar om den en gång. */
test('en öppen sida som kör en annan version laddas om',async()=>{
 const api=stubApi();
 let listener=null;
 const reloads=[];
 api.runtime.id='lasfilter@lokala-verktyg.invalid';
 api.runtime.getManifest=()=>({version:'1.0.1'});
 api.runtime.onMessage.addListener=fn=>{listener=fn;};
 api.tabs.reload=async id=>{reloads.push(id);};
 const {app,tick}=await loadBackground(api);
 fakeEngineWithRules(app);
 const sender=tabId=>({id:'lasfilter@lokala-verktyg.invalid',tab:{id:tabId}});
 await tick.settle(listener({type:'status',uiBuild:'1.0.1'},sender(7)));
 assert.deepEqual(reloads,[],'en sida med rätt version rörs inte');
 await tick.settle(listener({type:'status',uiBuild:'1.0.0'},sender(7)));
 assert.deepEqual(reloads,[7],'en sida med äldre version laddas om');
 await tick.settle(listener({type:'status',uiBuild:'1.0.0'},sender(7)));
 assert.deepEqual(reloads,[7],'samma flik laddas bara om en gång');
 await tick.settle(listener({type:'status'},sender(8)));
 assert.deepEqual(reloads,[7,8],'utan versionsmarkering räknas sidan som gammal');
});

/* Tyst omstart: en nedladdad version ska bytas när inget pågår, aldrig mitt i en
   flytt – och aldrig med en fråga till användaren. */
test('en nedladdad version byts tyst när inget pågår',async()=>{
 const api=stubApi();
 let onUpdate=null;
 const reloads=[];
 api.runtime.id='lasfilter@lokala-verktyg.invalid';
 api.runtime.onUpdateAvailable.addListener=fn=>{onUpdate=fn;};
 api.runtime.reload=()=>{reloads.push(1);};
 const {app}=await loadBackground(api);
 const engine=fakeEngineWithRules(app);
 assert.equal(typeof onUpdate,'function','bakgrunden ska lyssna på nya versioner');
 engine.pending.set('m1',{});
 onUpdate({version:'1.0.4'});
 assert.deepEqual(reloads,[],'mitt i en flytt väntar vi');
 assert.equal(app.pendingUpdate,'1.0.4','versionen sparas till dess');
 engine.pending.clear();
 assert.equal(await app.applyPendingUpdate(),true);
 assert.deepEqual(reloads,[1],'när kön är tom byts koden');
 assert.equal(app.pendingUpdate,'','det ska bara hända en gång');
 assert.equal(await app.applyPendingUpdate(),false);
 assert.deepEqual(reloads,[1],'inget mer händer utan ny version');
});

test('en uppdatering som väntar för länge tvingas igenom',async()=>{
 const api=stubApi();
 let onUpdate=null;
 const reloads=[];
 api.runtime.id='lasfilter@lokala-verktyg.invalid';
 api.runtime.onUpdateAvailable.addListener=fn=>{onUpdate=fn;};
 api.runtime.reload=()=>{reloads.push(1);};
 const {app}=await loadBackground(api);
 const engine=fakeEngineWithRules(app);
 engine.sweeping=2;
 onUpdate({version:'1.0.4'});
 assert.deepEqual(reloads,[],'ett svep pågår');
 /* Klockan i sandlådan står still, så "för länge sedan" skrivs som ett förflutet tal. */
 app.updateDeadline=1;
 assert.equal(await app.applyPendingUpdate(),true,'efter trettio minuter byter vi ändå');
 assert.deepEqual(reloads,[1]);
});

test('uppdateringskontrollen är tyst och tål att anropet saknas',async()=>{
 const api=stubApi();
 api.runtime.id='lasfilter@lokala-verktyg.invalid';
 /* Stubben svarar på allt, men i Thunderbird finns ingen sådan funktion. */
 api.runtime.requestUpdateCheck=undefined;
 const {app}=await loadBackground(api);
 assert.equal(await app.requestUpdateCheck(),'unsupported','Thunderbird har inget requestUpdateCheck');
 const api2=stubApi();
 api2.runtime.id='lasfilter@lokala-verktyg.invalid';
 const reloads=[];
 api2.runtime.reload=()=>{reloads.push(1);};
 const second=await loadBackground(api2);
 fakeEngineWithRules(second.app);
 api2.runtime.requestUpdateCheck=async()=>({status:'update_available',version:'9.9.9'});
 assert.equal(await second.app.requestUpdateCheck(),'update_available');
 assert.deepEqual(reloads,[1],'en hittad version byts direkt när inget pågår');
 api2.runtime.requestUpdateCheck=async()=>({status:'no_update'});
 assert.equal(await second.app.requestUpdateCheck(),'no_update');
 assert.deepEqual(reloads,[1],'ingen ny version – ingenting händer');
});

/* Loggraden skrivs med 500 ms fördröjning. En omstart som sker direkt efter
   loggningen får inte slänga bort raden som förklarar omstarten. */
test('loggen hinner sparas innan den tysta omstarten',async()=>{
 const api=stubApi();
 let onUpdate=null;
 const order=[];
 api.runtime.id='lasfilter@lokala-verktyg.invalid';
 api.runtime.onUpdateAvailable.addListener=fn=>{onUpdate=fn;};
 api.runtime.reload=()=>{order.push('reload');};
 const store=api.storage.local;
 api.storage.local={...store,set:async obj=>{if(obj&&obj.logs)order.push('logg:'+obj.logs.length);return store.set?store.set(obj):undefined;}};
 const {app}=await loadBackground(api);
 const engine=fakeEngineWithRules(app);
 app.logs=[];
 engine.pending.set('m1',{}); /* en flytt pågår: uppdateringen får vänta */
 onUpdate({version:'2.0.0'});
 engine.pending.clear();
 assert.equal(await app.applyPendingUpdate(),true);
 assert.deepEqual(order,[ 'logg:1','reload' ],'loggen ska vara skriven före omstarten');
 assert.equal(app.logs.length,1,'och raden finns kvar');
 assert.match(app.logs[0].data.detail,/byter till version 2\.0\.0/);
});

/* Snabbmenyn skapades en gång med fast svensk text. Den ska följa språkvalet. */
test('snabbmenyns titel följer språkvalet',async()=>{
 const api=stubApi();
 api.runtime.id='lasfilter@lokala-verktyg.invalid';
 const updates=[];
 api.menus.create=async opts=>{updates.push(['create',opts.title]);};
 api.menus.update=async(id,opts)=>{updates.push([id,opts.title]);};
 const {app,tick}=await loadBackground(api);
 await tick.settle(Promise.resolve());
 assert.match(updates[0][1],/^SortBro: Skapa regel/,'svensk titel när inget annat valts');
 await tick.settle(app.handle({type:'prefs',prefs:{lang:'en'}}));
 assert.match(app.menuTitle(),/^SortBro: Create a rule/,'engelsk titel efter språkbytet');
 /* 1.0.69: undermenyn "Koppla avsändaren till regel" byggs om vid språkbyte, så leta upp menyraden. */
 const last=updates.filter(u=>u[0]==='sortbro-rule-from-message').at(-1);
 assert(last,'menyn uppdateras, inte en ny rad');assert(!updates.some(u=>u[0]==='create'&&/Create a rule/.test(u[1])),'ingen ny rad för samma val');
 assert.match(last[1],/Create a rule/);
 assert(updates.some(u=>u[0]==='sortbro-link-sender'&&/Link sender/.test(u[1])),'snabbvalet följer också språket');
});

/* ── Samlad fellogg ─────────────────────────────────────────────────────── */
test('samlad fellogg skrivs automatiskt i logs och innehåller inte normal aktivitet',async()=>{
 const {api,files,written}=backupApi();
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app);
 app.log('error',0,'motor_stoppad code=move_error');
 app.log('moved',42);
 await app.writeTextLog();
 const file='Lasfilter/logs/sortbro-fellogg.txt';
 assert.match(files[file],/motor_stoppad code=move_error/);
 assert.doesNotMatch(files[file],/\tmoved\t/);
 const n=written.filter(x=>x===file).length;
 app.log('moved',1);
 await app.writeTextLog();
 assert.equal(written.filter(x=>x===file).length,n,'oförändrad fellogg skrivs inte om');
 app.log('error',0,'nytt_fel');
 await app.writeTextLog();
 assert.match(files[file],/nytt_fel/);
 assert.equal(written.filter(x=>x===file).length,n+1);
});
test('avstängd fillogg stoppar båda automatiska filerna men tillåter manuell felrapport',async()=>{
 const {api,written}=backupApi();const {app}=await loadBackground(api);
 fakeEngineWithRules(app);app.engine.config.fileLog=false;
 app.log('error',0,'backup_misslyckades');
 await app.writeTextLog();
 assert.equal(written.length,0);
 assert.match(await app.handle({type:'exportErrorLog'}),/backup_misslyckades/);
});
test('felhistoriken sparas och återställs separat, utan migreringsdubbletter',async()=>{
 const {api}=backupApi();let stored={};
 api.storage.local.get=async()=>({logs:[C.event('error',0,Date.now(),'gammalt_fel')]});
 api.storage.local.set=async data=>Object.assign(stored,JSON.parse(JSON.stringify(data)));
 const {app}=await loadBackground(api);
 fakeEngineWithRules(app);
 assert.equal(app.errorLogs.length,1,'migrerar intern gammal logg');
 app.log('error',0,'nytt_fel');
 app.logs=[C.event('moved',200)];
 await app.flushWrites();
 assert.equal(stored.errorLogs.length,2,'normal logg kan gallras utan att felen försvinner');
 api.storage.local.get=async()=>stored;
 const again=await loadBackground(api);
 assert.equal(again.app.errorLogs.length,2,'omstart dubblar inte poster');
 assert.match(again.app.errorLogText(),/gammalt_fel/);
});
test('fel på den vanliga loggfilen hamnar i felloggen',async()=>{
 const {api,files}=backupApi();const write=api.downloads.download;
 api.downloads.download=async arg=>{if(arg.filename.endsWith('/lasfilter-logg.txt'))throw Error('disk full');return write(arg);};
 const {app}=await loadBackground(api);fakeEngineWithRules(app);
 await app.writeTextLog();
 assert.match(files['Lasfilter/logs/sortbro-fellogg.txt'],/teknisk_logg_skrivfel/);
 assert.doesNotMatch(files['Lasfilter/logs/sortbro-fellogg.txt'],/disk full/,'rå exceptiontext sparas inte');
});
test('fel på felloggen skapar ingen oändlig skrivloop och kan hämtas manuellt',async()=>{
 const {api}=backupApi();let calls=0;
 api.downloads.download=async()=>{calls++;throw Error('privat feltext');};
 const {app,tick}=await loadBackground(api);fakeEngineWithRules(app);app.engine.config.autoBackup=false;
 await tick.flush(50);
 const before=calls;
 await tick.flush(50);
 assert.equal(calls,before,'inga självgenererande filförsök');
 assert.ok(calls<=4,'begränsat antal filanrop');
 const text=await app.handle({type:'exportErrorLog'});
 assert.match(text,/samlad_fellogg_skrivfel/);
 assert.doesNotMatch(text,/privat feltext/);
});
test('UI-fel rapporteras med säkra felkoder, aldrig exception-innehåll',async()=>{
 const {app}=await loadBackground();fakeEngineWithRules(app);
 await app.handle({type:'reportUiError',code:'hemlig@adress.se med mejltext'});
 await app.handle({type:'reportUiError',code:'sweep_error'});
 const text=app.errorLogText();
 assert.match(text,/ui: internal_error/);assert.match(text,/ui: sweep_error/);
 assert.doesNotMatch(text,/hemlig|adress|mejltext/);
});
test('samtidiga logganrop startar nedladdningar i följd',async()=>{
 const {api,files}=backupApi();const write=api.downloads.download;let active=0,max=0;
 api.downloads.download=async arg=>{active++;max=Math.max(max,active);await new Promise(r=>setImmediate(r));const id=await write(arg);active--;return id;};
 const {app}=await loadBackground(api);fakeEngineWithRules(app);
 app.log('error',0,'forsta');
 const first=app.writeTextLog();
 app.log('error',0,'sista');
 await Promise.all([first,app.writeTextLog()]);
 assert.equal(max,1);
 assert.match(files['Lasfilter/logs/sortbro-fellogg.txt'],/sista/);
});

/* Utseendeinställningar ska fungera även efter en riktig bakgrundsomstart. */
test('utseendeval och textstorlek 24 sparas och återläses',async()=>{
 const api=stubApi();let stored={};
 api.storage.local.get=async()=>stored;
 api.storage.local.set=async patch=>Object.assign(stored,JSON.parse(JSON.stringify(patch)));
 const {app}=await loadBackground(api);fakeEngineWithRules(app);
 const prefs=await app.handle({type:'prefs',prefs:{fontSize:24,density:'compact',lineSpacing:'roomy',introCollapsed:true}});
 assert.equal(prefs.fontSize,24);assert.equal(prefs.density,'compact');assert.equal(prefs.lineSpacing,'roomy');assert.equal(prefs.introCollapsed,true);
 const again=await loadBackground(api);
 for(const key of ['fontSize','density','lineSpacing','introCollapsed'])assert.equal(again.app.prefs[key],prefs[key],key);
});
test('ogiltiga utseendeval ignoreras utan att förstöra giltiga inställningar',async()=>{
 const {app}=await loadBackground();fakeEngineWithRules(app);
 await app.handle({type:'prefs',prefs:{fontSize:24,density:'compact',lineSpacing:'roomy',introCollapsed:true}});
 const p=await app.handle({type:'prefs',prefs:{fontSize:100,density:'tiny',lineSpacing:'huge',introCollapsed:'false'}});
 assert.equal(p.fontSize,24);assert.equal(p.density,'compact');assert.equal(p.lineSpacing,'roomy');assert.equal(p.introCollapsed,true);
});
test('åtgärdade fel kan rensas men aldrig medan en spärr är aktiv',async()=>{
 const {app}=await loadBackground();const engine=fakeEngineWithRules(app);
 app.logs=[C.event('error',0,Date.now(),'gammalt_fel'),C.event('moved',2),C.event('debug',0,Date.now(),'behall')];
 app.errorLogs=C.cleanErrorLogs(app.logs);
 const out=await app.handle({type:'clearErrors',confirmed:true});
 assert.equal(out.logs.some(x=>x.event==='error'),false,'felposter ska bort');
 assert.equal(out.logs.some(x=>x.event==='moved'),true,'vanliga flyttar ska vara kvar');
 assert.equal(out.logs.some(x=>x.data?.detail==='behall'),true,'ofarliga debugrader ska vara kvar');
 assert.equal(app.errorLogs.length,0,'den separata felloggen ska vara tom');
 engine.fault='sweep_error';app.logs=[C.event('error',0,Date.now(),'aktivt')];app.errorLogs=C.cleanErrorLogs(app.logs);
 await assert.rejects(()=>app.handle({type:'clearErrors',confirmed:true}),e=>e.code==='bad_request');
 assert.equal(app.errorLogs.length,1,'aktiva fel får inte rensas');
});

test('visningsväntan kan startas om utan att röra loggen eller reglerna',async()=>{
 const {app}=await loadBackground();const engine=fakeEngineWithRules(app);let retried=0;
 engine.displayState=()=>({waiting:true,attempts:10,retryAt:Date.now()+300000});
 engine.retryDisplay=()=>{retried++;engine.displayState=()=>({waiting:false,attempts:0,retryAt:0});};
 const out=await app.handle({type:'retryDisplay'});
 assert.equal(retried,1,'motorn ska få en ny chans direkt');
 assert.equal(out.display.waiting,false,'statusen ska visa att väntan är över');
 assert.equal(out.logs.filter(x=>x.event==='error').length,0,'inga nya felposter ska skapas av ett nytt försök');
});

test('uppdateringskontrollen körs en gång per dygn',async()=>{
 const {app}=await loadBackground();
 app.updateDay='';
 const first=await app.maybeDailyUpdateCheck(Date.now());
 const second=await app.maybeDailyUpdateCheck(Date.now());
 assert.equal(second,'already_checked','samma dag ska bara kontrolleras en gång');
 assert.equal(typeof first,'string');
 assert.equal(app.updateDay,app.updateDayOf(Date.now()));
});

test('äldre och ogiltigt lagrade utseendeval får säkra standardvärden',async()=>{
 const api=stubApi();api.storage.local.get=async()=>({prefs:{fontSize:25,density:'tiny',lineSpacing:99,introCollapsed:'yes'}});
 const {app}=await loadBackground(api);
 assert.equal(app.prefs.fontSize,14);assert.equal(app.prefs.density,'comfortable');assert.equal(app.prefs.lineSpacing,'normal');assert.equal(app.prefs.introCollapsed,false);
});
test('snabba parallella utseendeval skriver inte över varandra',async()=>{
 const {app}=await loadBackground();fakeEngineWithRules(app);
 await Promise.all([app.handle({type:'prefs',prefs:{density:'compact'}}),app.handle({type:'prefs',prefs:{fontSize:24}}),app.handle({type:'prefs',prefs:{lineSpacing:'roomy',introCollapsed:true}})]);
 assert.equal(app.prefs.fontSize,24);assert.equal(app.prefs.density,'compact');assert.equal(app.prefs.lineSpacing,'roomy');assert.equal(app.prefs.introCollapsed,true);
});

/* Konto-först och svenska mappnamn. */
function swedishAccounts(api){
 const leaf=(id,accountId,name,path,subFolders=[])=>({id,accountId,name,path,subFolders});
 api.accounts.list=async()=>['a','b'].map(id=>({id,name:id==='a'?'Åsas konto':'Björns konto',identities:[{email:id+'@example.se'}],rootFolder:{id:id+'-root',accountId:id,isRoot:true,subFolders:[
  leaf(id+'-in',id,'Inkorg','/Inkorg'),leaf(id+'-year',id,'Årsöversikt','/Årsöversikt'),leaf(id+'-book',id,'Bokföring','/Bokföring')
 ]}}));
}
test('mapplistan bär konto, adress, full sökväg och förälder utan att ändra ID',async()=>{
 const {app,api}=await loadBackground();swedishAccounts(api);
 const list=await app.folderList(),folder=list.find(f=>f.id==='a-year');
 assert.equal(list.length,6);assert.equal(folder.parentId,'a-root');assert.equal(folder.accountName,'Åsas konto');
 assert.equal(folder.accountEmail,'a@example.se');assert.equal(folder.path,'/Årsöversikt');
});
test('ny mapp skapas i valt kontos rot, inte i första kontot',async()=>{
 const {app,api}=await loadBackground();swedishAccounts(api);const calls=[];
 api.folders.create=async(parent,name)=>{calls.push({parent,name});return {id:'new',accountId:'b',name};};
 await app.createFolder('','Ärenden'.normalize('NFD'),'b');
 assert.deepEqual(calls,[{parent:'b-root',name:'Ärenden'}]);
 await assert.rejects(()=>app.createFolder('','Annat','unknown'),e=>e.code==='unsafe_folder');
 assert.equal(calls.length,1,'okänt konto får ingen reservmapp i ett annat konto');
});
test('lika svenska mappnamn tillåts i annan gren men inte bland syskon',async()=>{
 const {app,api}=await loadBackground();swedishAccounts(api);let created=0;
 api.folders.create=async(parent,name)=>{created++;return {id:'new',name,accountId:'a'};};
 await assert.rejects(()=>app.createFolder('a-root','ÅRSÖVERSIKT'.normalize('NFD'),'a'),e=>e.code==='folder_exists');
 await app.createFolder('a-book','Årsöversikt','a');
 assert.equal(created,1);
});
test('regeltestet visar varje villkor och ändrar aldrig OCH till ELLER',async()=>{
 const {app}=await loadBackground();const engine=fakeEngine(app,{displayed:async()=>new Set([42])});
 engine.config.paused=true;engine.config.dryRun=true;
 app.selected=async()=>({id:42,read:true,author:'wordpress@limos.se',subject:'[limos.se] Din webbplats har uppdaterats till WordPress 7.1.4',folder:{id:'other-in-a',accountId:'a'}});
 const rule={id:'wordpress',name:'WordPress',enabled:true,source:'inbox',sourceAccount:'a',scope:'account',target:'target',match:'all',conditions:[{field:'subject',op:'contains',value:'Wordfence'},{field:'subject',op:'contains',value:'WordPress'},{field:'sender',op:'contains',value:'wordpress@'}]};
 const out=await app.handle({type:'testRule',rule});
 assert.equal(out.matches,false);assert.equal(out.reason,'no_match');assert.deepEqual(Array.from(out.conditions),[false,true,true]);
 assert.equal(out.paused,true);assert.equal(out.dryRun,true);assert.equal(rule.match,'all');
 const matching=await app.handle({type:'testRule',rule:{...rule,conditions:rule.conditions.slice(1)}});
 assert.equal(matching.matches,true);assert.equal(matching.reason,'displayed');assert.equal(matching.outsideSource,false,'andra mappar inom samma källkonto är inte utanför källan');
});
test('JSON-import hittar svenska normaliserade mappnamn men gissar inte vid dubbletter',async()=>{
 const {app}=await loadBackground();
 const backup={format:'lasfilter-rules',version:1,rules:[{id:'r',name:'År',source:'in',target:'old'}],folders:[{id:'old',name:'Årsöversikt'.normalize('NFD'),accountName:'Åsas konto'.normalize('NFD'),label:'Åsas konto · /Årsöversikt'.normalize('NFD')}]};
 const folders=[{id:'new',accountId:'a',name:'Årsöversikt',accountName:'Åsas konto',label:'Åsas konto · /Årsöversikt'}];
 assert.equal(app.extractImportedRules(backup,folders)[0].target,'new');
 assert.equal(app.extractImportedRules(backup,[...folders,{...folders[0],id:'second'}])[0].target,'old');
});

/* Högerklicksflödet: en separat, striktare operation än fri villkorsimport. */
function senderFixture(app,over={}){
 const engine=fakeEngineWithRules(app);
 engine.config.rules=[C.validateRule({id:'sender-rule',name:'Kvitton',enabled:true,source:'inbox',sourceAccount:'a',scope:'folder',target:'fin',match:'all',conditions:[{field:'sender',op:'equals',value:'old@example.se'}],...over})];
 return engine;
}
test('högerklick sparar en exakt avsändare utan att starta en manuell körning',async()=>{
 const {app,api}=await loadBackground();inboxAccount(api);const engine=senderFixture(app,{readFilter:'read',unreadAction:'keep',yearFolders:true});
 let runs=0;engine.catchUp=async()=>{runs++;return {};};
 const result=await app.handle({type:'addSenderToRule',ruleId:'sender-rule',email:'NEW@example.se',revision:0});
 assert.equal(result.duplicate,false);assert.equal(engine.config.revision,1);assert.equal(runs,0);
 const r=engine.config.rules[0];assert.equal(r.conditions[1].value,'new@example.se');assert.equal(r.conditions[1].field,'sender');
 assert.equal(r.scope,'folder');assert.equal(r.source,'inbox');assert.equal(r.target,'fin');assert.equal(r.readFilter,'read');assert.equal(r.unreadAction,'keep');assert.equal(r.yearFolders,true);
});
test('servern stoppar OCH-breddning även om gränssnittet kringgås',async()=>{
 const {app,api}=await loadBackground();inboxAccount(api);const engine=senderFixture(app,{conditions:[{field:'domain',op:'equals',value:'old.se'},{field:'subject',op:'contains',value:'Faktura'}]});
 const before=JSON.stringify(engine.config);
 await assert.rejects(app.handle({type:'addSenderToRule',ruleId:'sender-rule',email:'new@example.se',revision:0}),e=>e.code==='sender_and');assert.equal(JSON.stringify(engine.config),before);
});
test('dubblett skriver ingen ny regelversion och ändrar inga inställningar',async()=>{
 const {app,api}=await loadBackground();inboxAccount(api);const engine=senderFixture(app);
 const before=JSON.stringify(engine.config),result=await app.handle({type:'addSenderToRule',ruleId:'sender-rule',email:'old@example.se',revision:0});
 assert.equal(result.duplicate,true);assert.equal(JSON.stringify(engine.config),before);
});
test('inaktuell regelversion och borttagen regel avvisas',async()=>{
 const {app,api}=await loadBackground();inboxAccount(api);const engine=senderFixture(app);engine.config.revision=2;
 await assert.rejects(app.handle({type:'addSenderToRule',ruleId:'sender-rule',email:'new@example.se',revision:1}),e=>e.code==='stale_config');
 await assert.rejects(app.handle({type:'addSenderToRule',ruleId:'removed',email:'new@example.se',revision:2}),e=>e.code==='bad_id');assert.equal(engine.config.revision,2);
 await assert.rejects(app.handle({type:'catchUp',ruleId:'sender-rule',revision:1}),e=>e.code==='stale_config');
});
test('två samtidiga tillägg kan inte skriva över varandra',async()=>{
 const {app,api}=await loadBackground();inboxAccount(api);const engine=senderFixture(app);
 const results=await Promise.allSettled(['a','b'].map(x=>app.handle({type:'addSenderToRule',ruleId:'sender-rule',email:x+'@example.se',revision:0})));
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(results.find(x=>x.status==='rejected').reason.code,'stale_config');assert.equal(engine.config.rules[0].conditions.length,2);
});
test('högerklick överför adress, konto, mapp och val utan att spara',async()=>{
 const {app,api}=await loadBackground();inboxAccount(api);const engine=senderFixture(app);app.open=async()=>{};
 const before=JSON.stringify(engine.config);
 await app.ruleFromMessage({selectedMessages:{messages:[{id:1,author:'Anna <Anna@exempel.se>',subject:'Hej',folder:{id:'inbox',accountId:'a'}}]}},'add');
 const data=await app.handle({type:'pendingPrefill'});assert.equal(data.action,'add');assert.equal(data.email,'anna@exempel.se');assert.equal(data.accountId,'a');assert.equal(data.folderId,'inbox');assert.equal(data.selectionCount,1);assert(data.token);assert.equal(JSON.stringify(engine.config),before);
 await app.ruleFromMessage({selectedMessages:{messages:[{id:2,author:'b@exempel.se',subject:'Nästa',folder:{id:'inbox',accountId:'a'}}]}},'new');
 await app.handle({type:'prefillConsumed'});assert.equal(app.prefill.email,'b@exempel.se','kvittens utan token får inte radera ett väntande val');
 await app.handle({type:'prefillConsumed',token:data.token});assert.equal(app.prefill.email,'b@exempel.se','en sen kvittens raderar inte nästa högerklick');
 await app.handle({type:'prefillConsumed',token:app.prefill.token});assert.equal(app.prefill,null);
});
test('båda snabbmenyvalen registreras och följer språkbytet',async()=>{
 const api=stubApi(),created=[],updated=[];api.menus.create=async x=>created.push(x);api.menus.update=async(id,x)=>updated.push({id,...x});
 const {app}=await loadBackground(api);
 assert(created.some(x=>x.id==='sortbro-add-sender'&&x.contexts.includes('message_list')));
 assert(created.some(x=>x.id==='sortbro-rule-from-message'));
 await app.handle({type:'prefs',prefs:{lang:'en'}});
 assert(updated.some(x=>x.id==='sortbro-add-sender'&&/Add sender/.test(x.title)));
});

test('försenat open-svar efter timeout får inte lämna en vit ruta',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 api.messageDisplay.open=()=>new Promise(resolve=>tick.setTimeout(()=>{w.tabs.set(55,{id:55,type:'messageDisplay'});resolve({id:55});},12000));
 assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+w.message.date),100),null);
 await tick.flush(50);await tick.settle(Promise.resolve(),20);assert(w.removed.includes(55));assert.equal(w.tabs.size,0);
});
test('fönster som fanns före anropet stängs aldrig som en felaktig ny ruta',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);w.tabs.set(44,{id:44,type:'messageDisplay'});
 api.messageDisplay.open=async()=>({id:44});
 assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+w.message.date),100),null);assert.equal(w.removed.length,0);assert(w.tabs.has(44));
});
test('samma Message-ID med fel datum räcker inte som identitetsbevis',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+w.message.date-86400000),100),null);assert.equal(w.opened.length,0);
});
test('svepmarkering skyddar mot popup-storm även efter att svepet har avslutats',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+w.message.date,true),100),99);assert.equal(w.opened.length,0);
});
test('före: riktig motor + öppnare flyttar först efter stängt, verifierat källfönster',async()=>{
 const {app,tick,api}=await loadBackground();inboxAccount(api);const w=windowApi(api,app);w.message.folder.id='inbox';
 const Engine=require('../addon/engine.js');
 const rule=C.validateRule({id:'r1',name:'Före',enabled:true,source:'inbox',target:'fin',match:'any',conditions:[{field:'domain',op:'equals',value:'example.se'}],readFilter:'unread',unreadAction:'window',openTiming:'before'});
 let moves=0;const engine=new Engine(api,{...C.defaults(),restOn:false,dryRun:false,moveMode:'direct',rules:[rule]},{now:tick.now,persist:async()=>{},beforeMove:app.beforeMove,windowOpen:app.windowOpen,notify:app.openUnread,ackTimeout:5});app.engine=engine;
 api.folders.get=async id=>({id,accountId:'a',name:id,specialUse:[]});api.folders.getFolderCapabilities=async()=>({canAddMessages:true,canDeleteMessages:true});
 api.messages.move=async(ids,target)=>{moves++;const old={...w.message,folder:{...w.message.folder}};w.message.id=199;w.message.folder.id=target;await engine.onMoved({messages:[old]},{messages:[{...w.message}]});};
 await engine.enqueue({...w.message});await tick.settle(engine.tick(),100);assert.equal(w.opened.length,1);assert.equal(moves,0);
 w.message.read=true;await tick.settle(engine.tick(),100);assert.equal(moves,0);assert.equal(engine.pending.size,1);
 w.tabs.clear();app.windowClosed(11);await engine.tick();assert.equal(moves,0);
 tick.setTimeout(()=>{},2100);await tick.flush(20);await tick.settle(engine.tick(),100);
 assert.equal(moves,1);assert.equal(w.opened.length,1);assert.equal(w.message.folder.id,'fin');assert.equal(engine.fault,'');
});

test('tom inbyggd visning kan ersättas med verifierad lokal RFC822-kopia',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 const file={size:120,arrayBuffer:async()=>new ArrayBuffer(120)};api.messages.getRaw=async(id,options)=>{assert.equal(id,99);assert.equal(options.data_format,'File');return file;};
 const nativeOpen=api.messageDisplay.open;api.messageDisplay.open=async args=>{if(args.file)assert.equal(args.file,file);return nativeOpen(args);};
 api.messageDisplay.getDisplayedMessages=async id=>id===12?{messages:[{...w.message,id:200,folder:undefined,external:true}]}:[];
 assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+w.message.date),200),99);
 assert.equal(w.opened.length,2);assert.deepEqual(w.removed,[11]);assert.equal(w.opened[1].file,file);assert.equal(app.mailWindows.size,1);
});
test('lokal reservkopia måste också visa rätt identitet och får inte bli kvar tom',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 api.messages.getRaw=async()=>({size:120,arrayBuffer:async()=>new ArrayBuffer(120)});
 api.messageDisplay.getDisplayedMessages=async id=>id===12?[{...w.message,id:200,external:true,headerMessageId:'wrong@x'}]:[];
 assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+w.message.date),250),null);assert.deepEqual(w.removed,[11,12]);
});

test('före: inbyggd vit ruta används inte – kroppen hämtas före eget fönster',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);e.records.set('job',{});
 api.messageDisplay.open=async()=>{throw Error('native window must not be used');};
 api.messageDisplay.getDisplayedMessages=async()=>[{...w.message}];
 const full=api.messages.getFull;let loaded=false;api.messages.getFull=async()=>{assert.equal(w.opened.length,0);loaded=true;return full();};
 assert.equal(await tick.settle(app.beforeMove(w.message,{key:'job'}),100),false);assert(loaded);assert.match(w.opened[0].url,/reader.html#/);
 assert(app.beforeWindows.get('job').confirmed);assert.equal(await app.beforeMove(w.message,{key:'job'}),false);
 app.windowClosed(999);assert.equal(await app.beforeMove(w.message,{key:'job'}),false);
 w.tabs.clear();app.windowClosed(11);assert.equal(await app.beforeMove(w.message,{key:'job'}),true);assert.equal(app.readers.size,0);
});
test('före: tom kropp, enbart bilagor och misslyckad hämtning öppnar aldrig ett fönster',async()=>{
 for(const full of [{headers:{}},{parts:[{contentType:'application/pdf',name:'faktura.pdf'}]},null]){
  const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);e.records.set('job',{});
  api.messages.getFull=async()=>{if(full===null)throw Error('offline');return full;};
  assert.equal(await tick.settle(app.beforeMove(w.message,{key:'job'}),100),false);assert.equal(w.opened.length,0);assert.equal(e.fault,'window_error');
 }
});
test('före: pausa medan kroppen hämtas lämnar mejlet utan fönster eller flytt',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);e.records.set('job',{});
 const full=api.messages.getFull;api.messages.getFull=async()=>{e.epoch++;return full();};
 await tick.settle(app.beforeMove(w.message,{key:'job'}),100);assert.equal(w.opened.length,0);
});
test('läsfönstrets kvitto binds till token, avsändarsida och exakt flik',async()=>{
 const {app,api}=await loadBackground();windowApi(api,app);
 app.readers.set('secret',{tabId:11,ready:false,closed:false,data:{parts:[]}});
 const good={id:api.runtime.id,url:api.runtime.getURL('reader.html')+'#secret',tab:{id:11}};
 for(const sender of [{...good,id:'other'}, {...good,url:'https://bad.invalid/'},{...good,tab:{id:12}}])await assert.rejects(app.readerRequest({type:'readerReady',token:'secret'},sender));
 assert.equal(app.readers.get('secret').ready,false);assert.equal(await app.readerRequest({type:'readerReady',token:'secret'},good),true);
});
test('MIME-väljaren väljer textalternativ och visar inte HTML eller bilagor dubbelt',async()=>{
 const {app}=await loadBackground();const payload=app.readerParts({parts:[{contentType:'multipart/alternative',parts:[{contentType:'text/plain',body:'Hej världen'},{contentType:'text/html',body:'<p>Hej världen</p>'}]},{contentType:'application/pdf',name:'faktura.pdf'}]});
 assert.equal(payload.parts.length,1);assert.equal(payload.parts[0].body,'Hej världen');assert.equal(payload.attachments[0],'faktura.pdf');
 assert.throws(()=>app.readerParts({contentType:'text/plain',body:'x'.repeat(2*1024*1024+1)}));
});
test('1.0.61: kvarvarande läsfönster utan jobb lämnas öppet och spärrar inte',async()=>{
 const {app,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 w.tabs.set(88,{id:88,type:'content',url:api.runtime.getURL('reader.html')+'#old-token'});
 assert.equal(await app.windowOpen(w.message),false);assert.equal(w.tabs.has(88),true,'fönstret stängs inte');assert.deepEqual(w.removed,[]);
});
test('1.0.61: läsfönster som kommer fram efter tidsgränsen lämnas öppet utan att godkänna flytt',async()=>{
 const {app,tick,api}=await loadBackground();app.watchReader=()=>{};/* minutgränsen (1.0.64) testas separat */const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);e.records.set('job',{});
 api.windows.create=()=>new Promise(resolve=>tick.setTimeout(()=>{w.tabs.set(55,{id:55,windowId:155});resolve({id:155,tabs:[{id:55}]});},12000));
 await tick.settle(app.beforeMove(w.message,{key:'job'}),100);await tick.flush(30);
 assert.equal(w.tabs.has(55),true,'fönstret lämnas öppet');assert.deepEqual(w.removed,[]);assert.equal(app.beforeWindows.size,0,'ingen flytt godkänd');
 assert.equal(app.mailWindows.get(55)?.beforeKey,'job','fönstret följs');
 assert.equal(await tick.settle(app.beforeMove(w.message,{key:'job'}),100),false);assert.equal(e.fault,'');
});
test('uppgraderingen väljer Före en gång, bevarar övriga regler och senare egna val',async()=>{
 const rule={id:'r1',name:'Mejl',enabled:true,source:'inbox',target:'fin',match:'any',conditions:[{field:'domain',op:'equals',value:'example.se'}],unreadAction:'window',openTiming:'after'};
 const stored={config:{...C.defaults(),rules:[rule,{...rule,id:'keep',unreadAction:'keep'}]}};
 const api=stubApi();api.storage.local.get=async()=>structuredClone(stored);api.storage.local.set=async data=>Object.assign(stored,structuredClone(data));
 const {app}=await loadBackground(api);assert.equal(app.engine.config.rules[0].openTiming,'before');assert.equal(app.engine.config.rules[1].openTiming,'after');assert.equal(stored.beforeReaderMigration,1);
 assert.equal(app.engine.config.rules[0].target,'fin');assert.equal(app.engine.config.rulesVersion,1);
 stored.config.rules[0].openTiming='after';const again=await loadBackground(api);assert.equal(again.app.engine.config.rules[0].openTiming,'after');
});
test('1.0.61: läsfönster från en tidigare session (utan jobb) spärrar inte och stängs inte',async()=>{
 const {app,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 let closed=0;api.extension.getViews=()=>[{location:{href:api.runtime.getURL('reader.html')+'#old'},close(){closed++;}}];
 assert.equal(await app.windowOpen(w.message),false);assert.equal(closed,0);
});
test('flytt spärras även när läsfönstrets innehåll har visats men fönstret är öppet',async()=>{
 const {app,tick,api}=await loadBackground();inboxAccount(api);const w=windowApi(api,app);w.message.folder.id='inbox';
 const Engine=require('../addon/engine.js'),rule=C.validateRule({id:'r1',name:'Före',enabled:true,source:'inbox',target:'fin',match:'any',conditions:[{field:'domain',op:'equals',value:'example.se'}],readFilter:'unread',unreadAction:'window',openTiming:'before'});
 const engine=new Engine(api,{...C.defaults(),restOn:false,dryRun:false,moveMode:'direct',rules:[rule]},{now:tick.now,persist:async()=>{},beforeMove:app.beforeMove,windowOpen:app.windowOpen,ackTimeout:5});app.engine=engine;
 api.folders.get=async id=>({id,accountId:'a',name:id,specialUse:[]});api.folders.getFolderCapabilities=async()=>({canAddMessages:true,canDeleteMessages:true});
 let moves=0;api.messages.move=async()=>{moves++;};
 await engine.enqueue({...w.message});await tick.settle(engine.tick(),100);
 for(let i=0;i<5;i++){tick.setTimeout(()=>{},3000);await tick.flush(20);await tick.settle(engine.tick(),100);}
 assert.equal(moves,0);assert.equal(engine.pending.size,1);assert.equal(w.opened.length,1);assert(app.beforeWindows.values().next().value.confirmed);
});

test('läsfönsterpaus sparas separat utan regeländring eller regelbackup',async()=>{
 const {app,api,tick}=await loadBackground();const e=unreadEngine(app),before=JSON.stringify(e.config),saved=[];
 api.storage.local.set=async value=>saved.push(value);
 for(const [mode,duration] of [['15m',900000],['1h',3600000],['manual',null]]){
  const now=tick.now(),status=await app.setReaderPause(mode);
  assert.equal(status.paused,true);assert.equal(status.until,duration===null?-1:now+duration);
  assert.equal(app.snapshot().readerPause.until,status.until);
 }
 assert.equal(JSON.stringify(e.config),before);assert.equal(saved.length,3);
 assert(saved.every(x=>Object.keys(x).join(',')==='readerPauseUntil'));
 await app.setReaderPause('resume');assert.equal(app.readerPauseState().paused,false);assert.equal(saved.at(-1).readerPauseUntil,0);
});
test('tidsstyrd läsfönsterpaus släpper vid sluttiden, även efter sovglapp',async()=>{
 const {app,tick}=await loadBackground();unreadEngine(app);await app.setReaderPause('15m');
 let kicked=0;app.kick=()=>kicked++;
 tick.advance(899999);app.refreshReaderPause();assert.equal(app.readerPauseState().paused,true);assert.equal(kicked,0);
 tick.advance(1);app.refreshReaderPause();assert.equal(app.readerPauseState().paused,false);assert.equal(kicked,1);
 app.refreshReaderPause();assert.equal(kicked,1);
 await app.setReaderPause('1h');kicked=0;tick.advance(7200000);app.refreshReaderPause();assert.equal(app.readerPauseState().paused,false);assert.equal(kicked,1);
 await app.setReaderPause('manual');tick.advance(365*86400000);app.refreshReaderPause();assert.equal(app.readerPauseState().paused,true);
});
test('väntande Före-mejl öppnas inte under paus och blir inte felspärrat',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);e.records.set('job',{});
 await app.setReaderPause('manual');
 for(let i=0;i<3;i++)assert.equal(await app.beforeMove(w.message,{key:'job'}),false);
 assert.equal(w.opened.length,0);assert.equal(app.beforeWindows.size,0);assert.equal(e.fault,'');
 await app.setReaderPause('resume');await tick.settle(app.beforeMove(w.message,{key:'job'}),100);
 assert.equal(w.opened.length,1);assert.equal(app.beforeWindows.get('job').closed,false);
});
test('paus under kroppshämtning skjuter upp öppningen utan window_error',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);e.records.set('job',{});
 const full=api.messages.getFull;let release;api.messages.getFull=()=>new Promise(resolve=>release=resolve);
 const opening=app.beforeMove(w.message,{key:'job'});await new Promise(r=>setImmediate(r));assert.equal(typeof release,'function');
 await app.setReaderPause('manual');await app.setReaderPause('resume');release(await full());
 assert.equal(await tick.settle(opening,100),false);assert.equal(w.opened.length,0);assert.equal(e.fault,'');assert.equal(app.readers.size,0);
});
test('osparat pausval blockerar öppning direkt och dubbla val skrivs i ordning',async()=>{
 const {app,api}=await loadBackground();unreadEngine(app);let release;const saved=[];
 api.storage.local.set=async data=>{saved.push(data.readerPauseUntil);if(saved.length===1)await new Promise(resolve=>release=resolve);};
 const first=app.setReaderPause('manual');const second=app.setReaderPause('resume');
 assert.equal(app.readerPauseState().paused,true);assert.equal(app.readerPauseState().saving,true);
 await new Promise(r=>setImmediate(r));release();await Promise.all([first,second]);
 assert.deepEqual(saved,[-1,0]);assert.equal(app.readerPauseState().paused,false);assert.equal(app.readerPauseState().saving,false);
});
test('misslyckad paussparning kvitteras inte och skyddar fortsatt sortering',async()=>{
 const {app,api}=await loadBackground();const e=unreadEngine(app);app.readerPauseUntil=-1;
 api.storage.local.set=async()=>{throw Error('disk');};
 await assert.rejects(app.setReaderPause('resume'),e=>e.code==='storage_error');assert.equal(app.readerPauseState().paused,true);assert.equal(app.readerPauseState().saving,false);assert.equal(e.fault,'storage_error');
});
test('pausen återläses vid start medan utgången paus och nyinstallation är aktiva',async()=>{
 for(const value of [-1,Date.now()+3600000,Date.now()-60000,undefined]){
  const api=stubApi();api.storage.local.get=async()=>({beforeReaderMigration:1,readerPauseUntil:value});
  const {app}=await loadBackground(api);assert.equal(app.readerPauseState().paused,value===-1||value>Date.now());
 }
 const api=stubApi();api.storage.local.get=async()=>({beforeReaderMigration:1,readerPauseUntil:'bad'});
 const {app}=await loadBackground(api);assert.equal(app.readerPauseState().paused,true);assert.equal(app.engine.fault,'invalid_storage');
});
test('endast rätt läsfönster får ändra paus via sin sessionskanal',async()=>{
 const {app,api}=await loadBackground();windowApi(api,app);unreadEngine(app);
 app.readers.set('token',{tabId:11,closed:false,data:{},ready:true});const sender={id:api.runtime.id,url:api.runtime.getURL('reader.html')+'#token',tab:{id:11}};
 await assert.rejects(app.readerRequest({type:'readerPause',token:'token',mode:'manual'},{...sender,tab:{id:12}}));assert.equal(app.readerPauseState().paused,false);
 await assert.rejects(app.readerRequest({type:'readerPause',token:'token',mode:'invalid'},sender));assert.equal(app.readerPauseState().paused,false);
 assert.equal((await app.readerRequest({type:'readerPause',token:'token',mode:'manual'},sender)).paused,true);
 assert.equal((await app.readerRequest({type:'readerData',token:'token'},sender)).readerPause.until,-1);
 assert.equal((await app.readerRequest({type:'readerState',token:'token'},sender)).paused,true);
});
test('riktig motor: öppet mejl får avslutas under pausen, nästa mejl ligger kvar',async()=>{
 const {app,tick,api}=await loadBackground();inboxAccount(api);const w=windowApi(api,app);w.message.folder.id='inbox';
 const Engine=require('../addon/engine.js'),rule=C.validateRule({id:'r1',name:'Före',enabled:true,source:'inbox',target:'fin',match:'any',conditions:[{field:'domain',op:'equals',value:'example.se'}],readFilter:'unread',unreadAction:'window',openTiming:'before'});
 let moves=0,kicks=0;const engine=new Engine(api,{...C.defaults(),restOn:false,dryRun:false,moveMode:'direct',rules:[rule]},{now:tick.now,persist:async()=>{},beforeMove:app.beforeMove,windowOpen:app.windowOpen,kick:()=>kicks++,ackTimeout:5});app.engine=engine;
 api.folders.get=async id=>({id,accountId:'a',name:id,specialUse:[]});api.folders.getFolderCapabilities=async()=>({canAddMessages:true,canDeleteMessages:true});
 api.messages.move=async(ids,target)=>{moves++;const old={...w.message,folder:{...w.message.folder}};w.message.id+=100;w.message.folder.id=target;await engine.onMoved({messages:[old]},{messages:[{...w.message}]});};
 await engine.enqueue({...w.message});await tick.settle(engine.tick(),100);assert.equal(w.opened.length,1);
 await app.setReaderPause('manual');await tick.settle(engine.tick(),100);assert.equal(moves,0);
 w.tabs.clear();app.windowClosed(11);await tick.settle(engine.tick(),100);tick.advance(2100);await tick.settle(engine.tick(),100);assert.equal(moves,1);
 Object.assign(w.message,{id:300,headerMessageId:'next@x',folder:{id:'inbox'},read:false});await engine.enqueue({...w.message});kicks=0;
 for(let i=0;i<3;i++){tick.advance(2100);await tick.settle(engine.tick(),100);}
 assert.equal(moves,1);assert.equal(w.opened.length,1);assert.equal(engine.pending.size,1);assert.equal(kicks,0,'ingen omedelbar kick-loop');
 w.message.read=true;await engine.readChanged({...w.message},{read:true},{read:false});await tick.settle(engine.tick(),100);assert.equal(moves,1);
 await app.setReaderPause('resume');await tick.settle(engine.tick(),100);assert.equal(w.opened.length,2);assert.equal(moves,1,'fortsätt är inte en flyttknapp');
 w.tabs.clear();app.windowClosed(12);await tick.settle(engine.tick(),100);tick.advance(2100);await tick.settle(engine.tick(),100);assert.equal(moves,2);
});

test('manuell fullständig textlogg fungerar med avstängd automatisk fillogg',async()=>{
 const {app,api}=await loadBackground();const e=unreadEngine(app);e.config.fileLog=false;
 api.runtime.getManifest=()=>({version:'1.2.3'});app.tbVersion='160.0';app.selfInfo.installType='normal';
 app.logs=[C.event('queued',1),C.event('error',0,Date.now(),'motor_stoppad code=move_error'),C.event('debug',0,Date.now(),'fore flytt: vantar')];
 let downloads=0,writes=0;api.downloads.download=async()=>downloads++;api.storage.local.set=async()=>writes++;
 const config=JSON.stringify(e.config),text=await app.handle({type:'exportTextLog'});
 assert.match(text,/Version: 1\.2\.3/);assert.match(text,/Thunderbird: 160\.0/);assert.match(text,/Installation: normal/);
 assert.match(text,/\tqueued\tcount=1/);assert.match(text,/motor_stoppad code=move_error/);assert.match(text,/fore flytt: vantar/);
 assert.match(text,/regelnamn och domäner/);assert(text.endsWith('\r\n'));
 assert.equal(downloads,0);assert.equal(writes,0);assert.equal(JSON.stringify(e.config),config);
});
test('automatiska textloggen och manuell textkopia använder samma formattering',async()=>{
 const {app,api}=await loadBackground();unreadEngine(app);app.engine.config.fileLog=true;
 app.logs=[C.event('error',0,Date.now(),'window_error')];
 let calls=0;const render=app.technicalLogText;app.technicalLogText=()=>{calls++;return render();};
 const downloads=[];api.downloads.download=async args=>{downloads.push(args);return downloads.length;};
 await app.handle({type:'exportTextLog'});await app.writeTextLog();assert.equal(calls,2);
 const technical=downloads.find(x=>x.filename==='Lasfilter/logs/lasfilter-logg.txt');assert(technical);assert.equal(technical.saveAs,false);assert.equal(technical.conflictAction,'overwrite');
 assert(downloads.some(x=>x.filename==='Lasfilter/logs/sortbro-fellogg.txt'));
 assert(downloads.some(x=>x.filename==='Lasfilter/logs/sortbro-aktivitet.txt'));
});

test('dagliga loggen har tre filer och gårdagens arkiveras i sju dagar',async()=>{
 const {api,files,written,removed}=backupApi();
 const {app}=await loadBackground(api);fakeEngineWithRules(app,{config:backupConfig([exportRule])});
 const now=Date.now(),yesterday=app.logDayOf(now-86400000);
 app.logs=[C.event('debug',0,now-86400000,'forra dygnet'),C.event('debug',0,now,'i dag')];
 app.errorLogs=[C.event('error',0,now-86400000,'aterstall_olast_misslyckades'),C.event('error',0,now,'incident=x code=move_error')];
 await app.writeTextLog();
 assert.deepEqual(written.filter(f=>!f.includes('/arkiv/')).sort(),[
  'Lasfilter/logs/lasfilter-logg.txt','Lasfilter/logs/sortbro-aktivitet.txt','Lasfilter/logs/sortbro-fellogg.txt',
 ],'dagens logg är exakt tre filer');
 app.lastArchivedDay='';
 api.__searchResult=[{id:7,filename:'Lasfilter/logs/arkiv/2026-01-01/lasfilter-logg.txt'}];
 await app.maybeArchiveLogs(now);
 const archived=written.filter(f=>f.includes('/arkiv/'));
 assert.equal(archived.length,3,'gårdagens tre filer skrivs till arkivet');
 for(const f of archived)assert.ok(f.startsWith('Lasfilter/logs/arkiv/'+yesterday+'/'),f);
 assert.match(files['Lasfilter/logs/arkiv/'+yesterday+'/lasfilter-logg.txt'],/forra dygnet/);
 assert.doesNotMatch(files['Lasfilter/logs/arkiv/'+yesterday+'/lasfilter-logg.txt'],/i dag/,'bara gårdagen arkiveras');
 assert.deepEqual(removed,[7],'arkiv äldre än sju dagar raderas');
 assert.equal(app.lastArchivedDay,yesterday);
});
test('åtgärdade fel rensas automatiskt ur den samlade felloggen',async()=>{
 const {app}=await loadBackground();const e=unreadEngine(app);e.fault='';e.displayFailures=0;
 app.errorLogs=[
  C.event('error',0,Date.now(),'incident=1 code=display_error scope=x'),
  C.event('error',0,Date.now(),'aterstall_olast_misslyckades'),
  C.event('error',0,Date.now(),'incident=2 code=move_error scope=x'),
 ];
 assert.equal(app.resolveErrorKind('display_error'),true);
 assert.equal(app.resolveErrorKind('aterstall_olast'),true);
 assert.equal(app.resolveErrorKind('display_error'),false,'redan borta');
 assert.match(app.errorLogText(),/move_error/);
 assert.doesNotMatch(app.errorLogText(),/display_error|aterstall_olast/);
 app.errorLogs.push(C.event('error',0,Date.now(),'incident=3 code=display_error scope=x'));
 app.clearResolvedOnStart();
 assert.doesNotMatch(app.errorLogText(),/display_error/,'historiska visningsfel tas bort vid en frisk start');
 assert.match(app.errorLogText(),/move_error/,'andra fel ligger kvar');
});
test('kopiering/export av fellogg hämtar felarkivet även utan synliga fel eller fillogg',async()=>{
 const {app,api}=await loadBackground();unreadEngine(app);app.engine.config.fileLog=false;
 app.logs=[C.event('moved',1)];app.errorLogs=[C.event('error',0,Date.now(),'motor_stoppad code=window_error'),C.event('error',0,Date.now(),'motor_stoppad code=move_error')];
 api.runtime.getManifest=()=>({version:'1.2.3'});app.tbVersion='160.0';
 let downloads=0,writes=0;api.downloads.download=async()=>downloads++;api.storage.local.set=async()=>writes++;
 const text=await app.handle({type:'exportErrorLog'});
 assert.match(text,/window_error/);assert.match(text,/move_error/);assert.match(text,/Antal felposter: 2/);assert.match(text,/1\.2\.3/);assert.match(text,/160\.0/);
 assert.doesNotMatch(text,/\tmoved\t/);assert.equal(downloads,0);assert.equal(writes,0);assert.equal(app.errorLogs.length,2);
});

const multiAccountRule=()=>C.validateRule({...exportRule,scope:'account',source:'a-in',sourceAccount:'a',sourceAccounts:['a','b']});
test('flerkontoregel sparas atomärt och byte av konton rensar gamla köjobb',async()=>{
 const {app,api}=await loadBackground();let cleared=0,stored;const e=fakeEngineWithRules(app,{clearPending:async()=>cleared++});
 api.storage.local.set=async value=>{if(value.config)stored=value.config;};
 await app.handle({type:'saveRules',rules:[multiAccountRule()],revision:0});
 assert.deepEqual([...stored.rules[0].sourceAccounts],['a','b']);assert.equal(e.config.rulesVersion,1);assert.equal(cleared,1);
 const single={...e.config.rules[0],sourceAccounts:['a']};await app.handle({type:'saveRules',rules:[single],revision:e.config.revision});
 assert.deepEqual(C.accountIds(e.config.rules[0]),['a']);assert.equal(cleared,2);assert.equal(e.config.rulesVersion,2);
});
test('JSON-export och veckobackup bevarar alla källkonton och gemensamt mål',async()=>{
 const {api,files}=backupApi(),{app}=await loadBackground(api);swedishAccounts(api);fakeEngineWithRules(app,{config:backupConfig([multiAccountRule()])});
 const exported=await app.handle({type:'export'});assert.deepEqual([...exported.rules[0].sourceAccounts],['a','b']);
 await app.autoBackup({force:true});const saved=JSON.parse(files['Lasfilter/Regelbackuper/sortbro-regler-backup.json']);
 assert.deepEqual(saved.rules[0].sourceAccounts,['a','b']);assert.equal(saved.rules[0].target,'fin');
 const imported=app.extractImportedRules(saved,[{id:'a-in',accountId:'a'},{id:'b-in',accountId:'b'},{id:'fin',accountId:'b'}]);
 assert.deepEqual([...C.validateRule(imported[0]).sourceAccounts],['a','b']);
});
test('import av flerkontoregel får aldrig ersätta saknat konto med målkontot',async()=>{
 const {app}=await loadBackground();const r=multiAccountRule();
 for(const folders of [[{id:'a-in',accountId:'a'},{id:'fin',accountId:'c'}],[{id:'b-in',accountId:'b'},{id:'fin',accountId:'c'}]]){
  assert.throws(()=>app.extractImportedRules({rules:[r]},folders),e=>e.code==='unsafe_folder');
 }
 assert.throws(()=>app.extractImportedRules({rules:[{...r,sourceAccounts:[]}]},[{id:'fin',accountId:'c'}]));
});
test('kontroll av markerat mejl känner igen även det andra källkontot',async()=>{
 const {app}=await loadBackground();fakeEngineWithRules(app);app.selected=async()=>({id:9,read:true,folder:{id:'b-in',accountId:'b'},author:'faktura@fortnox.se',subject:'Faktura'});
 const r=multiAccountRule();r.readFilter='both';const result=await app.handle({type:'testRule',rule:r});assert.equal(result.matches,true);assert.equal(result.outsideSource,false);
 app.selected=async()=>({id:9,read:true,folder:{id:'c-in',accountId:'c'},author:'faktura@fortnox.se',subject:'Faktura'});
 assert.equal((await app.handle({type:'testRule',rule:r})).outsideSource,true);
});

/* Real engine integration: persisted locks are never implicit resume consent. */
async function healthBackground({health,work=[]}={}){
 const Engine=require('../addon/engine.js'),api=stubApi();
 const stored={config:{...C.defaults(),paused:true,hourly:false,rules:[]},beforeReaderMigration:1,work,...(health?{health}:{})};
 api.storage.local.get=async()=>structuredClone(stored);api.storage.local.set=async x=>Object.assign(stored,structuredClone(x));
 api.messages.query=async()=>({messages:[]});api.messages.abortList=async()=>{};
 const loaded=await loadBackground(api,{LasEngine:Engine});return {...loaded,stored};
}
test('startup preserves attempted journal and exposes unknown call state in snapshot',async()=>{
 const m={headerMessageId:'id@invalid',date:new Date('2026-10-01'),size:100};
 const work=[{key:C.fingerprint(m),headerMessageId:m.headerMessageId,date:+m.date,size:100,source:'source',target:'target',ruleId:'r1',created:Date.now(),rulesVersion:0,stage:'attempted'}];
 const {app,stored}=await healthBackground({work});await app.writeChain;
 const snap=app.snapshot();assert.equal(snap.blocked,1);assert.equal(snap.fault,'uncertain_move');assert.equal(snap.health.global.phase,'restore_attempted');assert.equal(snap.health.global.called,null);
 assert.equal(stored.work.length,1);assert.equal(stored.work[0].stage,'attempted');
 assert(!app.logs.some(x=>/rensad vid start/.test(x.data?.detail||'')));
 const rev=app.engine.config.revision;
 await app.handle({type:'setMode',paused:false,dryRun:false,revision:rev});
 assert.equal(app.engine.blocked(),1);assert.equal(app.engine.fault,'uncertain_move');assert.equal(app.engine.enabled(),false);assert.equal(stored.work.length,1);
 await assert.rejects(app.handle({type:'clearBlocked'}),e=>e.code==='bad_request');assert.equal(app.engine.blocked(),1);
 await app.handle({type:'clearBlocked',confirmed:true});assert.equal(app.engine.blocked(),0);assert.equal(app.engine.fault,'');assert.equal(stored.health.global,null);
});
test('account and folder holds survive startup and mode changes',async()=>{
 const Engine=require('../addon/engine.js'),e=new Engine({},C.defaults());
 const issue=e.issue('move_error',{scope:'account',accountId:'a',phase:'accounts_validate',reason:'missing_account',called:false});
 const {app,stored}=await healthBackground({health:{global:null,holds:[issue]}});
 assert.equal(app.snapshot().health.holds.length,1);assert.equal(app.engine.routeHeld('x','y','a'),true);
 await app.handle({type:'setMode',paused:false,dryRun:true,revision:app.engine.config.revision});assert.equal(app.snapshot().health.holds.length,1);
 await app.handle({type:'clearBlocked',confirmed:true});assert.equal(stored.health.holds.length,0);
});
test('invalid saved health stops startup rather than enabling monitoring',async()=>{
 const {app}=await healthBackground({health:{global:null,holds:[{message:'SECRET'}]}});
 assert.equal(app.engine.fault,'invalid_storage');assert.equal(app.engine.enabled(),false);assert.doesNotMatch(JSON.stringify(app.snapshot().health),/SECRET/);
});
test('reader body failure exposes phase, called=false and safe reason only',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);e.records.set('job',{});let details;
 e.stop=(code,d)=>{e.fault=code;details=d;};api.messages.getFull=async()=>{throw Error('SECRET subject and body');};
 await tick.settle(app.beforeMove(w.message,{key:'job',ruleId:'r1',source:'inbox',target:'fin'}),100);
 assert.equal(details.phase,'reader_body');assert.equal(details.called,false);assert.equal(details.reason,'api_error');assert.doesNotMatch(JSON.stringify(details),/SECRET/);assert.equal(w.opened.length,0);
});
test('invalid health cannot erase an uncertain journal on a later settings save',async()=>{
 const m={headerMessageId:'id@invalid',date:new Date('2026-10-01'),size:100};
 const work=[{key:C.fingerprint(m),headerMessageId:m.headerMessageId,date:+m.date,size:100,source:'source',target:'target',ruleId:'r1',created:Date.now(),stage:'attempted'}];
 const {app,stored}=await healthBackground({health:{holds:'broken'},work});
 assert.equal(app.engine.fault,'invalid_storage');assert.equal(app.engine.blocked(),1);
 await app.handle({type:'setMode',paused:false,dryRun:true,revision:app.engine.config.revision});assert.equal(stored.work.length,1);assert.equal(stored.work[0].stage,'attempted');assert.equal(app.engine.enabled(),false);
});
test('corrupt journal is retained verbatim until an explicit confirmed clear',async()=>{
 const work=[{stage:'attempted',key:'broken'}];const {app,stored}=await healthBackground({work});
 assert.equal(app.engine.fault,'invalid_storage');
 await app.handle({type:'setMode',paused:false,dryRun:true,revision:app.engine.config.revision});assert.deepEqual(stored.work,work);
 await app.handle({type:'clearBlocked',confirmed:true});assert.deepEqual(stored.work,[]);
});

test('trial counters still persist after sweep without count history',async()=>{
 const api=stubApi(),writes=[];api.storage.local.set=async value=>writes.push(value);
 const {app}=await loadBackground(api);
 fakeEngine(app,{trialList:()=>[{ruleId:'r1',keys:['trial-key']}]});
 app.recordSweep({id:'r1'},{trial:true});await app.write(async()=>{});
 assert.ok(writes.some(w=>w.trial?.[0]?.keys?.[0]==='trial-key'));
 assert.equal(writes.some(w=>'brake' in w),false);
});
test('obsolete count-brake RPCs cannot enable, delete or run a disabled rule',async()=>{
 const {app}=await loadBackground();const rules=[{id:'d7899044-1685-40ca-8e2c-8531e4110683',enabled:false}];
 fakeEngine(app,{config:{...C.defaults(),rules}});
 for(const type of ['brakeRelease','brakeCancel','brakeDelete'])await assert.rejects(()=>app.handle({type,ruleId:rules[0].id}),e=>e.code==='bad_request');
 assert.deepEqual(app.engine.config.rules,rules);assert.equal(app.engine.config.rules[0].enabled,false);
});
test('restoring a legacy backup never restores a count brake or enables its disabled rule',async()=>{
 const {app}=await loadBackground();
 fakeEngineWithRules(app,{config:{...C.defaults(),rules:[]}});
 const rule={...exportRule,id:'d7899044-1685-40ca-8e2c-8531e4110683',name:'Fortnox',enabled:false,source:'inbox'};
 app.backups=[{time:Date.now(),config:{...C.defaults(),brake:true,rules:[rule]}}];
 const out=await app.handle({type:'restoreBackup',revision:0,index:0});
 assert.equal(out.config.rules[0].enabled,false);assert.equal(out.config.rules[0].id,rule.id);
 assert.equal('brake' in out.config,false);assert.equal(out.config.paused,true);assert.equal(out.config.dryRun,true);
 assert.equal(out.brakeHolds,undefined);
});

test('äldre visningsstopp rensas vid start i stället för att visas som STOPPAD',async()=>{
 const Engine=require('../addon/engine.js'),e=new Engine({},C.defaults());
 const issue=e.issue('display_error',{phase:'display_check',reason:'timeout',called:false});
 const {app,stored}=await healthBackground({health:{global:issue,holds:[]}});
 await app.writeChain;
 assert.equal(app.engine.fault,'','den gamla visningsspärren ska inte återuppstå');
 assert.equal(app.engine.failure,null);
 assert.equal(stored.health.global,null,'hälsoläget skrivs rent');
 assert(app.logs.some(x=>/äldre visningsstopp rensat vid start/.test(x.data?.detail||'')),'det syns i loggen');
});
/* Automatisk omstart 20 minuter efter ett stopp (1.0.40). */
test('auto-restart: a saved stop clears itself after 20 minutes and survives startup',async()=>{
 const Engine=require('../addon/engine.js'),e=new Engine({},C.defaults());
 const {tick}=await loadBackground();const at=tick.now()-5*60000;
 const issue={...e.issue('internal_error',{phase:'unknown',reason:'api_error',called:false}),at};
 const {app,stored,tick:t2}=await healthBackground({health:{global:issue,holds:[]}});
 assert.equal(app.engine.fault,'internal_error');
 const now=t2.now();
 /* Stopptiden kommer från det sparade hälsoläget, inte från uppstarten. */
 const due=app.autoRestartAt(now);assert(due);assert(Math.abs(due-(issue.at+20*60000))<1000||due<=now+20*60000);
 assert.equal(await app.maybeAutoRestart(due-1000),false);assert.equal(app.engine.fault,'internal_error');
 assert.equal(await app.maybeAutoRestart(due+1),true);
 assert.equal(app.engine.fault,'');assert.equal(stored.health.global,null);
 assert(app.logs.some(x=>/startades om automatiskt efter stopp \(internal_error\)/.test(x.data?.detail||'')));
 assert.equal(app.snapshot().autoRestartAt,null);
});
test('auto-restart: uncertain move and journal with attempted records are never cleared automatically',async()=>{
 const m={headerMessageId:'id@invalid',date:new Date('2026-10-01'),size:100};
 const work=[{key:C.fingerprint(m),headerMessageId:m.headerMessageId,date:+m.date,size:100,source:'source',target:'target',ruleId:'r1',created:Date.now(),rulesVersion:0,stage:'attempted'}];
 const {app,tick}=await healthBackground({work});await app.writeChain;
 assert.equal(app.engine.fault,'uncertain_move');assert.equal(app.autoRestartAt(),null);
 assert.equal(await app.maybeAutoRestart(tick.now()+24*3600000),false);assert.equal(app.engine.fault,'uncertain_move');assert.equal(app.engine.blocked(),1);
 assert.equal(app.snapshot().autoRestartAt,null);
});
test('auto-restart: a busy engine waits for the next pulse instead of resetting the delay',async()=>{
 const {app,tick}=await healthBackground({});
 app.engine.stop('internal_error',{phase:'unknown'});
 const due=app.autoRestartAt();assert(due>tick.now());
 app.engine.busy=true;assert.equal(await app.maybeAutoRestart(due+1),false);assert.equal(app.autoRestartAt(),due);
 app.engine.busy=false;assert.equal(await app.maybeAutoRestart(due+1),true);assert.equal(app.engine.fault,'');
 /* Användarens egen paus rörs inte av omstarten. */
 assert.equal(app.engine.config.paused,true);
});
test('olast-återställning: nytt id i målmappen hittas via Message-ID utan fellogg',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);const e=unreadEngine(app);
 e.config.rules[0].unreadAction='keep';
 /* IMAP-synk efter första återställningen: Thunderbird byter id och mejlet blir läst igen. */
 const update=api.messages.update;let first=true;
 api.messages.update=async(id,patch)=>{await update(id,patch);if(first){first=false;w.message.id=123;w.message.read=true;}};
 assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+new Date('2026-10-08')),100),99);
 await tick.flush(20);
 assert(w.updated.some(x=>x.id===123&&x.patch.read===false),'det nya id:t markeras oläst');
 assert.equal(errorLogs(app).length,0);
 assert(!app.logs.some(x=>/aterstall_olast_misslyckades/.test(x.data?.detail||'')));
});
test('olast-återställning: försvunnet mejl ger en enda informationsrad, inget fel',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);const e=unreadEngine(app);
 e.config.rules[0].unreadAction='keep';
 const update=api.messages.update;
 api.messages.update=async(id,patch)=>{await update(id,patch);w.message.folder.id='elsewhere';};
 assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+new Date('2026-10-08')),100),99);
 await tick.flush(20);
 assert.equal(errorLogs(app).length,0);
 assert.equal(app.logs.filter(x=>/olast_aterstallning/.test(x.data?.detail||'')).length,1);
});

/* ── Självläkning i bakgrunden (1.0.48) ────────────────────────────────── */
test('självläkning: osäker flytt utreds enligt schema och spärren hävs när svaret är säkert',async()=>{
 const m={headerMessageId:'id@invalid',date:new Date('2026-10-01'),size:100};
 const work=[{key:C.fingerprint(m),headerMessageId:m.headerMessageId,date:+m.date,size:100,source:'source',target:'target',ruleId:'r1',created:Date.now(),rulesVersion:0,stage:'attempted'}];
 const {app,tick,api}=await healthBackground({work});await app.writeChain;
 assert.equal(app.engine.fault,'uncertain_move');
 const now=tick.now(),due=app.nextHealAt(now);
 assert(due>now&&due<=now+2*60000+1000,'första kontrollen efter två minuter');
 assert.equal(app.snapshot().healAt,due);
 assert.equal(await app.selfHeal(due-1000),null);
 /* Inget hittas: spärren ligger kvar och nästa försök skjuts upp. */
 const first=await app.selfHeal(due+1);assert.equal(first.unresolved,1);assert.equal(app.engine.fault,'uncertain_move');
 const next=app.nextHealAt(due+1);assert(next>=due+1+5*60000-1);
 /* Mejlet ligger kvar i källan: flytten blev aldrig av. */
 api.messages.query=async q=>({messages:q.folderId==='source'?[{id:7,folder:{id:'source',accountId:'a'},headerMessageId:m.headerMessageId,date:m.date,size:100}]:[]});
 const second=await app.selfHeal(next+1);assert.deepEqual(second,{confirmed:0,notMoved:1,unresolved:0});
 assert.equal(app.engine.fault,'');assert.equal(app.engine.blocked(),0);assert.equal(app.snapshot().healAt,null);
 assert.equal(app.snapshot().lastHeal.notMoved,1);
});
test('självläkning: oläsbar lagring utreds aldrig automatiskt',async()=>{
 const {app,tick}=await healthBackground({health:{global:null,holds:[{message:'SECRET'}]}});
 assert.equal(app.engine.fault,'invalid_storage');assert.equal(app.nextHealAt(),null);
 assert.equal(await app.selfHeal(tick.now()+24*3600000),null);assert.equal(app.engine.fault,'invalid_storage');
});
test('självläkning: ett undantag i pulsen tystar den aldrig',async()=>{
 const {app,tick}=await loadBackground();
 const before=tick.pending();
 app.refreshReaderPause=()=>{throw new TypeError('trasig');};
 app.pulse();
 assert(tick.pending()>=1&&app.timer,'nästa puls är bokad');
 assert(app.logs.some(x=>/puls_fel TypeError/.test(x.data?.detail||'')));
 void before;
});
test('självläkning: upprepade stopp ger växande väntetid före omstart',async()=>{
 const {app}=await healthBackground({});
 assert.equal(app.autoRestartDelay(),20*60000);
 app.restartStreak=1;assert.equal(app.autoRestartDelay(),40*60000);
 app.restartStreak=2;assert.equal(app.autoRestartDelay(),80*60000);
 app.restartStreak=9;assert.equal(app.autoRestartDelay(),4*3600000);
 app.restartStreak=0;
 const t0=Date.now();app.engine.stop('internal_error',{phase:'unknown'});
 const due=app.autoRestartAt(t0);assert.equal(await app.maybeAutoRestart(due+1),true);assert.equal(app.restartStreak,0);
 app.engine.stop('internal_error',{phase:'unknown'});
 const due2=app.autoRestartAt(due+2);assert.equal(await app.maybeAutoRestart(due2+1),true);
 assert.equal(app.restartStreak,1,'stopp direkt efter omstart dubblar nästa väntan');
});

/* ── Uppdateringsskydd (1.0.49) ────────────────────────────────────────── */
function storedApi(initial){
 const api=stubApi(),stored=structuredClone(initial);
 api.storage.local.get=async keys=>{const out={};for(const k of [].concat(keys||[]))if(k in stored)out[k]=structuredClone(stored[k]);return out;};
 api.storage.local.set=async obj=>{Object.assign(stored,structuredClone(obj));};
 api.runtime.getManifest=()=>({version:'9.9.9'});
 return {api,stored};
}
test('uppdatering: kopia av regler och inställningar sparas före start, inget skrivs över',async()=>{
 const config={...C.defaults(),paused:true,rules:[{...exportRule,source:'inbox'}]};
 const prefs={theme:'dark',fontSize:16};
 const {api,stored}=storedApi({config,prefs,learned:{x:1},appVersion:'1.0.48',beforeReaderMigration:1});
 const {app}=await loadBackground(api);
 assert.equal(stored.appVersion,'9.9.9');
 assert.equal(stored.updateSnapshots.length,1);
 const snap=stored.updateSnapshots[0];
 assert.equal(snap.from,'1.0.48');assert.equal(snap.to,'9.9.9');
 assert.deepEqual(snap.config,config);assert.deepEqual(snap.prefs,prefs);assert.deepEqual(snap.learned,{x:1});
 assert.deepEqual(stored.config,config,'reglerna i lagringen är oförändrade');assert.deepEqual(stored.prefs,prefs);
 assert(app.logs.some(x=>/uppdatering 1\.0\.48 till 9\.9\.9: kopia sparad/.test(x.data?.detail||'')));
 /* Samma version igen: ingen ny kopia. */
 await loadBackground(api);assert.equal(stored.updateSnapshots.length,1);
});
test('uppdatering: högst tre kopior sparas och en ny installation får ingen',async()=>{
 const {api,stored}=storedApi({});
 await loadBackground(api);assert.equal(stored.updateSnapshots,undefined);assert.equal(stored.appVersion,'9.9.9');
 const old=[1,2,3].map(i=>({from:'1.0.'+i,to:'1.0.'+(i+1),at:'x'}));
 const two=storedApi({config:{...C.defaults()},appVersion:'1.0.4',updateSnapshots:old,beforeReaderMigration:1});
 await loadBackground(two.api);
 assert.equal(two.stored.updateSnapshots.length,3);assert.equal(two.stored.updateSnapshots[0].from,'1.0.4');
});
test('uppdatering: oläsbara regler skrivs aldrig över av en vanlig sparning eller en tom säkerhetskopia',async()=>{
 const broken={schema:1,rules:'inte en lista',secretKeep:true};
 const {api,stored}=storedApi({config:broken,appVersion:'9.9.9'});
 const downloads=[];api.downloads.download=async x=>{downloads.push(x);return 1;};
 const {app,tick}=await loadBackground(api);
 assert.equal(app.storageProtected,true);assert.equal(app.engine.fault,'invalid_storage');
 assert.equal(app.snapshot().storageProtected,true);
 await assert.rejects(app.save({...C.defaults()}),e=>e.code==='storage_protected');
 await assert.rejects(app.handle({type:'setMode',paused:false,dryRun:true,revision:app.engine.config.revision}),e=>e.code==='storage_protected');
 assert.deepEqual(stored.config,broken,'de oläsbara reglerna ligger kvar exakt');
 const backup=await app.autoBackup();assert.equal(backup.written,false);assert.equal(backup.reason,'protected');
 await tick.flush(20);assert.equal(downloads.filter(d=>/sortbro-regler/.test(d.filename)).length,0,'ingen tom kopia skrivs till disken');
 assert(errorLogs(app).some(x=>/uppdateringsskydd/.test(x.data?.detail||'')));
 /* Ett uttryckligt val ersätter reglerna och häver skyddet. */
 await app.save({...C.defaults(),rules:[]},{replaceStored:true});
 assert.equal(app.storageProtected,false);assert.notDeepEqual(stored.config,broken);
});
test('uppdatering: tom regellista ger ingen automatisk säkerhetskopia, knappen fungerar ändå',async()=>{
 const {app,api}=await loadBackground();
 const downloads=[];api.downloads.download=async x=>{downloads.push(x);return 1;};
 fakeEngineWithRules(app);app.lastBackupWeek='';
 const auto=await app.autoBackup();assert.equal(auto.written,false);assert.equal(auto.reason,'empty');
 assert.equal(downloads.filter(d=>/sortbro-regler/.test(d.filename)).length,0);
});

test('loopspärr: fler än 20 kontroller på 2 sekunder ger 2 s paus och en loggrad',async()=>{
 const {app}=await loadBackground();
 const delays=[];for(let i=0;i<25;i++)delays.push(app.kickDelay());
 assert.equal(delays.slice(0,20).every(d=>d===0),true,'vanlig användning väntar inte');
 assert.equal(delays[24],2000,'en snurrande loop bromsas');
 assert.equal(app.logs.filter(x=>/loopsparr/.test(x.data?.detail||'')).length,1,'loggas en gång');
});

test('ett mejl i taget: kick med paus väntar, utan paus körs direkt',async()=>{
 const {app,tick}=await loadBackground();
 await tick.flush(50);app.engine.tick=async()=>{};
 /* Kör timers en i taget tills just kick-timern har körts; mät hur lång tid det tog. */
 const fired=async delay=>{
  app.kickTimes=[];if(app.kickTimer){tick.clearTimeout(app.kickTimer);app.kickTimer=null;}
  const start=tick.now();app.kick(delay);assert(app.kickTimer,'kick bokar en kontroll');
  for(let i=0;i<500&&app.kickTimer;i++)await tick.flush(1);
  assert.equal(app.kickTimer,null,'kontrollen kördes');return tick.now()-start;
 };
 assert(await fired(1000)>=1000,'nästa flytt väntar på pausen');
 assert.equal(await fired(0),0,'utan paus körs kontrollen direkt');
 const long=await fired(10*60000);assert(long>=60000&&long<=60000,'pausen är högst en minut: '+long);
});

/* 1.0.53: Thunderbird hann inte skapa läsfönstret (window_error, reader_create,
   timeout). Ingen flytt hade startat – mejlet ska vänta och provas igen, inte
   stoppa hela bevakningen. */
test('före: läsfönster som inte hinner skapas väntar och provas igen, utan stopp',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);
 const record={key:'job',ruleId:'r1'};e.records.set('job',record);
 const create=api.windows.create;let hang=true;
 api.windows.create=args=>hang?new Promise(()=>{}):create(args);
 assert.equal(await tick.settle(app.beforeMove(w.message,record),400),false);
 assert.equal(e.fault,'','en långsam Thunderbird stoppar inte bevakningen');
 assert.equal(app.readerTimeouts.get('job').count,1);
 assert(app.logs.some(x=>/svarade inte i tid \(reader_create\)/.test(x.data?.detail||'')),'väntan loggas');
 /* Före väntetiden: inget nytt fönster. */
 const before=w.opened.length;
 assert.equal(await tick.settle(app.beforeMove(w.message,record),50),false);assert.equal(w.opened.length,before);
 /* Efter väntetiden svarar Thunderbird: fönstret öppnas och väntan nollställs. */
 hang=false;tick.advance(61000);
 assert.equal(await tick.settle(app.beforeMove(w.message,record),400),false);
 assert.equal(e.fault,'');assert(app.beforeWindows.get('job')?.confirmed);assert.equal(app.readerTimeouts.has('job'),false);
});
test('1.0.56: tidsgränser i läsfönstret stoppar aldrig bevakningen, efter fyra väntar vi tio minuter i taget',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);
 const record={key:'job',ruleId:'r1'};e.records.set('job',record);
 api.windows.create=()=>new Promise(()=>{});
 for(let i=0;i<6;i++){assert.equal(await tick.settle(app.beforeMove(w.message,record),400),false);assert.equal(e.fault,'','försök '+(i+1)+' väntar');tick.advance(11*60000);}
 assert.equal(app.readerTimeouts.get('job').count,6);
 assert.equal(app.readerFailure.reason,'timeout');
});

/* ── 1.0.55: Flytta först, visa sedan ─────────────────────────────────────── */
test('1.0.55: efter flytt visas mejlet i SortBros läsfönster i målmappen',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);
 const e=unreadEngine(app,{epoch:0});e.config.rules[0].readAfterMove=true;
 const run=app.readAfter({ruleId:'r1',targetFolderId:'fin',sourceFolderId:'inbox',headerMessageId:'<h@x>',date:+new Date('2026-10-08')});
 assert.equal(app.afterOpening,1,'räknas som på väg direkt');
 assert.equal(await app.readAfterBusy(),true,'nästa flytt väntar medan fönstret öppnas');
 const tab=await tick.settle(run,100);
 assert.ok(Number.isSafeInteger(tab?.id),'läsfönstret öppnades');
 assert.equal(w.opened.length,1);assert.match(w.opened[0].url,/reader\.html#/);
 const entry=[...app.readers.values()][0];assert.equal(entry.data.after,true,'fönstret vet att mejlet redan är flyttat');
 assert.equal(app.afterOpening,0);
 assert.equal(await app.readAfterBusy(),true,'öppet fönster: nästa flytt väntar');
 assert.ok(app.logs.some(x=>/efter flytt: mejltext visad/.test(x.data?.detail||'')));
 w.tabs.delete(tab.id);app.windowClosed(tab.id);
 assert.equal(await app.readAfterBusy(),false,'stängt fönster: nästa flytt får gå');
 assert.equal(e.fault,'','bevakningen är igång');
});
test('1.0.55: hittas mejlet inte i målmappen öppnas inget och bevakningen stoppas inte',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);const e=unreadEngine(app,{epoch:0});e.config.rules[0].readAfterMove=true;
 const query=api.messages.query;api.messages.query=async q=>q.folderId==='inbox'?{messages:[{...w.message,id:7,folder:{id:'inbox'}}]}:query(q);
 assert.equal(await tick.settle(app.readAfter({targetFolderId:'fin',sourceFolderId:'inbox',headerMessageId:'<h@x>',date:+new Date('2026-10-08')}),100),null);
 assert.equal(w.opened.length,0);assert.equal(e.fault,'');assert.equal(app.afterOpening,0);
 assert.ok(app.logs.some(x=>/efter flytt: mejlet hittades inte/.test(x.data?.detail||'')));
});
test('1.0.55: Före-fönster öppnas inte medan ett efter-fönster är på väg',async()=>{
 const {app,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app);e.records.set('a',{});
 app.afterOpening=1;assert.equal(await app.beforeMove(w.message,{key:'a'}),false);assert.equal(w.opened.length,0);app.afterOpening=0;
});
test('1.0.55: regel med flytta först öppnar inget vanligt Thunderbird-fönster efter flytt',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);const e=unreadEngine(app);e.config.rules[0].readAfterMove=true;
 assert.equal(await tick.settle(app.openUnread(7,'r1','fin','<h@x>','inbox',+new Date('2026-10-08')),100),99);
 assert.equal(w.opened.length,0,'inget messageDisplay-fönster – läsfönstret sköts av readAfter');
});

/* 1.0.56 stängde läsfönster utan jobb. 1.0.61: SortBro stänger aldrig ett
   läsfönster självt – fönstret är öppet tills du gör ett val. Ett fönster utan
   jobb har ingen mejltext och spärrar inte heller flyttarna. */
test('1.0.61: kvarblivet läsfönster utan jobb (dokument) stängs inte och spärrar inte',async()=>{
 const {app,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 let closed=0;const view={location:{href:api.runtime.getURL('reader.html')+'#gammal'},close(){closed++;}};
 api.extension.getViews=()=>[view];
 assert.equal(await app.windowOpen(w.message),false,'flyttarna fortsätter');
 assert.equal(closed,0,'fönstret stängs inte');
});
test('1.0.61: kvarblivet läsfönster utan jobb (flik) stängs inte och spärrar inte',async()=>{
 const {app,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 w.tabs.set(55,{id:55,windowId:155,type:'content',url:api.runtime.getURL('reader.html')+'#gammal'});
 assert.equal(await app.windowOpen(w.message),false);
 await new Promise(r=>setImmediate(r));
 assert.deepEqual([...w.removed],[]);
});
test('1.0.61: öppet läsfönster räknas inte som stängt bara för att fliklistan saknar det',async()=>{
 const {app,api}=await loadBackground();windowApi(api,app);unreadEngine(app);
 app.readers.set('tok',{tabId:60,ready:true,closed:false,data:{}});
 app.mailWindows.set(60,{messageId:1,folderId:'x',headerMessageId:'<o@x>',beforeKey:'job',readerToken:'tok'});
 app.beforeWindows.set('job',{tabId:60,confirmed:true,closed:false});
 api.extension.getViews=()=>[{location:{href:api.runtime.getURL('reader.html')+'#tok'}}];
 assert.equal(await app.windowStillOpen(60),true,'dokumentet finns: fönstret är öppet');
 assert.equal(app.beforeWindows.get('job').closed,false,'ingen flytt medan du läser');
 api.extension.getViews=()=>[];
 assert.equal(await app.windowStillOpen(60),false,'stängt på riktigt');
 assert.equal(app.beforeWindows.get('job').closed,true);
});
test('1.0.61: uppdatering väntar medan ett läsfönster är öppet, även efter trettio minuter',async()=>{
 const {app,api}=await loadBackground();windowApi(api,app);unreadEngine(app);
 let reloads=0;api.runtime.reload=()=>{reloads++;};
 app.mailWindows.set(60,{messageId:1,folderId:'x',headerMessageId:'<o@x>',readerToken:'tok'});
 app.pendingUpdate='9.9.9';app.updateDeadline=Date.now()-1;
 assert.equal(await app.applyPendingUpdate(),false);assert.equal(reloads,0,'ingen omladdning medan du läser');
 assert.equal(app.pendingUpdate,'9.9.9','uppdateringen ligger kvar');
 assert(app.logs.some(l=>/vantar tills lasfonstret stangs/.test(l.data?.detail||'')));
 app.mailWindows.clear();
 assert.equal(await app.applyPendingUpdate(),true);assert.equal(reloads,1,'fönstret stängt: nu uppdateras det');
});
test('1.0.56: läsfönster med levande jobb stängs inte',async()=>{
 const {app,api}=await loadBackground();const w=windowApi(api,app);unreadEngine(app);
 app.readers.set('levande',{tabId:56,ready:true,closed:false,data:{}});
 w.tabs.set(56,{id:56,windowId:156,type:'content',url:api.runtime.getURL('reader.html')+'#levande'});
 app.mailWindows.set(56,{messageId:1,folderId:'x',headerMessageId:'<o@x>',readerToken:'levande'});
 assert.equal(await app.windowOpen(w.message),false,'ett annat mejls fönster spärrar inte det här');
 assert.equal(w.removed.length,0);
});

/* 1.0.59: läsfönstret läggs överst när det öppnas. */
test('1.0.59: SortBros läsfönster läggs överst när det öppnas',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);
 const e=unreadEngine(app,{epoch:0});e.config.rules[0].readAfterMove=true;
 const raised=[];api.windows.update=async(id,props)=>{raised.push({id,props:JSON.stringify(props)});return {id};};
 const tab=await tick.settle(app.readAfter({ruleId:'r1',targetFolderId:'fin',sourceFolderId:'inbox',headerMessageId:'<h@x>',date:+new Date('2026-10-08')}),100);
 assert.ok(Number.isSafeInteger(tab?.id));
 assert(raised.length>=1,'fönstret får fokus');
 assert(raised.every(r=>r.id===tab.windowId&&r.props==='{"focused":true,"drawAttention":true}'),'rätt fönster läggs överst');
});
test('1.0.59: fönster som inte går att lägga överst hindrar inte läsfönstret',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);
 const e=unreadEngine(app,{epoch:0});e.config.rules[0].readAfterMove=true;
 api.windows.update=()=>{throw new Error('nej');};
 const tab=await tick.settle(app.readAfter({ruleId:'r1',targetFolderId:'fin',sourceFolderId:'inbox',headerMessageId:'<h@x>',date:+new Date('2026-10-08')}),100);
 assert.ok(Number.isSafeInteger(tab?.id),'läsfönstret visas ändå');
});

/* ── 1.0.60: flik som inte svarar, väntetid och felrapport ─────────────────── */
function stuckEngine(app){
 const E=require(path.join(ROOT,'addon','engine.js'));
 const stuck=new Map([[70,{id:70,type:'mail',windowId:1,index:2,folder:'Inkorgen',windowType:'normal',since:Date.now(),count:3}],[4,{id:4,type:'mail',windowId:1,index:0,folder:'Arkiv',windowType:'normal',since:Date.now(),count:1}]]);
 let retried=0;
 const engine=fakeEngine(app,{displayStuckTabs:stuck,tabClosable:E.prototype.tabClosable,tabLabel:E.prototype.tabLabel,retryDisplay:()=>{retried++;},
  displayState:()=>({waiting:true,attempts:3,retryAt:Date.now()+60000,tabs:[...stuck.values()]}),ruleState:()=>({active:'r2',parked:[{id:'r1',since:Date.now()-600000,reason:'display'}]})});
 engine.config={...C.defaults(),dryRun:false,rules:[{id:'r1',name:'Mejl från fortnox.se',enabled:true},{id:'r2',name:'Order',enabled:true}]};
 return {engine,stuck,retried:()=>retried};
}
test('1.0.60: bara flikar som motorn sett hänga kan visas eller stängas',async()=>{
 const {app,api}=await loadBackground();const {stuck,retried}=stuckEngine(app);
 const updated=[],removed=[];api.tabs.update=async(id,p)=>{updated.push([id,JSON.stringify(p)]);};api.tabs.remove=async id=>{removed.push(id);};
 await app.handle({type:'focusStuckTab',tabId:70});
 assert.deepEqual(updated,[[70,'{"active":true}']],'fliken aktiveras');
 await assert.rejects(app.handle({type:'focusStuckTab',tabId:99}),'okänd flik avvisas');
 await assert.rejects(app.handle({type:'closeStuckTab',tabId:70}),'stängning kräver bekräftelse');
 await assert.rejects(app.handle({type:'closeStuckTab',tabId:4,confirmed:true}),'huvudfönstrets första flik stängs aldrig');
 await assert.rejects(app.handle({type:'closeStuckTab',tabId:99,confirmed:true}),'okänd flik stängs aldrig');
 assert.deepEqual(removed,[]);
 await app.handle({type:'closeStuckTab',tabId:70,confirmed:true});
 assert.deepEqual(removed,[70]);assert.equal(stuck.has(70),false);assert.equal(retried(),1,'visningskontrollen provas igen');
 assert(app.logs.some(l=>/anvandaren stangde flik 70 \(mejlflik, mapp Inkorgen, huvudfonster\)/.test(l.data?.detail||'')));
});
test('1.0.60: väntetiden sparas, ogiltiga värden avvisas och saknat värde behåller det gamla',async()=>{
 const stored={config:{...C.defaults(),rules:[{id:'r1',name:'Mejl',enabled:true,source:'inbox',target:'fin',match:'any',conditions:[{field:'domain',op:'equals',value:'example.se'}]}]}};
 const api=stubApi();api.storage.local.get=async()=>structuredClone(stored);api.storage.local.set=async data=>Object.assign(stored,structuredClone(data));
 const {app}=await loadBackground(api);
 const base=()=>({revision:app.engine.config.revision,moveMode:'read',hourly:true,sweepMinutes:60,newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,autoBackup:true,autoClear:true});
 assert.equal(app.engine.config.ruleWaitMinutes,1,'1 minut som standard');
 await app.handle({type:'setOptions',...base(),ruleWaitMinutes:10});
 assert.equal(app.engine.config.ruleWaitMinutes,10);assert.equal(stored.config.ruleWaitMinutes,10,'sparas');
 await app.handle({type:'setOptions',...base()});
 assert.equal(app.engine.config.ruleWaitMinutes,10,'saknat värde behåller det gamla');
 await assert.rejects(app.handle({type:'setOptions',...base(),ruleWaitMinutes:7}));
 assert.equal(app.engine.config.ruleWaitMinutes,10);
});
test('1.0.60: felrapporten har läget, väntande regel, flik som inte svarar och bara två timmars logg',async()=>{
 const {app,api,tick}=await loadBackground();stuckEngine(app);
 api.runtime.getPlatformInfo=async()=>({os:'win',arch:'x86-64'});
 const now=Date.now();
 app.logs=[C.event('debug',0,now-3*3600000,'gammal rad'),C.event('debug',0,now-600000,'visningskontroll: flik 70 svarade inte')];
 const text=await app.handle({type:'exportReport'});
 assert.match(text,/^SORTBRO – FELRAPPORT/);
 assert.match(text,/Plattform: win x86-64/);
 assert.match(text,/Bevakning: aktiv/);
 assert.match(text,/Regel med turen: Order \(r2\)/);
 assert.match(text,/Vantande regel: Mejl från fortnox.se \(r1\) - orsak display/);
 assert.match(text,/Flik som inte svarar: 70 \(mejlflik, mapp Inkorgen, huvudfonster\)/);
 assert.match(text,/visningskontroll: flik 70 svarade inte/);
 assert.doesNotMatch(text,/gammal rad/,'bara de senaste två timmarna');
 assert.match(text,/Sekretess: ingen mejltext/);
});

/* 1.0.62: stängt läsfönster → mejlet flyttas direkt. */
test('1.0.62: stängt läsfönster ber motorn ta just det mejlet först',async()=>{
 const {app,api}=await loadBackground();windowApi(api,app);const e=unreadEngine(app);
 const asked=[];e.readerClosed=key=>{asked.push(key);return true;};
 app.mailWindows.set(60,{messageId:1,folderId:'inbox',headerMessageId:'<o@x>',beforeKey:'job',readerToken:'tok',windowId:160});
 app.beforeWindows.set('job',{tabId:60,confirmed:true,closed:false});
 app.windowRemoved(160);
 assert.deepEqual(asked,['job']);assert.equal(app.beforeWindows.get('job').closed,true);assert.equal(app.mailWindows.has(60),false);
 assert(app.logs.some(l=>/lasfonstret stangt - mejlet flyttas nu/.test(l.data?.detail||'')));
});
test('1.0.62: obekräftat läsfönster som stängs flyttar inget',async()=>{
 const {app,api}=await loadBackground();windowApi(api,app);const e=unreadEngine(app);
 const asked=[];e.readerClosed=key=>{asked.push(key);return true;};
 app.mailWindows.set(61,{messageId:1,folderId:'inbox',headerMessageId:'<o@x>',beforeKey:'job2',readerToken:'tok2',windowId:161});
 app.windowClosed(61);
 assert.deepEqual(asked,[],'utan bekräftad visning tas inget först');
});

/* 1.0.64: ett läsfönster får högst en minut på sig att visa mejlet. */
test('1.0.64: läsfönster som inte visar något på 1 min stängs, mejlet läggs sist och nästa tas',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';
 const skipped=[];const e=unreadEngine(app,{skipJob:key=>{skipped.push(key);return true;}});e.records.set('job',{});
 w.readerReady=false;
 assert.equal(await tick.settle(app.beforeMove(w.message,{key:'job',ruleId:'r1'}),100),false);
 await tick.flush(50);
 assert.equal(w.removed.length,1,'fönstret som inte visade något stängdes');
 assert.equal(app.readers.size,0);assert.equal(app.mailWindows.size,0);assert.equal(app.beforeWindows.size,0,'ingen flytt godkänd');
 assert.deepEqual(skipped,['job'],'mejlet läggs sist i kön');
 assert(app.readerTimeouts.get('job')?.count>=1,'mejlet tas igen senare');
 assert.equal(e.fault,'','bevakningen stoppas inte');
 assert(app.logs.some(l=>/visade inget pa 1 min - stangt, mejlet tas igen senare, nasta mejl tas nu/.test(l.data?.detail||'')));
 /* Nästa mejl får sitt fönster direkt. */
 e.records.set('next',{});
 await tick.settle(app.beforeMove(w.message,{key:'next',ruleId:'r1'}),100);
 assert.equal(w.opened.length,2,'nästa mejl öppnas');
});
test('1.0.64: läsfönster som visar mejlet stängs aldrig av minutgränsen',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';
 const e=unreadEngine(app,{skipJob:()=>true});e.records.set('job',{});
 await tick.settle(app.beforeMove(w.message,{key:'job',ruleId:'r1'}),100);
 tick.advance(10*60000);await tick.flush(50);
 assert.deepEqual(w.removed,[],'fönstret är öppet tills du stänger det');
 assert.equal(app.beforeWindows.get('job')?.confirmed,true);
 assert.equal(await app.staleReader([...app.readers.keys()][0]),false);
});
test('1.0.64: sent läsfönster som inte visar något stängs också efter 1 min',async()=>{
 const {app,tick,api}=await loadBackground();const w=windowApi(api,app);w.message.folder.id='inbox';const e=unreadEngine(app,{skipJob:()=>true});e.records.set('job',{});
 api.windows.create=()=>new Promise(resolve=>tick.setTimeout(()=>{w.tabs.set(55,{id:55,windowId:155});resolve({id:155,tabs:[{id:55}]});},12000));
 await tick.settle(app.beforeMove(w.message,{key:'job'}),100);await tick.flush(60);
 assert.deepEqual(w.removed,[55]);assert.equal(app.mailWindows.size,0);assert.equal(app.beforeWindows.size,0);
});
test('1.0.64: viloperiod stoppar automatiska svep',async()=>{
 const {app}=await loadBackground();let swept=0;fakeEngine(app,{restState:()=>({resting:true,until:0}),sweepAll:async()=>{swept++;return {scanned:0,queued:0};}});
 const r=await app.autoSweep();assert.equal(r.skipped,'resting');assert.equal(swept,0);
});
test('1.0.64: viloperioden sparas, valideras och finns i felrapporten',async()=>{
 const stored={config:{...C.defaults(),hourly:false,rules:[]}};
 const api=stubApi();api.storage.local.get=async()=>structuredClone(stored);api.storage.local.set=async data=>Object.assign(stored,structuredClone(data));
 const {app}=await loadBackground(api);
 assert.equal(app.engine.config.restOn,true,'på som standard');assert.equal(app.engine.config.restFrom,'20:00');assert.equal(app.engine.config.restTo,'08:30');assert.equal(app.engine.config.restWeekend,true);
 const base=()=>({revision:app.engine.config.revision,moveMode:'read',hourly:false,sweepMinutes:60,newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,autoBackup:true,autoClear:true});
 await app.handle({type:'setOptions',...base(),restOn:true,restFrom:'21:15',restTo:'07:00',restWeekend:false});
 assert.equal(stored.config.restFrom,'21:15');assert.equal(stored.config.restTo,'07:00');assert.equal(stored.config.restWeekend,false);
 await app.handle({type:'setOptions',...base()});
 assert.equal(app.engine.config.restFrom,'21:15','saknat värde behåller det gamla');
 await assert.rejects(app.handle({type:'setOptions',...base(),restFrom:'25:00'}));
 await assert.rejects(app.handle({type:'setOptions',...base(),restOn:'ja'}));
});

/* 1.0.69: snabbval i högermenyn – koppla avsändaren direkt till en regel. */
test('1.0.69: snabbvalet listar bara regler där avsändaren kan läggas till och byggs om vid ändring',async()=>{
 const api=stubApi(),created=[],removed=[];api.menus.create=async x=>created.push(x);api.menus.remove=async id=>removed.push(id);
 const {app}=await loadBackground(api);inboxAccount(api);const engine=senderFixture(app);
 engine.config.rules.push(C.validateRule({id:'and-rule',name:'OCH',enabled:true,source:'inbox',sourceAccount:'a',scope:'folder',target:'fin',match:'all',conditions:[{field:'domain',op:'equals',value:'a.se'},{field:'subject',op:'contains',value:'x'}]}));
 app.linkMenuKey='';await app.syncLinkMenu();
 assert(created.some(x=>x.id==='sortbro-link-sender'&&x.contexts.includes('message_list')),'huvudvalet finns');
 const kids=created.filter(x=>x.parentId==='sortbro-link-sender').map(x=>x.id);
 assert(kids.includes('sortbro-link:sender-rule'),'regeln Kvitton listas');
 assert(!kids.includes('sortbro-link:and-rule'),'OCH-regel med flera villkor listas inte');
 assert(kids.includes('sortbro-link-more'),'Fler val… finns');
 const count=created.length;await app.syncLinkMenu();assert.equal(created.length,count,'ingen ombyggnad utan ändring');
 engine.config.rules[0]={...engine.config.rules[0],name:'Kvitton 2'};await app.syncLinkMenu();
 assert(removed.includes('sortbro-link:sender-rule'),'gamla rader tas bort');
 assert(created.some(x=>x.id==='sortbro-link:sender-rule'&&x.title==='Kvitton 2'),'nytt namn visas');
});
test('1.0.69: ett klick lägger Från-adressen i regeln och sparar – dubbletter hoppas över',async()=>{
 const {app,api}=await loadBackground();inboxAccount(api);const engine=senderFixture(app);
 const info={selectedMessages:{messages:[{id:1,author:'Ny <NY@example.se>'},{id:2,author:'old@example.se'},{id:3,author:'ny@example.se'}]}};
 const result=await app.linkSender(info,'sender-rule');
 assert.deepEqual(JSON.parse(JSON.stringify(result)),{added:1,existing:1});
 const r=engine.config.rules[0];assert.equal(r.match,'any');assert.deepEqual(r.conditions.map(c=>c.value),['old@example.se','ny@example.se']);
 assert.equal(engine.config.revision,1);
 const again=await app.linkSender(info,'sender-rule');assert.equal(again.added,0);assert.equal(engine.config.revision,1,'inget nytt att spara');
});
test('1.0.69: snabbval på en regel där det inte går öppnar den vanliga dialogen',async()=>{
 const {app,api}=await loadBackground();inboxAccount(api);const engine=senderFixture(app,{conditions:[{field:'domain',op:'equals',value:'old.se'},{field:'subject',op:'contains',value:'Faktura'}]});
 const before=JSON.stringify(engine.config);
 await assert.rejects(app.linkSender({selectedMessages:{messages:[{id:1,author:'n@example.se'}]}},'sender-rule'),e=>e.code==='sender_and');
 assert.equal(JSON.stringify(engine.config),before,'ingenting sparat');
});

test('1.0.73: Kopiera dagens loggar tar alla dagens rader och alla kvarvarande fel, även äldre',async()=>{
 const {app,api}=await loadBackground();stuckEngine(app);
 api.runtime.getPlatformInfo=async()=>({os:'win',arch:'x86-64'});
 const now=Date.now(),start=new Date(now);start.setHours(0,0,30,0);
 const yesterday=new Date(start);yesterday.setDate(yesterday.getDate()-1);yesterday.setHours(23,0,0,0);
 app.logs=[C.event('debug',0,+yesterday,'rad fran igar'),C.event('debug',0,+start,'rad tidigt i dag'),C.event('debug',0,now-1000,'rad nyss')];
 app.errorLogs=[C.event('error',0,+yesterday,'fel_fran_igar'),C.event('error',0,+start,'fel_i_dag')];
 const text=await app.handle({type:'exportAllLogs'});
 assert.match(text,/^SORTBRO – DAGENS LOGGAR \d{4}-\d{2}-\d{2}/);
 const a=text.indexOf('1/3 LAGET JUST NU'),b=text.indexOf('2/3 KVARVARANDE'),c=text.indexOf('3/3 DAGENS TEKNISKA LOGG');
 assert(a>0&&b>a&&c>b,'alla tre delarna i ordning');
 assert.match(text.slice(a,b),/Bevakning: aktiv/,'läget just nu är med');
 assert.doesNotMatch(text.slice(a,b),/== Teknisk logg/,'rapportens eget loggutdrag tas inte med två gånger');
 assert.match(text.slice(b,c),/fel_i_dag/);assert.match(text.slice(b,c),/fel_fran_igar/,'kvarvarande fel från i går är med');
 assert.match(text,/2\/3 KVARVARANDE EJ ATGARDADE FEL \(alla dagar\)/);
 assert.match(text.slice(c),/rad tidigt i dag/,'hela dagen, även tidigt på morgonen');assert.match(text.slice(c),/rad nyss/);
 assert.doesNotMatch(text,/rad fran igar/,'inga tekniska rader från i går');
 assert.match(text.slice(a,b),/Sparrar: inga/,'spärrar visas alltid i läget');
});

/* 1.0.71: daglig hälsorapport i loggen. */
test('1.0.71: hälsorapporten summerar gårdagen en gång per dag och sparas',async()=>{
 const {app,api}=await loadBackground();fakeEngineWithRules(app);app.engine.config.restOn=false;
 const now=Date.now(),y=new Date(now);y.setDate(y.getDate()-1);y.setHours(12,0,0,0);const t=+y;
 app.logs=[C.event('moved',3,t),C.event('moved',2,t+1000),C.event('skipped',1,t),C.event('error',0,t,'motor_stoppad code=x'),
  C.event('debug',0,t,'kontrollsvep: alla mappar'),C.event('debug',0,t,'svep klart: skannade=5 koade=1'),C.event('debug',0,t+3600000,'svep klart: skannade=2 koade=0')];
 const saved=[];const set=api.storage.local.set;api.storage.local.set=async o=>{saved.push(o);return set?set(o):undefined;};
 assert.equal(app.maybeHealthReport(now),true);
 const line=app.logs.at(-1).data.detail;
 assert.match(line,/^halsorapport \d{4}-\d{2}-\d{2}: flyttade=5 hoppade=1 test=0 fel=1 svep=2 kontrollsvep=ja/);
 assert.match(line,/OBS: 1 fel - se felloggen/);
 assert.equal(app.maybeHealthReport(now+60000),false,'bara en rapport per dag');
 await new Promise(r=>setTimeout(r,20));
 assert(saved.some(o=>o.healthReportDay===app.logDayOf(now)&&/halsorapport/.test(o.lastHealthReport)),'dagen sparas så att en omstart inte skriver en till');
 assert.match(await app.reportText(now),/Senaste halsorapport: halsorapport/,'felrapporten visar senaste hälsorapporten');
});
test('1.0.71: hälsorapporten säger till när inget svep kördes eller Thunderbird var stängt',async()=>{
 const {app}=await loadBackground();fakeEngineWithRules(app);app.engine.config.restOn=false;
 const y=new Date();y.setDate(y.getDate()-1);y.setHours(10,0,0,0);const day=app.logDayOf(+y);
 assert.match(app.healthSummary(day,[]),/ingen aktivitet loggad - var Thunderbird stangt\?/);
 assert.match(app.healthSummary(day,[C.event('moved',1,+y)]),/svep=0 .*OBS: inget svep kordes/);
 assert.match(app.healthSummary(day,[C.event('debug',0,+y,'svep klart: skannade=1 koade=0'),C.event('debug',0,+y,'kontrollsvep: x')]),/allt ok$/);
});
test('1.0.71: ett svep skriver en svep klart-rad',async()=>{
 const {app}=await loadBackground();fakeEngineWithRules(app);
 await app.runAllRules(false);
 assert(app.logs.some(x=>/^svep klart: skannade=0 koade=0/.test(x.data.detail||'')));
});

test('1.0.73: felrapporten listar spärrar som stoppar flyttar',async()=>{
 const {app,api}=await loadBackground();stuckEngine(app);api.runtime.getPlatformInfo=async()=>({os:'win',arch:'x86-64'});
 app.engine.faultHolds=new Map([['account:konto-2',{scope:'account',accountId:'konto-2',folderId:'',code:'target_error',phase:'target_validate',reason:'folder_missing',at:Date.UTC(2026,11,10,9),ruleId:'r1'}]]);
 const text=await app.reportText();
 assert.match(text,/Sparrar: 1 \(las upp under Aktivitet/);
 assert.match(text,/Sparr: account konto-2 - kod target_error, fas target_validate, orsak folder_missing, sedan 2026-12-10T09:00:00.000Z, regel Mejl från fortnox.se \(r1\)/);
});
test('1.0.73: hälsorapporten räknar svep från äldre versioner utan svep klart-rad',async()=>{
 const {app}=await loadBackground();fakeEngineWithRules(app);app.engine.config.restOn=false;
 const y=new Date();y.setDate(y.getDate()-1);y.setHours(10,0,0,0);const day=app.logDayOf(+y);
 const rows=[C.event('debug',0,+y,'svep regel a (A): mappar=1'),C.event('debug',0,+y,'svep regel b (B): mappar=1'),C.event('debug',0,+y+3600000,'svep regel a (A): mappar=1'),C.event('debug',0,+y,'kontrollsvep: x')];
 assert.match(app.healthSummary(day,rows),/svep=2 kontrollsvep=ja - allt ok/);
});
/* ── 1.0.74: öppet mejl stängs, flyttas och öppnas igen ─────────────────── */
test('1.0.74: meddelandeflik markeras och stängs, förhandsvisning släpper markeringen',async()=>{
 const {app,api}=await loadBackground();
 const calls=[];
 api.tabs.query=async()=>[{id:4,type:'mail',windowId:1},{id:8,type:'messageDisplay',windowId:1},{id:9,type:'messageDisplay',windowId:2},{id:10,type:'content',windowId:1}];
 api.messageDisplay.getDisplayedMessages=async id=>id===10?[]:(id===4||id===8)?[{id:5}]:[{id:6}];
 api.windows.get=async id=>({id,type:id===2?'messageDisplay':'normal'});
 api.tabs.update=async(id,p)=>{calls.push('update '+id+' '+JSON.stringify(p));};
 api.tabs.remove=async id=>{calls.push('remove '+id);};
 api.mailTabs.setSelectedMessages=async(id,list)=>{calls.push('select '+id+' '+JSON.stringify(list));};
 const r=await app.releaseShown({id:5});
 assert.equal(r.ok,true);assert.equal(r.location,'tab');
 assert.deepEqual(calls,['select 4 []','update 8 {"active":true}','remove 8'],'rätt flikar, flik 9 (annat mejl) rörs inte');
 calls.length=0;const w=await app.releaseShown({id:6});
 assert.equal(w.location,'window');assert.deepEqual(calls,['update 9 {"active":true}','remove 9']);
});
test('1.0.74: svarar en flik inte görs ingenting',async()=>{
 const {app,api}=await loadBackground();const calls=[];
 api.tabs.query=async()=>[{id:8,type:'messageDisplay',windowId:1},{id:12,type:'messageDisplay',windowId:1}];
 api.messageDisplay.getDisplayedMessages=async id=>{if(id===12)throw Error('hänger');return [{id:5}];};
 api.tabs.remove=async id=>{calls.push(id);};
 assert.equal(await app.releaseShown({id:5}),null);assert.deepEqual(calls,[]);
 api.messageDisplay.getDisplayedMessages=async()=>[];
 assert.equal(await app.releaseShown({id:5}),null,'mejlet syns inte - ingen gissning');assert.deepEqual(calls,[]);
});
test('1.0.74: mejlet öppnas igen i målmappen i ny flik eller eget fönster',async()=>{
 const {app,api}=await loadBackground();const opened=[];const date=Date.UTC(2026,11,1);
 api.messages.query=async q=>q.folderId==='fin'?{messages:[{id:77,folder:{id:'fin'},headerMessageId:'h@x',date:new Date(date)}]}:{messages:[]};
 api.messageDisplay.open=async p=>{opened.push(JSON.stringify(p));return {id:1};};
 assert.equal(await app.reopenShown({location:'tab',targetFolderId:'fin',sourceFolderId:'inbox',headerMessageId:'h@x',date}),77);
 assert.equal(await app.reopenShown({location:'window',targetFolderId:'fin',sourceFolderId:'inbox',headerMessageId:'h@x',date}),77);
 assert.deepEqual(opened,['{"messageId":77,"location":"tab","active":true}','{"messageId":77,"location":"window"}']);
 assert(app.logs.some(l=>/oppnades igen i malmappen \(ny flik\)/.test(l.data?.detail||'')));
});
test('1.0.74: inställningen sparas och saknat värde behåller det gamla',async()=>{
 const stored={config:{...C.defaults(),rules:[]}};
 const api=stubApi();api.storage.local.get=async()=>structuredClone(stored);api.storage.local.set=async data=>Object.assign(stored,structuredClone(data));
 const {app}=await loadBackground(api);
 const base=()=>({revision:app.engine.config.revision,moveMode:'read',hourly:true,sweepMinutes:60,newInboxDirect:true,openWindow:true,verbose:true,fileLog:true,autoBackup:true,autoClear:true});
 assert.equal(app.engine.config.reopenShown,true);
 await app.handle({type:'setOptions',...base(),reopenShown:false});assert.equal(stored.config.reopenShown,false);
 await app.handle({type:'setOptions',...base()});assert.equal(app.engine.config.reopenShown,false,'saknat värde behåller det gamla');
 await assert.rejects(app.handle({type:'setOptions',...base(),reopenShown:'ja'}));
});
/* ── 1.0.75: spärrar syns som ej åtgärdade och provas igen ───────────────── */
test('1.0.75: aktiva spärrar syns i del 2 och i hälsorapporten',async()=>{
 const {app,api}=await loadBackground();stuckEngine(app);api.runtime.getPlatformInfo=async()=>({os:'win',arch:'x86-64'});app.engine.config.restOn=false;
 app.engine.faultHolds=new Map([['folder:f1',{scope:'folder',accountId:'a',folderId:'f1',code:'move_error',phase:'folder_query',reason:'timeout',at:Date.UTC(2026,11,7,9),ruleId:'r1'}]]);
 app.errorLogs=[];
 const text=await app.handle({type:'exportAllLogs'}),b=text.indexOf('2/3 KVARVARANDE'),c=text.indexOf('3/3 DAGENS');
 assert.match(text.slice(b,c),/Aktiva sparrar: 1 - ej atgardade/);
 const y=new Date();y.setDate(y.getDate()-1);y.setHours(10,0,0,0);
 assert.match(app.healthSummary(app.logDayOf(+y),[C.event('debug',0,+y,'svep klart: skannade=1 koade=0'),C.event('debug',0,+y,'kontrollsvep: x')]),/OBS: 1 sparr\(ar\) kvar - se Aktivitet/);
 app.engine.faultHolds=new Map();
 assert.doesNotMatch(await app.handle({type:'exportAllLogs'}),/Aktiva sparrar/);
});
test('1.0.75: pulsen provar spärrarna en gång i minuten',async()=>{
 const {app}=await loadBackground();let calls=0;app.engine.healHolds=async()=>{calls++;return 0;};
 app.cacheTickAt=0;app.pulseBody();app.pulseBody();
 assert.equal(calls,1);
});
test('1.0.76: hävd spärr startar ett svep',async()=>{
 const {app,tick}=await loadBackground();let sweeps=0;app.autoSweep=async()=>{sweeps++;return {};};
 app.afterHeal(2);tick.advance(1500);await tick.flush(5);
 assert.equal(sweeps,1);assert(app.logs.some(l=>/sparrar havda: 2 - svep startas/.test(l.data?.detail||'')));
});
test('1.0.77: lås upp kräver bekräftelse och startar ett svep',async()=>{
 const {app}=await loadBackground();const calls=[];let healed=0;
 app.engine.unlockHolds=async keys=>{calls.push(JSON.stringify(keys));return keys==='all'?3:1;};app.afterHeal=n=>{healed+=n;};
 await assert.rejects(app.handle({type:'unlockHold',key:'folder:x'}),'utan bekräftelse');
 await assert.rejects(app.handle({type:'unlockHold',confirmed:true}),'utan mapp');
 await app.handle({type:'unlockHold',key:'folder:x',confirmed:true});await app.handle({type:'unlockHold',all:true,confirmed:true});
 assert.deepEqual(calls,['["folder:x"]','"all"']);assert.equal(healed,4);
});
test('1.0.78: layoutvalet Extra luftig sparas',async()=>{
 const {app}=await loadBackground();
 const p=await app.handle({type:'prefs',prefs:{density:'airy'}});assert.equal(p.density,'airy');
 const q=await app.handle({type:'prefs',prefs:{density:'jattestor'}});assert.equal(q.density,'airy','okänt värde behåller det gamla');
});

/* 1.0.79: "Stäng fliken" mitt i ett stort svep stoppade hela motorn med
   internal_error när Thunderbird inte hann stänga fliken på 5 s. */
test('1.0.79: en flik som inte går att stänga stoppar aldrig bevakningen',async()=>{
 const api=stubApi();let listener=null;
 api.runtime.id='lasfilter@lokala-verktyg.invalid';api.runtime.onMessage.addListener=fn=>{listener=fn;};
 const {app,tick}=await loadBackground(api);const {engine,stuck}=stuckEngine(app);
 const stops=[];engine.stop=code=>stops.push(code);engine.fault='';
 api.tabs.remove=()=>Promise.reject(new Error('Invalid tab ID'));
 const sender={id:'lasfilter@lokala-verktyg.invalid',tab:{id:9}};
 const reply=await tick.settle(listener({type:'closeStuckTab',tabId:70,confirmed:true},sender));
 assert.equal(reply.success,false);assert.equal(reply.error,'tab_busy');
 assert.deepEqual(stops,[],'motorn stoppas inte');assert.equal(stuck.has(70),true,'fliken finns kvar i listan');
 assert(app.logs.some(l=>/flik 70 gick inte att stanga nu/.test(l.data?.detail||'')));
 api.tabs.remove=()=>new Promise(()=>{});
 const r2=await tick.settle(listener({type:'closeStuckTab',tabId:70,confirmed:true},sender));
 assert.equal(r2.error,'tab_busy','tidsgräns ger samma lugna besked');assert.deepEqual(stops,[]);
});
test('1.0.79: oväntat fel i en visa-knapp stoppar inte motorn, men i en sparande gör det',async()=>{
 const {app}=await loadBackground();const {engine}=stuckEngine(app);
 const stops=[];engine.stop=code=>stops.push(code);
 const r=app.rpcFailed({type:'status'},new TypeError('x'));
 assert.equal(r.error,'ui_action_failed');assert.deepEqual(stops,[]);
 assert(app.logs.some(l=>/knapp misslyckades: status - bevakningen fortsatter/.test(l.data?.detail||'')));
 assert.equal(app.rpcFailed({type:'closeStuckTab'},new C.RuleError('tab_busy')).error,'tab_busy');assert.deepEqual(stops,[]);
 assert.equal(app.rpcFailed({type:'saveRules'},new TypeError('x')).error,'internal_error');
 assert.deepEqual(stops,['internal_error'],'okänt fel när regler sparas stoppar som förut');
 app.rpcFailed({type:'status'},new C.RuleError('storage_error'));
 assert.deepEqual(stops,['internal_error','storage_error'],'lagringsfel stoppar alltid');
});

/* 1.0.81 */
test('1.0.81: mejlet öppnas igen vid andra försöket efter 3 s',async()=>{
 const {app,api,tick}=await loadBackground();const date=Date.UTC(2026,11,1);let tries=0;
 api.messages.query=async q=>q.folderId==='fin'?{messages:[{id:77,folder:{id:'fin'},headerMessageId:'h@x',date:new Date(date)}]}:{messages:[]};
 api.messageDisplay.open=async()=>{tries++;if(tries===1)throw Error('inte än');return {id:1};};
 assert.equal(await tick.settle(app.reopenShown({location:'tab',targetFolderId:'fin',sourceFolderId:'inbox',headerMessageId:'h@x',date})),77);
 assert.equal(tries,2);assert(app.logs.some(l=>/provar igen om 3 s/.test(l.data?.detail||'')));
 assert(app.logs.some(l=>/vid andra forsoket/.test(l.data?.detail||'')));assert.equal(app.logs.some(l=>l.event==='error'),false,'inget fel');
});
test('1.0.81: flyttmålet får en andra verifieringsrunda efter 10 s',async()=>{
 const {app,api,tick}=await loadBackground();unreadEngine(app,{config:{...C.defaults(),dryRun:false,moveMode:'direct',rules:[{id:'r1',enabled:true,name:'Mejl',unreadAction:'read'}]}});
 const date=Date.UTC(2026,11,1),start=tick.now();let updated=null;
 api.messages.query=async q=>q.folderId==='fin'&&tick.now()-start>=10000?{messages:[{id:88,folder:{id:'fin'},headerMessageId:'h@x',date:new Date(date)}]}:{messages:[]};
 api.messages.get=async id=>({id,folder:{id:'fin'},headerMessageId:'h@x',date:new Date(date)});
 api.messages.getFull=async()=>({headers:{}});
 api.messages.update=async(id,p)=>{updated=[id,p.read];};
 const r=await tick.settle(app.openUnread(5,'r1','fin','h@x','inbox',date),200);
 assert.equal(r,88);assert.deepEqual(updated,[88,true]);
 assert(app.logs.some(l=>/kunde inte verifieras an - provar igen om 10 s/.test(l.data?.detail||'')));
 assert.equal(app.logs.some(l=>l.event==='error'),false);
});
test('1.0.81: knappens färg visar läget',async()=>{
 const {app}=await loadBackground();const e=fakeEngine(app,{restState:()=>({resting:false}),ruleState:()=>({parked:[]}),displayState:()=>({}),faultHolds:new Map()});
 assert.equal(app.badgeState().color,'#2E7D32');assert.equal(app.badgeState().text,'✓');
 e.pending.set(1,{});e.pending.set(2,{});assert.equal(app.badgeState().text,'2');
 e.ruleState=()=>({parked:[{id:'r1'}]});assert.equal(app.badgeState().color,'#B7791F','väntande regel = gul');
 e.ruleState=()=>({parked:[]});e.restState=()=>({resting:true});assert.equal(app.badgeState().text,'z');
 e.restState=()=>({resting:false});e.config.paused=true;assert.equal(app.badgeState().color,'#B7791F');
 e.fault='move_error';assert.equal(app.badgeState().color,'#C62828');assert.equal(app.badgeState().text,'!');
 const set=[];app.engine=e;
});
test('1.0.81: fel som inte kommit tillbaka på 48 h flyttas till historiken',async()=>{
 const {app,tick}=await loadBackground();fakeEngine(app,{faultHolds:new Map()});
 const now=tick.now(),t=ms=>new Date(now-ms).toISOString();
 const row=(ms,detail)=>({time:t(ms),level:'error',event:'error',data:{count:0,detail}});
 app.errorLogs=[row(72*3600000,'flyttmal kunde inte verifieras'),row(60*3600000,'svep: mapp 12 svarade inte'),row(3600000,'svep: mapp 40 svarade inte')];
 assert.equal(app.archiveOldErrors(now),1,'bara felet som inte kommit tillbaka');
 assert.equal(app.errorLogs.length,2);assert.equal(app.oldErrors.length,1);assert.match(app.oldErrors[0].data.detail,/kunde inte verifieras/);
 app.engine.fault='move_error';app.errorLogs.push(row(80*3600000,'gammalt'));assert.equal(app.archiveOldErrors(now),0,'aldrig under ett stopp');
 app.engine.fault='';
 const report=await tick.settle(app.reportText(now));assert.match(report,/Aldre fel \(har inte kommit tillbaka pa 48 h\)/);
});
test('1.0.81: felrapporten slår ihop likadana rader',async()=>{
 const {app}=await loadBackground();
 const rows=[];for(let i=0;i<225;i++)rows.push({time:new Date(Date.UTC(2026,11,1,10,0,i)).toISOString(),level:'info',event:'debug',data:{count:0,detail:'jobb 5 visas fortfarande i nagon flik'}});
 rows.push({time:new Date(Date.UTC(2026,11,1,10,5)).toISOString(),level:'info',event:'moved',data:{count:1,detail:''}},{time:new Date(Date.UTC(2026,11,1,10,6)).toISOString(),level:'info',event:'moved',data:{count:1,detail:''}});
 const lines=app.compactLines(rows);
 assert.equal(lines.length,3,'en ihopslagen rad plus två flyttar');assert.match(lines[0],/×225 \(sista 2026-12-01T10:03:44/);
});
test('1.0.81: årsräknaren räknar flyttar och börjar om vid nyår',async()=>{
 const {app,tick}=await loadBackground();
 const now=tick.now(),y=new Date(now).getFullYear();
 app.yearMoved=app.cleanYearMoved(null,now);assert.equal(app.yearMoved.since,now,'första året räknas från installationen');
 app.log('moved',1);app.log('moved',1);app.log('queued',1);assert.equal(app.yearMoved.count,2);
 const next=app.cleanYearMoved({year:y-1,count:900,since:0},now);assert.deepEqual(JSON.parse(JSON.stringify(next)),{year:y,count:0,since:0},'nytt år från 1 januari');
 assert.equal(app.cleanYearMoved({year:y,count:-1,since:0},now).count,0,'trasigt värde nollas');
});
test('1.0.81: Avbryt svep och Gå dit stoppar aldrig bevakningen',async()=>{
 const {app,api}=await loadBackground();let cancelled=0;const stops=[];
 const e=fakeEngine(app,{cancelSweep:()=>{cancelled++;return cancelled===1;},shownState:()=>[{id:5,tabId:4,ruleId:'r1',since:1}]});e.stop=c=>stops.push(c);
 assert(app.uiOnlyTypes.has('cancelSweep')&&app.uiOnlyTypes.has('focusShownMail'));
 await app.handle({type:'cancelSweep'}).catch(()=>{});assert.equal(cancelled,1);
 await assert.rejects(app.handle({type:'cancelSweep'}),/bad_request/,'inget svep att avbryta');
 const focused=[];api.tabs.update=async(id,p)=>{focused.push([id,p.active]);};
 await app.handle({type:'focusShownMail',jobId:5}).catch(()=>{});assert.deepEqual(focused,[[4,true]]);
 await assert.rejects(app.handle({type:'focusShownMail',jobId:9}),/bad_request/);
 assert.deepEqual(stops,[]);
});
