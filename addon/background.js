'use strict';
const C=LasCore,B=browser;
const App={engine:null,logs:[],errorLogs:[],backups:[],prefs:{theme:'system',fontSize:14,density:'comfortable',lineSpacing:'normal',introCollapsed:false,lastRule:'',lastTarget:'',lang:'sv',season:'auto'},writeChain:Promise.resolve(),editChain:Promise.resolve(),mailTab:null,uiTab:null,timer:null,sweepTimer:null,kickTimer:null,logTimer:null,fileLogTimer:null,fileLogFailAt:0,lastPruneDay:'',changeTimer:null,keepUnread:new Map(),prefill:null,prefillSerial:0,lastAutoSweep:null,lastTickAt:0,startedAt:0,startSweepDone:false,
 /* "Lär av din flytt": domäner du själv flyttat till en mapp. Bara domän, mapp
    och antal sparas – aldrig ämne, namn eller mejltext. */
 learned:{off:false,entries:[],snooze:{}}};
/* Allt SortBro skapar hamnar i undermappar till appmappen i Hämtade filer.
   En enda källa för sökvägarna, så att inget kan hamna utanför av misstag.
   Sökvägarna skrivs med / och fungerar på Windows, macOS och Linux –
   nedladdningsmappen ligger i användarens hemkatalog på alla tre. */
App.paths={
 root:'Lasfilter/',
 logs:'Lasfilter/logs/',
 archive:'Lasfilter/logs/arkiv/',
 backups:'Lasfilter/Regelbackuper/',
 rules:'Lasfilter/Regler/',
 filters:'Lasfilter/Filterfiler/'
};
const SEASONS=['spring','summer','autumn','winter'];
App.season=()=>{
 const pref=App.prefs.season;
 return SEASONS.includes(pref)?pref:C.seasonOf(new Date());
};
App.seasonIconPath=season=>{const s=SEASONS.includes(season)?season:C.seasonOf(new Date());return {'16':'season-'+s+'-16.png','32':'season-'+s+'-32.png','48':'season-'+s+'-48.png','64':'season-'+s+'-64.png'};};
App.applySeasonIcon=()=>{
 try{const season=App.season();if(App.seasonIcon===season)return;App.seasonIcon=season;B.browserAction.setIcon({path:App.seasonIconPath(season)}).catch(()=>{});}catch{}
};
App.write=fn=>{const p=App.writeChain.then(fn);App.writeChain=p.catch(()=>{});return p;};
App.persistHealth=state=>App.write(()=>B.storage.local.set({health:state}));
App.persistPending=null;
App.persistWork=()=>{
 if(!App.persistPending){
  App.persistPending=App.write(async()=>{
   App.persistPending=null;
   await B.storage.local.set({work:App.engine.recordList()});
  });
 }
 return App.persistPending;
};
/* Thunderbirds version sparas vid start. Den behövs i loggen: om tillägget en dag
   är borta vill man kunna se vilken version det senast kördes i – och om en
   uppdatering av Thunderbird kom strax innan. */
App.tbVersion='';
App.readTbVersion=async()=>{
 try{
  const info=await B.runtime.getBrowserInfo();
  App.tbVersion=String(info?.version||'').slice(0,32);
 }catch{App.tbVersion='';}
 return App.tbVersion;
};
/* Hur tillägget är installerat. management.getSelf() kräver ingen ny behörighet
   (Thunderbird: "can be used without requesting the 'management' permission") och är
   det enda sättet inifrån att veta om installationen är tillfällig. SortBro avinstallerar
   aldrig sig självt – men ett tillfälligt eller sidoladdat tillägg kan Thunderbird stänga
   av, och då ser det ut som om det försvann av sig själv. Vi kan inte hindra det, men vi
   kan säga exakt vad som gäller i stället för att lämna användaren i sticket. */
App.selfInfo={installType:'',version:'',mayDisable:null};
App.readSelfInfo=async()=>{
 try{
  const info=await B.management.getSelf();
  App.selfInfo={installType:typeof info?.installType==='string'?info.installType.slice(0,24):'',
   version:String(info?.version||'').slice(0,32),mayDisable:info?.mayDisable===true};
 }catch{App.selfInfo={installType:'',version:'',mayDisable:null};}
 return App.selfInfo;
};
/* 'temporary' = inläst tillfälligt (försvinner vid omstart), 'sideload' = ligger i
   profilmappens extensions-katalog (kan stängas av), '' = permanent och ofarligt. */
App.installWarnType=()=>App.selfInfo.installType==='development'?'temporary':App.selfInfo.installType==='sideload'?'sideload':'';
App.installLogNote=()=>{
 const type=App.installWarnType();
 if(type==='temporary')return 'installationen ar tillfallig (utvecklarlage) och forsvinner nar Thunderbird stangs';
 if(type==='sideload')return 'installationen ar sidoladdad och kan stangas av av Thunderbird';
 return '';
};
App.startDetail=()=>'thunderbird '+(App.tbVersion||'okand')+' sortbro '+String(B.runtime.getManifest()?.version||'okand')+
 ' installation '+(App.selfInfo.installType||'okand');
App.errorLogText=rows=>C.errorLogText(rows??App.errorLogs,{version:B.runtime.getManifest().version,tbVersion:App.tbVersion,installType:App.selfInfo.installType});
App.logDayOf=(ts=Date.now())=>{const d=new Date(Number.isFinite(ts)?ts:Date.now());return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
App.logRowsForDay=(rows,day)=>C.cleanLogs(rows).filter(x=>App.logDayOf(Date.parse(x.time))===day);
/* 1.0.81: likadana detaljrader slås ihop i rapporterna: "×225 (sista …)".
   Bara debug-rader; flyttar och fel står alltid kvar en och en. En rad räknas
   som likadan om samma text förekommit bland de senaste 30 utskrivna raderna. */
App.compactLines=rows=>{
 const out=[],last=new Map();
 for(const x of rows){
  const key=x.event==='debug'?x.level+'|'+(x.data?.detail||''):'';
  const at=key?last.get(key):undefined;
  if(at!==undefined&&at>=out.length-30){out[at].n++;out[at].lastTime=x.time;continue;}
  if(key)last.set(key,out.length);
  out.push({x,n:1,lastTime:''});
 }
 return out.map(({x,n,lastTime})=>[x.time,x.level,x.event,'count='+x.data.count,(x.data.detail||'')+(n>1?' ×'+n+' (sista '+lastTime+')':'')].join('\t'));
};
App.logText=(rows,title,onlyVisible=false,compact=false)=>{
 const lines=[title,'Skapad: '+new Date().toISOString(),'Version: '+B.runtime.getManifest().version,'Thunderbird: '+(App.tbVersion||'okand'),'Installation: '+(App.selfInfo.installType||'okand'),'Sekretess: ingen mejltext sparas. Detaljrader kan innehålla regelnamn och domäner.',''];
 const visible=new Set(['start','settings_saved','rules_saved','restored','queued','simulated','moved','skipped','backup_restored','catchup','brake']);
 const list=C.cleanLogs(rows).filter(x=>!onlyVisible||visible.has(x.event));
 if(compact){if(list.length)lines.push('(likadana detaljrader ar ihopslagna: ×antal och tid for sista)');lines.push(...App.compactLines(list));}
 else for(const x of list)lines.push([x.time,x.level,x.event,'count='+x.data.count,x.data.detail||''].join('\t'));
 return lines.join('\r\n')+'\r\n';
};
App.technicalLogText=(rows=App.logs)=>App.logText(rows,'SORTBRO – TEKNISK APPLOGG');
/* Felrapport med ett klick (1.0.60): läget just nu, väntande regler, flikar som
   inte svarar, ej åtgärdade fel och de senaste två timmarnas tekniska logg.
   Ingen mejltext – bara det som redan finns i loggen och inställningarna. */
App.reportText=async(now=Date.now())=>{
 try{App.archiveOldErrors(now);}catch{}
 const e=App.engine,hm=t=>t?new Date(t).toISOString():'-';
 let platform='okand';
 try{const p=await B.runtime.getPlatformInfo();platform=[p?.os,p?.arch].filter(Boolean).join(' ')||'okand';}catch{}
 const name=id=>{const r=(e.config.rules||[]).find(x=>x.id===id);return r?r.name+' ('+id+')':id;};
 const display=e.displayState?.()||{},runs=e.ruleState?.()||{parked:[]},pause=App.readerPauseState();
 const status=e.fault?'stoppad: '+e.fault+(e.failure?' (fas '+(e.failure.phase||'-')+', orsak '+(e.failure.reason||'-')+')':''):e.config.paused?'pausad':e.config.dryRun?'testlage':'aktiv';
 const lines=['SORTBRO – FELRAPPORT','Skapad: '+new Date(now).toISOString(),'Version: '+B.runtime.getManifest().version,'Thunderbird: '+(App.tbVersion||'okand'),
  'Installation: '+(App.selfInfo.installType||'okand'),'Plattform: '+platform,'Sekretess: ingen mejltext. Regelnamn och mappnamn kan finnas med.','',
  '== Lage ==','Bevakning: '+status,'Kö: '+e.pending.size+' vantar, '+e.inflight.size+' pagar, '+e.blocked()+' sparrade',
  'Flyttlage: '+e.config.moveMode+', vantetid fore nasta regel: '+(e.config.ruleWaitMinutes||1)+' min, svep var '+e.config.sweepMinutes+' min',
  'Viloperiod: '+(e.config.restOn===false?'av':(e.config.restFrom||'20:00')+'-'+(e.config.restTo||'08:30')+(e.config.restWeekend===false?'':' + helg')+(e.config.restHolidays===false?'':' + roda dagar'))+(e.config.vacationFrom?' + semester '+e.config.vacationFrom+'-'+e.config.vacationTo:'')+(e.restState?.().resting?' - vilar till '+hm(e.restState().until)+(e.restState().reason?' ('+e.restState().reason+')':''):''),
  'Senaste svep: '+hm(e.lastSweep),'Regler: '+(e.config.rules||[]).length+' ('+(e.config.rules||[]).filter(r=>r.enabled).length+' aktiva)',
  'Regel med turen: '+(runs.active?name(runs.active):'ingen'),
  'Senaste halsorapport: '+(App.lastHealthReport||'ingen an')];
 /* 1.0.73: spärrar (mapp eller konto) stoppar flyttar tyst – visa dem alltid. */
 const holds=[...(e.faultHolds?.values?.()||[])];
 lines.push('Sparrar: '+(holds.length?holds.length+' (las upp under Aktivitet - Las upp)':'inga'));
 for(const h of holds.slice(0,20))lines.push('Sparr: '+h.scope+' '+(h.scope==='account'?h.accountId:h.folderId)+' - kod '+h.code+', fas '+h.phase+', orsak '+h.reason+', sedan '+hm(h.at)+(h.ruleId?', regel '+name(h.ruleId):''));
 for(const p of runs.parked||[])lines.push('Vantande regel: '+name(p.id)+' - orsak '+p.reason+' - sedan '+hm(p.since));
 lines.push('Visningskontroll: '+(display.waiting?'vantar, forsok '+display.attempts+', nasta '+hm(display.retryAt):'svarar'));
 for(const t of display.tabs||[])lines.push('Flik som inte svarar: '+t.id+' ('+e.tabLabel(t)+') sedan '+hm(t.since)+', '+t.count+' forsok'+(t.skipped?' - hoppas over':''));
 lines.push('Lasfonster: '+App.readers.size+' oppna'+(pause.paused?', nya lasfonster pausade':''));
 lines.push('','== Ej atgardade fel ==');
 const errs=C.cleanErrorLogs?C.cleanErrorLogs(App.errorLogs):App.errorLogs;
 if(!errs?.length)lines.push('inga');
 else for(const x of errs.slice(-50))lines.push([x.time,x.event,x.data?.detail||''].join('\t'));
 /* 1.0.81: fel som inte kommit tillbaka på 48 timmar ligger i historiken. */
 const old=App.oldErrors||[];
 if(old.length){lines.push('','== Aldre fel (har inte kommit tillbaka pa 48 h) ==',old.length+' st, senaste:');for(const x of old.slice(-10))lines.push([x.time,x.event,x.data?.detail||''].join('\t'));}
 lines.push('','== Teknisk logg, senaste 2 timmarna ==');
 const since=now-2*3600000,recent=C.cleanLogs(App.logs).filter(x=>Date.parse(x.time)>=since);
 if(recent.length)lines.push('(likadana detaljrader ar ihopslagna: ×antal och tid for sista)');
 lines.push(...App.compactLines(recent));
 return lines.join('\r\n')+'\r\n';
};
/* 1.0.70: allt i ett – felrapport, samlad fellogg och hela tekniska loggen –
   för en knapp "Kopiera dagens loggar". Samma innehåll som de enskilda loggarna,
   ingen mejltext. */
/* 1.0.72: dagens tekniska logg – alla dagens rader. Läget just nu tas med
   först (utan rapportens egna loggutdrag, som annars hade blivit dubbletter).
   1.0.73: felen är alla kvarvarande ej åtgärdade fel, oavsett dag. */
App.allLogsText=async(now=Date.now())=>{
 const bar='='.repeat(60),today=App.logDayOf(now);
 const report=await App.reportText(now),cut=report.indexOf('== Ej atgardade fel ==');
 const state=(cut>0?report.slice(0,cut):report).trimEnd()+'\r\n';
 const errors=C.cleanErrorLogs(App.errorLogs,now),rows=App.logRowsForDay(App.logs,today);
 /* 1.0.75: en aktiv spärr är ett ej åtgärdat fel även om felraden redan rensats. */
 const holds=App.engine?.faultHolds?.size||0,holdNote=holds?'\r\nAktiva sparrar: '+holds+' - ej atgardade, se Sparr-raderna i del 1. SortBro provar dem igen automatiskt.':'';
 return ['SORTBRO – DAGENS LOGGAR '+today,'Skapad: '+new Date(now).toISOString(),'Urval: teknisk logg med alla rader fran i dag ('+today+') och alla kvarvarande ej atgardade fel, oavsett dag.',
  'Delar: 1 laget just nu, 2 kvarvarande fel ('+errors.length+' rader), 3 dagens tekniska logg ('+rows.length+' rader)','',
  bar,'1/3 LAGET JUST NU',bar,state,bar,'2/3 KVARVARANDE EJ ATGARDADE FEL (alla dagar)',bar,App.errorLogText(errors)+holdNote,bar,'3/3 DAGENS TEKNISKA LOGG',bar,App.logText(rows,'SORTBRO – TEKNISK APPLOGG, '+today,false,true)].join('\r\n');
};
App.activityLogText=(rows=App.logs)=>App.logText(rows,'SORTBRO – AKTIVITETSLOGG',true);
/* Feloggens innehåll är de fel som fortfarande inte är åtgärdade. När en
   åtgärd lyckas tar resolveErrorKind bort just den sortens post automatiskt. */
App.resolveErrorKind=kind=>{
 const key=String(kind||'');if(!key)return false;
 const re=new RegExp(key);
 const before=App.errorLogs.length;
 App.errorLogs=C.cleanErrorLogs(App.errorLogs.filter(x=>!re.test(x.data?.detail||'')));
 if(App.errorLogs.length===before)return false;
 App.lastErrorFile='';
 App.write(()=>B.storage.local.set({errorLogs:App.errorLogs})).catch(()=>{});
 App.changed();
 return true;
};
/* 1.0.81: ett fel som inte har kommit tillbaka på 48 timmar flyttas från
   "Ej åtgärdade fel" till historiken (App.oldErrors, högst 200 rader i 7 dagar).
   Samma sorts fel = samma text när siffror och incident-id tas bort. Fel som
   hör till ett pågående stopp eller en spärr flyttas aldrig. */
App.oldErrors=[];App.errorArchiveMs=48*3600000;
App.errorKind=x=>String(x?.event||'')+'|'+String(x?.data?.detail||'').replace(/incident-\d+-\d+/g,'').replace(/\d+/g,'#');
App.archiveOldErrors=(now=Date.now())=>{
 const e=App.engine;if(!App.errorLogs.length)return 0;
 if(e?.fault||e?.faultHolds?.size||e?.inflight?.size)return 0;
 const cut=now-App.errorArchiveMs,recent=new Set();
 for(const x of App.errorLogs)if(Date.parse(x.time)>=cut)recent.add(App.errorKind(x));
 const keep=[],moved=[];
 for(const x of App.errorLogs)(Date.parse(x.time)<cut&&!recent.has(App.errorKind(x))?moved:keep).push(x);
 if(!moved.length)return 0;
 App.errorLogs=C.cleanErrorLogs(keep,now);
 App.oldErrors=C.cleanLogs([...App.oldErrors,...moved],now).slice(-200);
 App.lastErrorFile='';
 App.write(()=>B.storage.local.set({errorLogs:App.errorLogs,oldErrors:App.oldErrors})).catch(()=>{});
 App.log('debug',0,'fellogg: '+moved.length+' fel har inte kommit tillbaka pa 48 h - flyttade till historiken');
 App.changed();return moved.length;
};
App.clearLegacyDisplayFault=()=>{
 /* Fram till 1.0.40 stoppade en utebliven visningsfråga hela motorn. Från
    1.0.41 väntar den i stället. En gammal spärr som ligger kvar i hälsoläget
    ska därför inte återuppstå som "STOPPAD" efter en uppdatering. */
 const e=App.engine;
 if(!e||e.fault!=='display_error')return false;
 e.fault='';e.failure=null;e.displayFailures=0;e.displayRetryAt=0;e.displayWarned=false;
 try{e.saveHealth?.().catch(()=>{});}catch{}
 App.log('debug',0,'äldre visningsstopp rensat vid start - visningsfrågan väntar i stället');
 App.changed();
 return true;
};
App.clearResolvedOnStart=()=>{
 /* Historiska fel som hör till den gamla visnings- eller oläståterställningen
    är inte aktiva om motorn startar utan spärr. Nya fel av samma slag skapas
    bara om problemet faktiskt återkommer. */
 const e=App.engine;
 if(!e||e.fault||(typeof e.blocked==='function'&&e.blocked()))return false;
 const before=App.errorLogs.length;
 App.errorLogs=C.cleanErrorLogs(App.errorLogs.filter(x=>!/display_error|aterstall_olast_misslyckades/.test(x.data?.detail||'')));
 if(App.errorLogs.length===before)return false;
 App.lastErrorFile='';
 App.write(()=>B.storage.local.set({errorLogs:App.errorLogs})).catch(()=>{});
 return true;
};
App.fileWriteChain=Promise.resolve();
App.writeTextLog=()=>{
 const task=App.fileWriteChain.then(()=>App.writeLogFiles());
 App.fileWriteChain=task.catch(()=>{});return task;
};
App.writeOneLogFile=async(filename,text)=>{
 const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
 try{await B.downloads.download({url,filename,saveAs:false,conflictAction:'overwrite'});}
 finally{setTimeout(()=>URL.revokeObjectURL(url),60000);}
};
App.writeLogFiles=async()=>{
 if(!App.engine?.config.fileLog)return;
 if(Date.now()<App.fileLogFailAt)return;
 /* Dagens tre filer: teknisk applogg, läsbar aktivitetslogg och en samlad
    fellogg. Felloggen innehåller bara fel som inte är automatiskt åtgärdade. */
 const jobs=[
  [App.paths.logs+'lasfilter-logg.txt',App.technicalLogText()],
  [App.paths.logs+'sortbro-aktivitet.txt',App.activityLogText()],
 ];
 let failed=false;
 for(const [filename,text] of jobs){
  try{await App.writeOneLogFile(filename,text);}
  catch{failed=true;break;}
 }
 if(failed){
  /* Ett misslyckat filanrop får inte skapa en oändlig logg-/skrivloop. Vi
     försöker igen om en minut, eller vid nästa lyckade skrivning. */
  App.fileLogFailAt=Date.now()+60000;
  App.log('error',0,'teknisk_logg_skrivfel',false);
 } else App.fileLogFailAt=0;
 /* Felloggen skrivs även efter ett delvis misslyckat varv: den är den enda
    filen som kan berätta varför de andra inte kom fram. */
 App.errorLogs=C.cleanErrorLogs(App.errorLogs);
 const signature=JSON.stringify([App.errorLogs,B.runtime.getManifest().version,App.tbVersion]);
 if(signature===App.lastErrorFile)return;
 try{
  await App.writeOneLogFile(App.paths.logs+'sortbro-fellogg.txt',App.errorLogText());
  App.lastErrorFile=signature;
 }catch{App.log('error',0,'samlad_fellogg_skrivfel',false);}
};
App.scheduleTextLog=()=>{if(App.fileLogTimer)return;App.fileLogTimer=setTimeout(()=>{App.fileLogTimer=null;App.writeTextLog().catch(()=>{});},1200);};
/* Dagligt arkiv: i stället för att en enda fil växer i det oändliga flyttas
   gårdagens tre filer till Lasfilter/logs/arkiv/ÅÅÅÅ-MM-DD/ och raderas efter
   sju dagar. Dagens tre filer ligger kvar direkt i Lasfilter/logs/. */
App.lastArchivedDay='';
App.archiveWritesFor=(day)=>{
 const rows=App.logRowsForDay(App.logs,day);
 const errorRows=App.logRowsForDay(App.errorLogs,day);
 return [
  [App.paths.archive+day+'/lasfilter-logg.txt',App.technicalLogText(rows)],
  [App.paths.archive+day+'/sortbro-aktivitet.txt',App.activityLogText(rows)],
  [App.paths.archive+day+'/sortbro-fellogg.txt',App.errorLogText(errorRows)],
 ];
};
App.writeArchive=async(day)=>{
 for(const [filename,text] of App.archiveWritesFor(day))await App.writeOneLogFile(filename,text);
};
App.archiveFilePattern=/Lasfilter\/logs\/arkiv\/\d{4}-\d{2}-\d{2}\//;
App.pruneLogArchives=async(today=App.logDayOf())=>{
 if(typeof B.downloads.search!=='function')return;
 const cutoff=App.logDayOf(Date.parse(today+'T12:00:00')-7*86400000);
 let entries=[];
 try{entries=await B.downloads.search({filenameRegex:'arkiv'});}
 catch{return;}
 for(const entry of Array.isArray(entries)?entries:[]){
  const name=String(entry?.filename||'').replace(/\\/g,'/');
  if(!App.archiveFilePattern.test(name))continue;
  const m=name.match(/arkiv\/(\d{4}-\d{2}-\d{2})\//);
  if(!m||m[1]>=cutoff)continue;
  try{await B.downloads.removeFile(entry.id);}catch{}
  try{await B.downloads.erase({id:entry.id});}catch{}
 }
};
/* 1.0.71: daglig hälsorapport. Första pulsen varje ny dag skriver en rad om
   gårdagen: flyttade, överhoppade, testflyttar, fel, svep och om kontrollsvepet
   kördes. Raden bygger bara på loggen – ingen mejltext. */
App.healthReportDay='';App.lastHealthReport='';
App.healthSummary=(day,rows=App.logs)=>{
 const list=App.logRowsForDay(rows,day),sum=name=>list.filter(x=>x.event===name).reduce((n,x)=>n+(x.data.count||0),0);
 const detail=re=>list.filter(x=>x.event==='debug'&&re.test(x.data.detail||'')).length;
 const errors=list.filter(x=>x.event==='error'||x.event==='queue_full').length;
 /* Före 1.0.71 fanns ingen "svep klart"-rad: räkna då svepraderna för den regel som svepts oftast. */
 let sweeps=detail(/^svep klart/);
 if(!sweeps){const per=new Map();for(const x of list){const m=x.event==='debug'&&/^svep regel (\S+)/.exec(x.data.detail||'');if(m)per.set(m[1],(per.get(m[1])||0)+1);}sweeps=Math.max(0,...per.values());}
 const control=detail(/^kontrollsvep/)>0;
 const c=App.engine?.config||{},[y,m,d]=day.split('-').map(Number),wd=new Date(y,m-1,d).getDay();
 /* 1.0.81: röda dagar och semester räknas också som vilodagar. */
 const restDay=!!C.restState(c,new Date(y,m-1,d,12).getTime()).resting||(c.restOn!==false&&c.restWeekend!==false&&(wd===0||wd===6));
 if(!list.length)return 'halsorapport '+day+': ingen aktivitet loggad'+(restDay?' (vilodag)':' - var Thunderbird stangt?');
 const notes=[];
 if(errors)notes.push(errors+' fel - se felloggen');
 if(!restDay&&c.hourly!==false&&!sweeps)notes.push('inget svep kordes');
 if(!restDay&&!control&&sweeps)notes.push('kontrollsvep saknas');
 const holds=App.engine?.faultHolds?.size||0;if(holds)notes.push(holds+' sparr(ar) kvar - se Aktivitet');
 return 'halsorapport '+day+': flyttade='+sum('moved')+' hoppade='+sum('skipped')+' test='+sum('simulated')+' fel='+errors+' svep='+sweeps+' kontrollsvep='+(control?'ja':'nej')+(restDay?' (vilodag)':'')+
  ' - '+(notes.length?'OBS: '+notes.join(', '):'allt ok');
};
App.maybeHealthReport=(now=Date.now())=>{
 const today=App.logDayOf(now);if(App.healthReportDay===today||!App.engine)return false;
 const d=new Date(now);d.setDate(d.getDate()-1);
 const line=App.healthSummary(App.logDayOf(+d));
 App.healthReportDay=today;App.lastHealthReport=line;App.log('debug',0,line);
 App.write(()=>B.storage.local.set({healthReportDay:today,lastHealthReport:line})).catch(()=>{});
 return true;
};
App.maybeArchiveLogs=async(now=Date.now())=>{
 if(!App.engine?.config.fileLog)return false;
 const today=App.logDayOf(now),yesterday=App.logDayOf(now-86400000);
 if(App.lastArchivedDay===yesterday)return false;
 const hasRows=App.logRowsForDay(App.logs,yesterday).length||App.logRowsForDay(App.errorLogs,yesterday).length;
 if(!hasRows){App.lastArchivedDay=yesterday;await App.pruneLogArchives(today);return false;}
 try{
  await App.writeArchive(yesterday);
  App.lastArchivedDay=yesterday;
  await App.write(()=>B.storage.local.set({lastArchivedDay:yesterday})).catch(()=>{});
  await App.pruneLogArchives(today);
  return true;
 }catch{App.log('error',0,'loggarkiv_skrivfel',false);return false;}
};
/* Automatisk säkerhetskopia av reglerna. Den skrivs till Hämtade filer, alltså
   utanför profilen: försvinner tillägget en dag ligger reglerna kvar och kan
   importeras tillbaka. Två filer:
     – sortbro-regler-backup.json, som alltid är den senaste (skrivs om när
       reglerna ändrats, så den du importerar tillbaka är aktuell),
     – en daterad veckokopia, en per vecka, så att en felaktig ändring går att
       backa till. Tolv veckor behålls.
   Knappen "Backa upp reglerna nu" skriver båda direkt, oavsett veckodag. */
/* Backuperna har sin egen undermapp, så de aldrig ligger bland loggfilen eller
   annat i appmappen. Loggfilen ligger kvar direkt i Lasfilter/. */
App.backupFolder=App.paths.backups;
App.autoBackupNames={latest:'sortbro-regler-backup.json',dated:day=>'sortbro-regler-'+day+'.json'};
/* Hur många veckokopior som behålls. Tolv veckor = ett kvartal. */
App.backupKeepWeeks=12;
/* Veckonummer enligt ISO 8601 (måndag som första dag), t.ex. 2026-W42.
   Används som spärr: en ny daterad kopia skrivs bara när veckan byts. */
App.weekKey=date=>{
 const d=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));
 const dayNum=d.getUTCDay()||7;            /* söndag = 7, måndag = 1 */
 d.setUTCDate(d.getUTCDate()+4-dayNum);    /* flytta till veckans torsdag */
 const yearStart=new Date(Date.UTC(d.getUTCFullYear(),0,1));
 const week=Math.ceil(((d-yearStart)/86400000+1)/7);
 return d.getUTCFullYear()+'-W'+String(week).padStart(2,'0');
};
/* Känns igen på hela sökvägen: bara våra egna dagsfiler i vår egen undermapp. */
App.backupFilePattern=/[\\/]Lasfilter[\\/]Regelbackuper[\\/]sortbro-regler-\d{4}-\d{2}-\d{2}\.json$/;
App.autoBackup=async({force=false}={})=>{
 const e=App.engine;if(!e)return {written:false,reason:'no_engine'};
 /* En kopia av olästa eller tomma regler får aldrig ersätta en bra kopia på disken. */
 if(App.storageProtected)return {written:false,reason:'protected'};
 if(!force&&e.config.autoBackup===false)return {written:false,reason:'off'};
 const rules=e.config.rules;
 const payload={format:'lasfilter-rules',app:'SortBro',version:1,exported:new Date().toISOString(),rules,folders:[]};
 try{payload.folders=(await App.folderList().catch(()=>[])).map(f=>({id:f.id,accountId:f.accountId,accountName:f.accountName,name:f.name,label:f.label}));}catch{}
 const day=new Date().toISOString().slice(0,10);
 const week=App.weekKey(new Date());
 /* Kopian skrivs en gång per vecka – eller direkt när du trycker på knappen.
    Tidigare skrevs den senaste filen om vid varje regeländring, men en
    säkerhetskopia som skrivs tjugo gånger i timmen är ingen säkerhetskopia:
    den blir ett extra skrivsteg i varje regelsparning utan att skydda mer.
    En gång i veckan är takten, och knappen finns för den som inte vill vänta. */
 const weekly=force||App.lastBackupWeek!==week;
 if(!weekly)return {written:false,reason:'not_due',count:rules.length,week};
 if(!force&&!e.config.rules.length)return {written:false,reason:'empty'};
 const name=App.autoBackupNames.latest;
 const write=async filename=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  try{await B.downloads.download({url,filename:App.backupFolder+filename,saveAs:false,conflictAction:'overwrite'});}
  finally{setTimeout(()=>URL.revokeObjectURL(url),60000);}
 };
 try{
  await write(name);
  await write(App.autoBackupNames.dated(day));
 }catch{
  /* Misslyckas filen är det ingen katastrof – men det ska synas i loggen. */
  App.log('error',0,'reglerna kunde inte backas upp till Hamtade filer');
  return {written:false,reason:'failed',count:rules.length};
 }
 App.lastBackupWeek=week;
 /* Veckan sparas i lagringen, inte bara i minnet: annars skulle en omstart mitt i
    veckan skriva ännu en "veckokopia" och det skulle bli fler än en per vecka. */
 App.write(()=>B.storage.local.set({backupWeek:week})).catch(()=>{});
 App.log('debug',0,'reglerna backade upp: '+rules.length+' st till Hamtade filer/'+App.backupFolder);
 /* Städa gamla dagsfiler – bara våra egna, bara i vår egen mapp, och tyst om det inte går. */
 try{
  const found=await B.downloads.search({filenameRegex:App.backupFilePattern.source});
  const limit=Date.now()-App.backupKeepWeeks*7*86400000;
  for(const item of Array.isArray(found)?found:[]){
   const when=Date.parse(item?.startTime||'');
   if(Number.isFinite(when)&&when<limit&&Number.isSafeInteger(item?.id))await B.downloads.removeFile(item.id);
  }
 }catch{}
 return {written:true,filename:App.backupFolder+name,dated:weekly?App.backupFolder+App.autoBackupNames.dated(day):'',week,count:rules.length};
};
App.scheduleAutoBackup=()=>{clearTimeout(App.backupTimer);App.backupTimer=setTimeout(()=>App.autoBackup().catch(()=>{}),3000);};
/* Veckokopian får inte hänga på att Thunderbird startas om. Körs programmet i
   veckor utan omstart måste den ändå skrivas när veckan byts, så pulsen frågar
   här. Ett misslyckat försök görs om, men högst en gång i timmen – annars skulle
   en full skiva ge sextio försök i timmen. */
App.lastBackupTry=0;
App.maybeWeeklyBackup=()=>{
 const e=App.engine;
 if(!e||e.config.autoBackup===false)return null;
 if(App.lastBackupWeek===App.weekKey(new Date()))return null;
 const now=Date.now();
 if(App.lastBackupTry&&now-App.lastBackupTry<3600000)return null;
 App.lastBackupTry=now;
 App.scheduleAutoBackup();
 return true;
};
/* ── Cache ───────────────────────────────────────────────────────────────
   Den "smarta mappcachen" i motorn sparar varje mapps meddelandetal, så att ett
   svep kan hoppa över mappar som inte ändrats (under 1 ms i stället för att
   skanna om dem). Den gör svepen snabba, men den kan bli gammal om Thunderbird
   ändrar något vi inte får en händelse om. Därför töms den en gång i dygnet –
   och när du vill, med knappen i Inställningar.

   Det som INTE rensas är medvetet: kön (pending), journalen (records), minnet av
   redan hanterade mejl (done) och provkörningens räknare (trialKeys).
   De är inte cache – de är minne som
   skyddar mot att samma mejl hanteras två gånger. */
App.lastCacheDay='';
App.lastCacheClear=0;
App.cacheDayOf=now=>{const d=new Date(Number.isFinite(now)?now:Date.now());return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
App.cacheBusy=()=>{const e=App.engine;return !e||(e.pending?.size||0)>0||(e.inflight?.size||0)>0||(e.sweeping||0)>0;};
App.clearCaches=({manual=false}={})=>{
 const e=App.engine;
 if(!e)return {ok:false,reason:'starting'};
 /* Rensas mappbilden mitt i en flytt kan nästa svep hoppa över en mapp som
    faktiskt ändrats. Vänta tills kön är tom i stället – det tar några sekunder. */
 if(App.cacheBusy())return {ok:false,reason:'busy'};
 const folders=e.folderCache?.size||0;
 e.invalidateFolders?.();
 e.yearFolderIds?.clear();
 App.invalidateScan();
 const day=App.cacheDayOf();
 App.lastCacheClear=Date.now();App.lastCacheDay=day;
 /* Dagen sparas i lagringen, inte bara i minnet: annars skulle en omstart samma
    dygn rensa igen, och en lång session utan omstart aldrig komma ikapp. */
 App.write(()=>B.storage.local.set({cacheDay:day})).catch(()=>{});
 App.log('debug',0,(manual?'cachen rensades for hand':'cachen rensades automatiskt')+': '+folders+' mappar, mapplistan och sokningen');
 App.changed();
 return {ok:true,folders,day,at:App.lastCacheClear};
};
/* En gång per dygn, om användaren inte stängt av det. Anropas från pulsen. */
App.maybeClearCache=()=>{
 if(App.engine?.config?.autoClear===false)return null;
 if(App.lastCacheDay===App.cacheDayOf())return null;
 return App.clearCaches();
};

/* 1.0.81: årsräknare. {year, count, since}: since=0 betyder hela året. */
App.cleanYearMoved=(raw,now=Date.now())=>{
 const year=new Date(now).getFullYear();
 if(raw&&raw.year===year&&Number.isSafeInteger(raw.count)&&raw.count>=0&&Number.isFinite(raw.since)&&raw.since>=0)return {year,count:raw.count,since:raw.since};
 /* Nytt år, eller första gången: ett nytt år räknas från 1 januari. */
 return {year,count:0,since:raw&&Number.isSafeInteger(raw.year)&&raw.year<year?0:now};
};
App.yearMoved=null;
App.countMoved=(n,now=Date.now())=>{
 if(!App.yearMoved)return;
 App.yearMoved=App.cleanYearMoved(App.yearMoved,now);App.yearMoved.count+=Math.max(0,Number(n)||0);
};
App.log=(name,count=0,detail='',scheduleFile=true)=>{
 const entry=C.event(name,count,Date.now(),detail);if(!entry)return;
 if(name==='moved')App.countMoved(count);
 /* Samma klocka som stämplade raden avgör om den får ligga kvar – annars kan en
    rad som just skrivits gallras bort av en klocka som gått olika. */
 App.logs=C.cleanLogs([...App.logs,entry],Date.now());
 if(C.cleanErrorLogs([entry]).length)App.errorLogs=C.cleanErrorLogs([...App.errorLogs,entry]);
 /* Loggen skrivs samlat: en stor svepning kan skapa hundratals rader, och att
    skriva hela historiken var 500:e ms kostade mer än den gav. 1,2 s ger samma
    skydd vid omstart utan att göra lagringen till en extra arbetsbörda. */
 clearTimeout(App.logTimer);App.logTimer=setTimeout(()=>App.write(()=>B.storage.local.set({logs:App.logs,errorLogs:App.errorLogs,...(App.yearMoved?{yearMoved:App.yearMoved}:{})})).catch(()=>{}),1200);
 if(scheduleFile)App.scheduleTextLog();
};
/* Fånga oväntade skriptfel utan exception-text, sökvägar eller mejldata. */
globalThis.addEventListener?.('error',()=>App.log('error',0,'bakgrund: javascript_error'));
globalThis.addEventListener?.('unhandledrejection',()=>App.log('error',0,'bakgrund: unhandled_rejection'));
// Behåll alltid det första, mest specifika felet. Händelselyssnare ska inte
// skriva över exempelvis storage_error med det mindre hjälpsamma internal_error.
App.fail=code=>{if(App.engine&&!App.engine.fault)App.engine.stop(code);};
/* Loopspärr: en kontroll som direkt begär nästa, om och om igen, får aldrig
   låsa Thunderbird. Kommer fler än 20 kontroller inom 2 sekunder väntar nästa
   2 sekunder, och det loggas en gång. Vanlig användning ligger långt under. */
App.kickTimes=[];App.kickThrottleWarned=false;
App.kickDelay=()=>{
 const now=Date.now();App.kickTimes=App.kickTimes.filter(t=>now-t<2000);App.kickTimes.push(now);
 if(App.kickTimes.length<=20)return 0;
 if(!App.kickThrottleWarned){App.kickThrottleWarned=true;try{App.log('debug',0,'loopsparr: kontrollerna kom for tatt - nasta kontroll vantar 2 s');}catch{}}
 return 2000;
};
App.kick=(delay=0)=>{if(App.kickTimer)return;App.kickTimer=setTimeout(()=>{App.kickTimer=null;App.engine?.tick().catch(()=>App.fail('internal_error')).finally(()=>App.schedulePulse());},Math.max(Math.min(Number(delay)||0,60000),App.kickDelay()));};
App.emptySweep={scanned:0,queued:0,deferred:0,searchedFolders:0,skippedFolders:0,emptyFolders:0,cachedFolders:0};
/* Senaste svepet sparas i lagringen, inte bara i minnet: efter en omstart ska SortBro veta
   om datorn varit avstängd länge och i så fall ta igen det direkt i stället för att vänta
   en hel timme. Tiden skrivs som ett litet tal, inget annat följer med. */
/* Trial counters remain persistent; there is no count-based move brake. */
App.recordSweep=(rule,result)=>{
 if(result?.trial)App.write(()=>B.storage.local.set({trial:App.engine.trialList()})).catch(()=>{});
};
/* ── "Lär av din flytt" ────────────────────────────────────────────────────
   När du själv drar mejl till en mapp sparas bara domän, källmapp, målmapp och
   antal. Efter tre likadana flyttar inom en vecka föreslår SortBro en regel.
   Ingenting skapas utan att du trycker, och inget sparas om en enskild mejl. */
App.learnKey=e=>e.domain+'|'+e.target;
App.cleanLearned=raw=>{
 const out={off:false,entries:[],snooze:{}};
 if(!raw||typeof raw!=='object')return out;
 out.off=raw.off===true;
 const now=Date.now(),maxAge=C.LIMITS.learnDays*86400000;
 for(const e of Array.isArray(raw.entries)?raw.entries:[]){
  if(!e||typeof e!=='object')continue;
  const domain=typeof e.domain==='string'?e.domain.trim().toLowerCase():'';
  if(!domain||domain.length>253||!/^[a-z0-9.-]+$/.test(domain))continue;
  if(typeof e.source!=='string'||typeof e.target!=='string'||!e.source||!e.target)continue;
  const count=Number.isInteger(e.count)&&e.count>0?e.count:0;
  const last=Number.isFinite(e.last)?e.last:0;
  if(!count||!last||now-last>maxAge)continue;
  out.entries.push({domain,source:e.source,target:e.target,count,first:Number.isFinite(e.first)?e.first:last,last});
 }
 out.entries.sort((a,b)=>b.last-a.last).splice(C.LIMITS.learnEntries);
 if(raw.snooze&&typeof raw.snooze==='object'){
  for(const [key,v] of Object.entries(raw.snooze)){
   if(typeof key!=='string'||key.length>600)continue;
   const at=Number(v?.at),count=Number(v?.count);
   if(!Number.isFinite(at)||now-at>maxAge)continue;
   out.snooze[key]={at,count:Number.isFinite(count)?count:0};
  }
 }
 return out;
};
App.saveLearned=()=>App.write(()=>B.storage.local.set({learned:App.learned})).catch(()=>{});
App.learnSuggestions=()=>{
 if(App.learned.off)return [];
 const now=Date.now(),maxAge=C.LIMITS.learnDays*86400000;
 return App.learned.entries
  .filter(e=>e.count>=C.LIMITS.learnCount&&now-e.last<=maxAge)
  .filter(e=>{
   const s=App.learned.snooze[App.learnKey(e)];
   if(!s)return true;
   return now-s.at>=maxAge&&e.count>=s.count+C.LIMITS.learnCount;
  })
  .slice(0,3)
  .map(e=>({...e,key:App.learnKey(e)}));
};
App.learnMove=async(original,moved,{ours=false}={})=>{
 if(App.learned.off)return false;
 const before=Array.isArray(original?.messages)?original.messages:[];
 const after=Array.isArray(moved?.messages)?moved.messages:[];
 if(!before.length||!after.length)return false;
 /* SortBros egna flyttar räknas aldrig. Flaggan fångas före motorns bekräftelse,
    för då är jobbet redan borta ur kön. */
 if(ours)return false;
 if(before.some(m=>App.engine?.inflight?.has(m.id)||App.engine?.pending?.has(m.id)))return false;
 const targets=new Set(after.map(m=>m?.folder?.id).filter(Boolean));
 if(targets.size!==1)return false;
 const target=[...targets][0];
 const folder=after[0]?.folder||{};
 const uses=[...(folder.specialUse||[]),folder.type].map(x=>C.norm(String(x||'')));
 if(uses.includes('trash')||uses.includes('junk')||uses.includes('deleted'))return false;
 const source=before[0]?.folder?.id||'';
 if(!source||source===target)return false;
 const counts=new Map();
 for(const m of before.slice(0,50)){
  const domain=(C.email(m?.author)||'').split('@')[1]||'';
  if(domain)counts.set(domain,(counts.get(domain)||0)+1);
 }
 if(!counts.size)return false;
 const now=Date.now();
 for(const [domain,add] of counts){
  const hit=App.learned.entries.find(e=>e.domain===domain&&e.target===target&&e.source===source);
  if(hit){hit.count+=add;hit.last=now;}
  else App.learned.entries.unshift({domain,source,target,count:add,first:now,last:now});
 }
 App.learned=App.cleanLearned(App.learned);
 await App.saveLearned();
 App.log('debug',0,'lar av din flytt: '+counts.size+' doman(er) till en mapp');
 App.changed();
 return true;
};
App.learnCreate=async key=>{
 const entry=App.learned.entries.find(e=>App.learnKey(e)===key);
 if(!entry)throw new C.RuleError('bad_id');
 const e=App.engine;
 const duplicate=e.config.rules.find(r=>r.target===entry.target&&(r.conditions||[]).some(c=>c.field==='domain'&&c.op==='equals'&&C.norm(c.value)===C.norm(entry.domain)));
 if(duplicate){
  App.learned.entries=App.learned.entries.filter(x=>App.learnKey(x)!==key);
  await App.saveLearned();App.changed();
  return {ruleId:duplicate.id,existing:true,snapshot:App.snapshot()};
 }
 let sourceAccount='';
 try{const src=await B.folders.get(entry.source,false);sourceAccount=src?.accountId||'';}catch{}
 if(!sourceAccount)throw new C.RuleError('choose_source');
 const rule=C.validateRule({
  id:'r'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),
  name:entry.domain,enabled:true,scope:'account',source:entry.source,sourceAccount,target:entry.target,
  match:'any',readFilter:'default',unreadAction:'default',openTiming:'before',yearFolders:false,
  conditions:[{field:'domain',op:'equals',value:entry.domain}],branches:[]
 });
 await App.checkRules([rule]);
 const rules=[...e.config.rules,rule];
 await App.save({...e.config,rules,revision:e.config.revision+1,rulesVersion:e.config.rulesVersion+1},{backup:true,discard:true});
 App.learned.entries=App.learned.entries.filter(x=>App.learnKey(x)!==key);
 await App.saveLearned();
 App.log('rules_saved',rules.length);
 App.log('debug',0,'regel skapad av din flytt: '+entry.domain);
 return {ruleId:rule.id,rule,snapshot:App.snapshot()};
};
App.saveSweepState=async at=>{
 try{await B.storage.local.set({sweepAt:Number.isFinite(at)?at:Date.now()});}catch{}
};
App.loadSweepState=async()=>{
 try{const data=await B.storage.local.get(['sweepAt']);const at=Number(data?.sweepAt);if(Number.isFinite(at)&&at>0)return at;}catch{}
 return 0;
};
/* Är det dags att ta igen ett svep? Sant när senaste svepet ligger längre tillbaka än intervallet. */
App.sweepOverdue=(now=Date.now())=>{
 const e=App.engine;if(!e?.config.hourly)return false;
 const last=App.lastAutoSweep||e.lastSweep||0;
 return !last||now-last>=e.config.sweepMinutes*60000;
};
/* Ett svep vid start när bevakningen är på och det finns regler. Det körs alltid en gång –
   även om det bara gick en minut sedan – eftersom det är då kön från förra gången tas om hand. */
App.startSweepDelayMs=120000;
App.startSweep=async()=>{
 const e=App.engine;
 if(!e||!e.enabled()||!e.config.rules.some(r=>r.enabled))return null;
 App.startSweepDone=true;
 return App.autoSweep({starting:true});
};
App.runAllRules=async(force=false)=>{
 const e=App.engine;if(!e)throw new C.RuleError('internal_error');
 /* Pausad eller stoppad motor är ett normalt läge – inget fel och inga nollor utan förklaring. */
 if(!e.enabled())return {...App.emptySweep,skipped:e.fault?'stopped':'paused',fault:e.fault||''};
 /* Pågår redan ett svep (t.ex. startsvepet) väntar vi in det i stället för att rapportera noll. */
 let waited=false;
 if(e.sweeping>0){
  waited=true;
  const start=Date.now();
  while(e.sweeping>0&&e.enabled()&&Date.now()-start<20000)await new Promise(r=>setTimeout(r,200));
  if(e.sweeping>0)return {...App.emptySweep,busy:true};
 }
 for(const j of e.pending.values())if(j.hiddenSince===null)j.hiddenSince=Date.now()-2500;
 if(e.pending.size)App.kick();
 /* En manuell körning läser om allt (force); det tidsstyrda svepet använder cachen. */
 const result=await e.sweepAll({force:force===true});
 App.resolveErrorKind('sweep_error');
 for(const j of e.pending.values())if(j.hiddenSince===null)j.hiddenSince=Date.now()-2500;
 App.kick();
 await Promise.race([e.tick().catch(()=>{}),new Promise(res=>setTimeout(res,350))]);
 App.lastAutoSweep=Date.now();
 /* 1.0.71: en rad per svep, så att hälsorapporten kan räkna dem. */
 App.log('debug',0,'svep klart: skannade='+(result?.scanned||0)+' koade='+(result?.queued||0)+(force===true?' tvingat':''));
 App.changed();
 return {...result,waited};
};
/* Automatiskt svep (intervall och start):
   – tyst när bevakningen är pausad eller stoppad,
   – ett tyst andra försök när kontona inte svarar ännu (vanligt precis vid start),
   – och först därefter en läsbar felrad i loggen. */
/* 1.0.66: kontrollsvep. Första automatiska svepet varje dag läser alla mappar
   för alla regler utan cache, så att inget kan bli kvar på grund av cachen. */
App.forcedSweepDay='';
App.autoSweep=async({starting=false}={})=>{
 /* Viloperiod (1.0.64): inga automatiska svep medan reglerna vilar. */
 if(App.engine?.restState?.().resting)return {...App.emptySweep,skipped:'resting'};
 const today=App.logDayOf(Date.now()),force=App.forcedSweepDay!==today;
 if(force&&App.engine?.enabled?.())App.log('debug',0,'kontrollsvep: alla mappar lases om for alla regler (en gang per dag)');
 const attempt=async()=>{
  try{const result=await App.runAllRules(force);if(force&&result&&!result.skipped&&!result.busy)App.forcedSweepDay=today;return {result};}
  catch(error){return {code:error instanceof C.RuleError?error.code:(error?.name||'Error')};}
 };
 /* Vid start får kontona ofta inte tid att svara ännu: försök igen efter 10 sekunder och
   en sista gång efter en minut. Under drift räcker ett enda nytt försök efter 15 sekunder. */
 const delays=starting?[10000,60000]:[15000];
 let {result,code}=await attempt();
 for(const delay of delays){
  if(!code||['paused','disabled','internal_error'].includes(code))break;
  await new Promise(res=>setTimeout(res,delay));
  if(!App.engine?.enabled())break;
  ({result,code}=await attempt());
 }
 if(result){
  App.resolveErrorKind('sweep_error');
  if(result.skipped==='stopped'&&App.reportedStop!==App.engine?.fault){
   App.reportedStop=App.engine?.fault;
   App.log('debug',0,'automatiskt svep hoppades över: motorn är stoppad ('+(App.engine?.fault||'-')+') – rensa spärren under Avancerat');
  }
  App.saveSweepState();
  return result;
 }
 if(code&&!['paused','disabled','internal_error'].includes(code))App.log('error',0,'Automatiskt svep misslyckades ('+code+') – kontrollera att regelns käll- och målmappar finns kvar och går att skriva i');
 return {...App.emptySweep,skipped:code&&!['paused','disabled','internal_error'].includes(code)?'error':'paused',code:code||''};
};
App.scheduleSweep=()=>{
 clearInterval(App.sweepTimer);
 const e=App.engine;
 if(!e?.config.hourly)return;
 App.sweepTimer=setInterval(()=>{App.autoSweep();},e.config.sweepMinutes*60000);
};
/* Pulsen är billig när inget händer. Tidigare väckte den bakgrunden varannan
   sekund dygnet runt, även med tom kö. Nu går den varannan sekund bara när det
   finns jobb, en pågående läsarpaus eller en väntande uppdatering – annars var
   femtonde sekund. Nya mejl, klick och lässtatus väcker den ändå direkt via
   händelserna, så inget blir långsammare av den lägre frekvensen. */
/* Automatisk omstart: har motorn stått stoppad i 20 minuter försöker vi starta
   den igen. Osäkra flyttar och trasig lagring undantas – de kräver fortfarande
   att du själv rensar spärren under Avancerat. */
App.autoRestartMs=20*60000;
App.faultSeen=new Map();
/* Stopptiden sparas redan i hälsoläget (failure.at), så väntetiden överlever en
   omstart av Thunderbird. Saknas den räknas tiden från när vi först såg stoppet. */
App.faultSince=(now=Date.now())=>{
 const e=App.engine;if(!e?.fault)return 0;
 const key=e.fault+':'+(e.failure?.id||'');
 if(!App.faultSeen.has(key)){App.faultSeen.clear();App.faultSeen.set(key,now);}
 /* Klockan kan ha ställts om: en stopptid i framtiden ersätts av när vi såg stoppet. */
 const at=Number(e.failure?.at),seen=App.faultSeen.get(key);
 return Number.isFinite(at)&&at>0?Math.min(at,seen):seen;
};
/* Kommer samma slags stopp tillbaka direkt efter en omstart dubblas väntan:
   20 min, 40 min, 80 min … högst 4 timmar. En timme utan stopp nollställer.
   Då kan ett ihållande fel aldrig ge en tät slinga av stopp och omstarter. */
App.restartStreak=0;App.lastAutoRestartAt=0;
App.autoRestartDelay=()=>Math.min(4*3600000,App.autoRestartMs*2**Math.min(App.restartStreak,4));
App.autoRestartAt=(now=Date.now())=>{
 const e=App.engine;if(!e?.fault)return null;
 if(['uncertain_move','invalid_storage'].includes(e.fault)||e.blocked())return null;
 return App.faultSince(now)+App.autoRestartDelay();
};
App.maybeAutoRestart=async(now=Date.now())=>{
 const e=App.engine,due=App.autoRestartAt(now);
 /* Upptagen motor eller pågående svep: vänta bara till nästa puls. */
 if(!due||now<due||App.autoRestarting||!e.canAutoRestart?.())return false;
 App.autoRestarting=true;
 try{
  const oldFault=e.fault;
  const ok=await App.mutate(()=>e.autoRestart());
  if(!ok)return false;
  App.resolveErrorKind(oldFault);
  App.restartStreak=App.lastAutoRestartAt&&now-App.lastAutoRestartAt<App.autoRestartDelay()+3600000?App.restartStreak+1:0;
  App.lastAutoRestartAt=now;
  App.faultSeen.clear();App.reportedStop=null;App.changed();
  /* Ta igen det som missades medan motorn stod still. */
  if(e.enabled()&&e.config.rules.some(r=>r.enabled))App.autoSweep().catch(()=>{});
  return true;
 }catch{return false;}
 finally{App.autoRestarting=false;}
};
/* ── Självläkning ─────────────────────────────────────────────────────────
   Körs från pulsen. Allt här är försiktigt: inget flyttas, inget gissas.
   – en kontroll som hängt sig släpps (motorn),
   – ett osäkert flyttförsök utreds via Message-ID efter 2, 5, 15, 30 och sedan
     var 60:e minut; är alla försök kända hävs spärren av sig själv,
   – pulsen har en egen vakt som startar om den om den skulle tystna. */
App.healDelays=[2,5,15,30,60].map(m=>m*60000);
App.healTries=0;App.healAt=0;App.healing=false;App.lastHeal=null;
App.nextHealAt=(now=Date.now())=>{
 const e=App.engine;
 if(!e||e.untrustedWork!==undefined||['invalid_storage','storage_error'].includes(e.fault))return null;
 if(e.fault!=='uncertain_move'&&!e.blocked?.())return null;
 if(!App.healAt)App.healAt=(e.fault==='uncertain_move'?App.faultSince(now):now)+App.healDelays[0];
 return App.healAt;
};
App.selfHeal=async(now=Date.now())=>{
 const e=App.engine;if(!e)return null;
 try{e.releaseStuck?.(now);}catch{}
 const due=App.nextHealAt(now);
 if(!due){App.healTries=0;App.healAt=0;return null;}
 if(now<due||App.healing||e.inflight?.size||e.busy||e.sweeping||typeof e.healAttempted!=='function')return null;
 App.healing=true;
 try{
  const result=await App.mutate(()=>e.healAttempted());
  if(!result)return null;
  App.lastHeal={at:now,...result};
  if(!result.unresolved&&!e.blocked()&&e.fault!=='uncertain_move'){
   App.healTries=0;App.healAt=0;App.resolveErrorKind('uncertain_move');App.faultSeen.clear();App.reportedStop=null;
   if(e.enabled()&&e.config.rules.some(r=>r.enabled))App.autoSweep().catch(()=>{});
  }else{
   App.healTries++;App.healAt=now+App.healDelays[Math.min(App.healTries,App.healDelays.length-1)];
  }
  App.changed();
  return result;
 }catch{App.healTries++;App.healAt=now+App.healDelays[Math.min(App.healTries,App.healDelays.length-1)];return null;}
 finally{App.healing=false;}
};
App.startPulseGuard=()=>{
 clearInterval(App.pulseGuard);
 App.pulseGuard=setInterval(()=>{
  const now=Date.now();
  if(App.lastTickAt&&now-App.lastTickAt>Math.max(App.pulseIdleMs*4,60000)){
   App.log('debug',0,'sjalvlakning: pulsen hade stannat i '+Math.round((now-App.lastTickAt)/1000)+' s och startades om');
   App.lastTickAt=now;App.schedulePulse();
  }
 },60000);
};
App.pulseBusyMs=2000;App.pulseIdleMs=15000;
App.schedulePulse=()=>{
 clearTimeout(App.timer);
 const e=App.engine;
 const busy=!!(e&&(e.pending?.size||e.inflight?.size))||App.readerPauseState().paused||!!App.pendingUpdate;
 App.timer=setTimeout(()=>App.pulse(),busy?App.pulseBusyMs:App.pulseIdleMs);
};
App.pulse=()=>{
 /* Ett undantag i en enskild del får aldrig tysta pulsen: nästa puls bokas alltid. */
 try{App.pulseBody();}
 catch(error){App.log('debug',0,'puls_fel '+(error?.name||'Error')+' - pulsen fortsatter');}
 finally{App.schedulePulse();}
};
/* 1.0.66: svepvakt. Svep direkt när viloperioden slutar, och ett svep som av
   någon anledning uteblivit (timern somnade, Thunderbird var upptaget) körs. */
App.wasResting=null;App.sweepGuardBusy=false;
App.sweepGuard=(now=Date.now())=>{
 const e=App.engine;if(!e?.enabled?.()||App.sweepGuardBusy)return null;
 const resting=!!e.restState?.().resting,ended=App.wasResting===true&&!resting;
 App.wasResting=resting;
 if(resting)return null;
 const last=App.lastAutoSweep||e.lastSweep||0;
 const late=e.config.hourly&&last>0&&now-last>=e.config.sweepMinutes*60000+5*60000;
 if(!ended&&!late)return null;
 /* 1.0.81: ett uteblivet svep strax efter start väntar in startsvepet (2 min). */
 if(!ended&&!App.startSweepDone&&App.startedAt&&now-App.startedAt<App.startSweepDelayMs)return null;
 App.log('debug',0,ended?'svepvakt: viloperioden slut - svep nu':'svepvakt: automatiska svepet uteblev - svep nu');
 App.sweepGuardBusy=true;
 return App.autoSweep().catch(()=>{}).finally(()=>{App.sweepGuardBusy=false;});
};
App.lastErrorArchive=0;
App.pulseBody=()=>{
 const now=Date.now(),gap=App.lastTickAt?now-App.lastTickAt:0;
 App.lastTickAt=now;App.refreshReaderPause();
 App.sweepGuard(now);
 try{App.updateBadge();}catch{}
 if(now-App.lastErrorArchive>=3600000){App.lastErrorArchive=now;try{App.archiveOldErrors(now);}catch{}}
 try{App.maybeHealthReport(now);}catch{}
 /* Ett glapp på över två minuter betyder att datorn sovit eller att Thunderbird stått still.
    Har svepet hunnit bli försenat tar vi igen det direkt i stället för att vänta på timern. */
 if(gap>120000&&App.sweepOverdue(now))App.autoSweep().catch(()=>{});
 App.maybeAutoRestart(now).catch(()=>{});
 App.selfHeal(now).catch(()=>{});
 App.engine?.tick().catch(()=>App.fail('internal_error'));
 /* Cache-rensningen behöver inte frågas varannan sekund – en gång i minuten
    räcker, och då är klockan ändå billig att läsa. */
 if(!App.cacheTickAt||now-App.cacheTickAt>60000){
  App.cacheTickAt=now;App.maybeClearCache();App.maybeWeeklyBackup();App.pruneReaders(now);
  /* 1.0.75: spärrade mappar provas igen och hävs när de svarar. */
  App.engine?.healHolds?.().catch(()=>{});
  /* En gammal inkorgsbild är bara cache. Efter två TTL:er släpps den, så en
     stor Inkorgen inte ligger kvar i minnet när ingen frågar efter den. */
  if(App.scanCache?.data&&now-App.scanCache.at>App.scanTtl*2)App.invalidateScan();
  App.maybeArchiveLogs(now).catch(()=>{});
  const today=App.logDayOf(now);
  if(App.lastPruneDay!==today){App.lastPruneDay=today;App.pruneLogArchives(today).catch(()=>{});}
  /* En kontroll per dygn, strax efter midnatt. Om Thunderbird stått stilla
     eller datorn sovit tar första pulsen efter vaknandet hand om kontrollen. */
  App.maybeDailyUpdateCheck(now).catch(()=>{});
 }
 /* En nedladdad version som väntar på att inget ska pågå. */
 App.applyPendingUpdate().catch(()=>{});
};
/* 1.0.81: knappen i verktygsfältet visar läget med färg: röd = stoppad,
   gul = väntar (paus, vila, testläge, väntande regel eller spärr), grön = går
   (med antalet mejl i kön). Ingen ny behörighet behövs. */
App.badgeState=()=>{
 const e=App.engine;if(!e)return null;
 const red='#C62828',amber='#B7791F',green='#2E7D32';
 if(e.fault)return {text:'!',color:red,title:'SortBro – stoppad'};
 if(e.config.paused)return {text:'Ⅱ',color:amber,title:'SortBro – pausad'};
 if(e.restState?.().resting)return {text:'z',color:amber,title:'SortBro – vilar'};
 if(e.config.dryRun)return {text:'T',color:amber,title:'SortBro – testläge, inget flyttas'};
 if(e.ruleState?.().parked?.length||e.displayState?.().waiting||e.faultHolds?.size)return {text:'…',color:amber,title:'SortBro – väntar'};
 return {text:e.pending.size?String(Math.min(e.pending.size,999)):'✓',color:green,title:'SortBro – går'+(e.pending.size?' ('+e.pending.size+' i kön)':'')};
};
App.updateBadge=()=>{
 let b=null;try{b=App.badgeState();}catch{}
 if(!b)return null;
 for(const call of [()=>B.browserAction.setBadgeText({text:b.text}),()=>B.browserAction.setBadgeBackgroundColor({color:b.color}),()=>B.browserAction.setTitle?.({title:b.title})])
  try{Promise.resolve(call()).catch(()=>{});}catch{}
 return b;
};
App.changedEveryMs=250;
App.changed=()=>{
 clearTimeout(App.changeTimer);App.changeTimer=setTimeout(()=>{
  const e=App.engine;if(!e)return;
  App.applySeasonIcon();App.updateBadge();
  B.runtime.sendMessage({event:'statusChanged'}).catch(()=>{});
 },App.changedEveryMs);
};
App.folderList=async()=>{
 const accounts=await B.accounts.list(true),items=[],seen=new Set();
 function walk(f,account,parentId=''){
  if(f.id&&!seen.has(f.id)){seen.add(f.id);if(C.usableFolder(f))items.push({id:f.id,accountId:account.id,accountName:account.name,accountEmail:account.identities?.find(i=>i.email)?.email||'',parentId,name:f.name,path:f.path||'',type:f.type||'',label:account.name+' · '+(f.path||f.name),specialUse:f.specialUse||[]});}
  for(const child of f.subFolders||[])walk(child,account,f.id||parentId);
 }
 for(const a of accounts){if(a.rootFolder)walk(a.rootFolder,a);else for(const f of a.folders||[])walk(f,a);}
 return items;
};
App.captureTab=async tab=>{if(tab?.type==='mail')App.mailTab=tab.id;};
/* ＋ Ny mapp: skapar målmappen direkt i Thunderbird, utan att lämna SortBro. */
App.createFolder=async(parentId,name,accountId='')=>{
 const clean=typeof name==='string'?name.trim().normalize('NFC').replace(/[\u0000-\u001f]/g,''):'';
 if(!clean||clean.length>64||/[\\/]/.test(clean))throw new C.RuleError('bad_folder_name');
 if(typeof B.folders?.create!=='function')throw new C.RuleError('bad_request');
 let parent=typeof parentId==='string'?parentId.trim():'';
 if(!parent){
  const accounts=await B.accounts.list(true);
  parent=accounts.find(a=>(!accountId||a.id===accountId)&&a.rootFolder)?.rootFolder?.id||'';
  if(!parent)throw new C.RuleError('unsafe_folder');
 }
 let siblings=[];
 try{siblings=await App.folderList();}catch{}
 if(siblings.some(f=>f.parentId===parent&&f.name&&C.norm(f.name)===C.norm(clean)))throw new C.RuleError('folder_exists');
 let folder;
 try{folder=await B.folders.create(parent,clean);}
 catch{throw new C.RuleError('folder_create_failed');}
 App.engine?.invalidateFolders();
 App.log('settings_saved');
 return {id:folder?.id||'',name:folder?.name||clean,accountId:folder?.accountId||'',label:folder?.name||clean};
};
/* Läser Inkorgen en gång och delar resultatet med alla snabbflöden (förslag, räkning, regler).
   Resultatet ligger kvar i två minuter, så att räkningen inte läser om hela Inkorgen för varje bokstav.
   `force` läser om allt (↻-knappen), och allt som flyttar ett mejl kastar cachen. */
App.scanTtl=120000;
App.scanCache={at:0,data:null,limit:0};
App.invalidateScan=()=>{App.scanCache={at:0,data:null,limit:0};return true;};
App.scanInbox=async({limit=400,force=false}={})=>{
 const cached=App.scanCache;
 if(!force&&cached.data&&cached.data.limit>=limit&&Date.now()-cached.at<App.scanTtl)return cached.data;
 const accounts=await B.accounts.list(true),inboxes=[];
 for(const account of accounts){
  const folders=(account.rootFolder?.subFolders||[]).concat(account.folders||[]);
  const inbox=folders.find(f=>[...(f.specialUse||[]),f.type].includes('inbox'));
  if(inbox&&C.usableFolder(inbox))inboxes.push({inbox,accountId:account.id||inbox.accountId||''});
 }
 const collected=[];let inboxId='',sourceAccount='';
 for(const {inbox,accountId} of inboxes.slice(0,5)){
  let page=null;
  try{
   page=await B.messages.query({folderId:inbox.id});
   for(;;){
    collected.push(...(page?.messages||[]));
    if(!page?.id||collected.length>=limit)break;
    page=await B.messages.continueList(page.id);
   }
  }catch{App.log('error',0,'forslag_inkorg_misslyckades');}
  finally{if(page?.id)await B.messages.abortList(page.id).catch(()=>{});}
  if(!inboxId){inboxId=inbox.id;sourceAccount=accountId;}
  if(collected.length>=limit)break;
 }
 const result={messages:collected,inboxId,sourceAccount,scanned:collected.length,capped:collected.length>=limit,limit};
 App.scanCache={at:Date.now(),data:result,limit};
 return result;
};
App.inboxHints=async(msg={})=>{
 const scan=await App.scanInbox({force:msg?.force===true});
 /* Fler förslag än vi visar direkt – gränssnittet visar åtta och en "visa fler"-knapp. */
 const hints=C.inboxHints(scan.messages,{rules:App.engine?.config.rules||[],limit:24,wordLimit:18,minCount:2,wordMinCount:3});
 return {...hints,inboxId:scan.inboxId,sourceAccount:scan.sourceAccount,scanned:scan.scanned,capped:scan.capped===true};
};
/* "Så många mejl flyttar regeln just nu" – räknas mot Inkorgen utan att spara något.
   Bara mejl som regeln verkligen skulle flytta räknas: rätt konto, och olästa bara om de får följa med.
   Är Inkorgen större än det vi läser säger svaret det, i stället för att låtsas att siffran är hela sanningen. */
App.quickPreview=async(msg={})=>{
 const scan=await App.scanInbox();
 const rule=C.choiceRule({field:msg.field,value:msg.value});
 const hits=C.countHits(scan.messages,rule,{accountId:msg.accountId||''});
 const allowUnread=msg.allowUnread!==false;
 return {matches:allowUnread?hits.matched:hits.read,matched:hits.matched,read:hits.read,unread:hits.unread,allowUnread,
  scanned:scan.scanned,capped:scan.capped===true,condition:rule.conditions[0],inboxId:scan.inboxId,sourceAccount:scan.sourceAccount};
};
/* Skriver ut reglerna som en Thunderbird-filterfil (msgFilterRules.dat).
   Kontots URI-prefix kommer från prefs (inlärt vid import) eller skickas med från gränssnittet.
   Lokala mappar får alltid mailbox://-formen, precis som Thunderbird själv skriver den. */
/* En kontoadress måste se ut som en Thunderbird-adress, annars skrivs ingen fil. */
App.cleanUriPrefix=value=>{
 const text=typeof value==='string'?value.trim().slice(0,240):'';
 return /^(imap|mailbox|pop3|imap-message|news):\/\//i.test(text)?text:'';
};
App.filterExport=async(msg)=>{
 const list=await App.folderList();
 const byId=new Map(list.map(f=>[f.id,f]));
 const prefixArg=App.cleanUriPrefix(msg.uriPrefix);
 const stored=App.cleanUriPrefix((App.prefs.filterUris||{})[msg.accountId||'']);
 /* En adress användaren klistrar in sparas, så den bara behöver klistras in en gång. */
 if(prefixArg&&prefixArg!==stored&&msg.accountId){
  const map={...(App.prefs.filterUris||{}),[msg.accountId]:prefixArg};
  App.prefs={...App.prefs,filterUris:map};
  await App.write(()=>B.storage.local.set({prefs:App.prefs}));
 }
 const local=accountName=>/^(local folders|lokala mappar)$/i.test(accountName||'');
 const uriOf={};
 const needsUri=[];
 for(const rule of App.engine.config.rules){
  const folder=byId.get(rule.target);
  if(!folder)continue;
  const accountId=msg.accountId||folder.accountId;
  const prefix=local(folder.accountName)?'mailbox://nobody@Local%20Folders/':(prefixArg||stored||'');
  if(!prefix){needsUri.push({ruleId:rule.id,name:rule.name});continue;}
  uriOf[rule.id]={uriPrefix:prefix,folderPath:folder.path||folder.name||''};
 }
 const built=LasFilters.buildFilterFile(App.engine.config.rules,{uriOf});
 return {...built.report,text:built.text,needsUri,accountId:msg.accountId||'',storedPrefix:stored||(prefixArg||'')};
};
/* Klistra in domäner/adresser i en regel som redan finns. Villkoren läggs till –
   de gamla rörs inte – och kombinationen blir "minst ett av villkoren" när regeln
   får fler än ett villkor, eftersom flera avsändare betyder ELLER. */
App.importConditions=async(msg)=>{
 const e=App.engine;
 const rule=e.config.rules.find(r=>r.id===msg.ruleId);
 if(!rule)throw new C.RuleError('bad_id');
 const parsed=C.parseImportList(msg.text,{limit:C.LIMITS.conditions,field:msg.field||'auto'});
 if(!parsed.conditions.length)throw new C.RuleError('bad_value');
 const merged=C.mergeConditions(rule.conditions,parsed.conditions,{limit:C.LIMITS.conditions});
 if(!merged.added.length)throw new C.RuleError('duplicate_id');
 const next=C.validateRule({...rule,conditions:merged.conditions,match:merged.conditions.length>1?'any':rule.match});
 await App.checkRules([next]);
 const rules=e.config.rules.map(r=>r.id===next.id?next:r);
 await App.save({...e.config,rules,revision:e.config.revision+1,rulesVersion:e.config.rulesVersion+1},{backup:true,discard:true});
 App.log('rules_saved',rules.length);
 App.log('debug',0,'importerade villkor: '+merged.added.length+' tillagda, '+merged.skipped+' hoppade (dubbletter eller full regel), kombination='+(next.match==='any'?'minst ett':'alla'));
 return {ruleId:next.id,added:merged.added.length,skipped:merged.skipped,duplicates:merged.duplicates,overflow:merged.overflow,
  match:next.match,conditions:next.conditions,rule:next,target:next.target,snapshot:App.snapshot()};
};
/* Skapar en färdig regel av ett enda val: avsändare/domän/ord + målmapp. */
App.quickRule=async(msg)=>{
 const e=App.engine;
 const list=await App.folderList();
 const target=list.find(f=>f.id===msg.target);
 if(!target)throw new C.RuleError('choose_target');
 let sourceAccount=msg.sourceAccount||target.accountId||'';
 let source=msg.source||'';
 if(!source){
  const inbox=list.find(f=>f.accountId===sourceAccount&&(C.usableFolder(f))&&([...(f.specialUse||[]),f.type].includes('inbox')||/^(inkorg|inbox)$/i.test(f.name||'')));
  source=inbox?.id||'';
 }
 if(!source){const anyInbox=list.find(f=>[...(f.specialUse||[]),f.type].includes('inbox'));if(anyInbox){source=anyInbox.id;sourceAccount=anyInbox.accountId||sourceAccount;}}
 if(!source||source===msg.target)throw new C.RuleError('choose_source');
 const rule=C.ruleFromChoice({name:msg.name,field:msg.field,value:msg.value,target:msg.target,source,sourceAccount,
  moveUnread:msg.moveUnread!==false,openWindow:msg.openWindow===true});
 rule.openTiming='before';
 await App.checkRules([rule]);
 const rules=[...e.config.rules,rule];
 await App.save({...e.config,rules,revision:e.config.revision+1,rulesVersion:e.config.rulesVersion+1},{backup:true,discard:true});
 App.log('rules_saved',rules.length);
 App.log('debug',0,'snabbregel skapad: '+C.choiceSummary(rule.conditions[0])+' -> '+(target.name||target.label||'målmapp'));
 return {ruleId:rule.id,rule,condition:rule.conditions[0],target:{id:target.id,name:target.name||'',label:target.label||''},snapshot:App.snapshot()};
};
/* Only a folder-scoped, unique identity may be opened. A global headerMessageId
   fallback can select the old copy or a duplicate and is deliberately not used. */
App.mailWindows=new Map();App.beforeWindows=new Map();App.openingWindow=false;
App.windowCall=(promise,ms=5000)=>{
 let timer;return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(new Error('display_timeout'),{name:'TimeoutError'})),ms);})]).finally(()=>clearTimeout(timer));
};
App.windowClosed=id=>{
 const info=App.mailWindows.get(id);if(!info)return;
 App.mailWindows.delete(id);
 if(info.readerToken){const entry=App.readers.get(info.readerToken);if(entry)entry.closed=true;App.readers.delete(info.readerToken);}
 if(info.beforeKey){
  const before=App.beforeWindows.get(info.beforeKey);if(before)before.closed=true;
  /* 1.0.62: mejlet du just stängde flyttas direkt, före resten av kön. Två
     sekunders osynlighet krävs fortfarande; därför en kontroll till efter det. */
  if(before?.confirmed&&App.engine?.readerClosed?.(info.beforeKey)){
   App.log('debug',0,'fore flytt: lasfonstret stangt - mejlet flyttas nu, fore resten av kon');
   setTimeout(()=>App.kick(),2100);
  }
 }
 App.kick();
};
/* Stängs själva fönstret (inte bara fliken) räknas läsfönstret som stängt. */
App.windowRemoved=windowId=>{
 for(const [id,info] of [...App.mailWindows])if(info.windowId===windowId)App.windowClosed(id);
};
App.windowStillOpen=async id=>{
 try{
  const tabs=await App.windowCall(B.tabs.query({}));if(!Array.isArray(tabs))return true;if(tabs.some(t=>t.id===id))return true;
  /* SortBros eget läsfönster: finns dokumentet kvar är fönstret öppet, även om
     Thunderbird inte listar fliken. Ett öppet läsfönster får aldrig räknas som
     stängt – då kunde mejlet flyttas medan du läser. */
  const info=App.mailWindows.get(id);
  if(info?.readerToken&&App.readerViewOpen(info.readerToken))return true;
  App.windowClosed(id);return false;
 }catch{return true;}
};
App.readerViewOpen=token=>{
 try{
  const url=B.runtime.getURL('reader.html')+'#'+token,views=B.extension?.getViews?.({});
  return Array.isArray(views)&&views.some(view=>view?.location?.href===url&&view.closed!==true);
 }catch{return false;}
};
/* Läsfönstret är öppet tills du gör ett val (1.0.61): SortBro stänger det aldrig
   självt. Sant så länge något SortBro-läsfönster är öppet. */
App.readerWindowOpen=()=>[...App.mailWindows.values()].some(info=>info.readerToken)||[...App.readers.values()].some(entry=>entry.tabId!==null&&!entry.closed);
/* Ett läsfönster som håller på att skapas (Thunderbird svarade inte i tid) kan
   dyka upp sent. Under två minuter öppnas inget nytt fönster under tiden. */
/* En omladdning stänger alla SortBro-fönster. Ett öppet läsfönster väntar på
   ditt val, så en uppdatering väntar – även efter trettio minuter (1.0.61). */
App.updateBusy=overdue=>App.readerWindowOpen()||App.engineBusy()&&!overdue;
App.updateWaitsForReader=()=>{
 if(!App.readerWindowOpen()){App.updateReaderLogged=false;return false;}
 if(!App.updateReaderLogged){App.updateReaderLogged=true;App.log('debug',0,'uppdatering till '+App.pendingUpdate+' vantar tills lasfonstret stangs');}
 return true;
};
App.readerCreatePending=(now=Date.now())=>[...App.readers.values()].some(entry=>entry.late&&entry.tabId===null&&!entry.closed&&now-(entry.lateSince||0)<App.readerAnswerMs);
/* 1.0.64: varje läsfönster får högst en minut på sig att visa mejlet. Visar det
   inget på en minut stängs det, mejlet tas igen senare och nästa mejl tas nu.
   Ett fönster som visar mejltexten stängs aldrig av SortBro (1.0.61). */
App.readerAnswerMs=60000;
App.watchReader=token=>{setTimeout(()=>{App.staleReader(token).catch(()=>{});},App.readerAnswerMs+50);};
App.staleReader=async token=>{
 const entry=App.readers.get(token);
 if(!entry||entry.closed||entry.ready||entry.tabId===null)return false;
 if(Date.now()-(entry.openedAt||0)<App.readerAnswerMs)return false;
 const tabId=entry.tabId,key=entry.meta?.after?'':entry.meta?.beforeKey||'';
 try{await App.windowCall(B.tabs.remove(tabId));}catch{App.log('debug',0,'lasfonstret visade inget pa 1 min och kunde inte stangas - det lamnas oppet');return false;}
 App.windowClosed(tabId);App.readers.delete(token);
 if(key){
  const count=(App.readerTimeouts.get(key)?.count||0)+1;
  App.readerTimeouts.set(key,{count,until:Date.now()+App.readerAnswerMs});
  App.engine?.skipJob?.(key);
 }
 App.log('debug',0,(entry.meta?.stage||'lasfonster')+': lasfonstret visade inget pa 1 min - stangt, mejlet tas igen senare, nasta mejl tas nu');
 App.kick();return true;
};
App.pruneReaders=(now=Date.now())=>{
 for(const [token,entry] of App.readers)if(entry.late&&entry.tabId===null&&now-(entry.lateSince||0)>10*60000)App.readers.delete(token);
};
/* Fönstret kom fram efter tidsgränsen: det lämnas öppet och följs som vanligt. */
App.adoptReader=(token,tabId,windowId)=>{
 const entry=App.readers.get(token);
 if(!entry||entry.closed||!Number.isSafeInteger(tabId))return false;
 if(entry.tabId===null)entry.tabId=tabId;
 if(entry.tabId!==tabId)return false;
 if(!App.mailWindows.has(tabId)&&entry.meta){
  const m=entry.meta;App.mailWindows.set(tabId,{messageId:m.messageId,folderId:m.folderId,headerMessageId:m.headerMessageId,beforeKey:m.beforeKey,readerToken:token,windowId:Number.isSafeInteger(windowId)?windowId:null});
  App.log('debug',0,m.stage+': lasfonstret kom fram sent - det lamnas oppet tills du stanger det');
  if(!entry.ready){entry.openedAt=Date.now();App.watchReader(token);}
  App.raiseReader(windowId);
 }
 return true;
};
/* Mejltexten visades först efter att öppningen slutat vänta. Före flytt räknas
   visningen som bekräftad om mejlet fortfarande är detsamma. */
App.confirmLateReader=async entry=>{
 const m=entry.meta;if(!m)return false;
 if(m.after){App.log('debug',0,'efter flytt: mejltext visad i SortBro-lasfonster (sent); vantar pa stangning');return true;}
 let ok=false;try{ok=await m.valid();}catch{ok=false;}
 if(!ok||entry.closed){App.log('debug',0,'fore flytt: lasfonstret visar mejlet men visningen kunde inte bekraftas - mejlet visas igen nar du har stangt fonstret');return false;}
 App.beforeWindows.set(m.beforeKey,{tabId:entry.tabId,confirmed:true,closed:!App.mailWindows.has(entry.tabId)});
 App.readerTimeouts?.delete(m.beforeKey);
 App.log('debug',0,'fore flytt: mejltext visad i SortBro-lasfonster (sent); vantar pa stangning');
 App.kick();return true;
};
App.windowOpen=async message=>{
 try{
  const tabs=await App.windowCall(B.tabs.query({})),prefix=B.runtime.getURL('reader.html')+'#';
  if(!Array.isArray(tabs))return true;
  /* 1.0.61: SortBro stänger aldrig ett läsfönster självt. Ett läsfönster utan
     jobb (blev kvar efter en tidsgräns) har ingen mejltext att visa och spärrar
     inte – förr stoppade ett sådant fönster alla flyttar en hel natt. Ett känt
     läsfönster som ännu inte följs väntar vi på. */
  const known=url=>typeof url==='string'&&url.startsWith(prefix)&&App.readers.has(url.slice(prefix.length));
  if(tabs.some(t=>known(t.url)&&!App.mailWindows.has(t.id)))return true;
 }catch{return true;}
 for(const [id,info] of App.mailWindows){
  if(info.messageId===message.id||(info.folderId===message.folder?.id&&info.headerMessageId===message.headerMessageId)){
   if(await App.windowStillOpen(id))return true;
  }
 }
 return false;
};
App.folderMessage=async(folderId,headerMessageId)=>{
 let page;
 try{
  page=await App.windowCall(B.messages.query({folderId,headerMessageId}));
  if(!Array.isArray(page?.messages))return {status:'unknown'};
  if(page.id||page.messages.length>1)return {status:'ambiguous'};
  if(!page.messages.length)return {status:'none'};
  const m=page.messages[0];
  return m.folder?.id===folderId&&m.headerMessageId===headerMessageId&&Number.isSafeInteger(m.id)?{status:'one',message:m}:{status:'unknown'};
 }catch{return {status:'unknown'};}
 finally{if(page?.id)await App.windowCall(B.messages.abortList(page.id),2000).catch(()=>{});}
};
App.messageReady=async(id,folderId,headerMessageId,date)=>{
 try{
  const check=async()=>{const m=await App.windowCall(B.messages.get(id));return m?.folder?.id===folderId&&m.headerMessageId===headerMessageId&&Number.isFinite(date)&&+new Date(m.date)===date;};
  if(!await check())return false;
  const full=await App.windowCall(B.messages.getFull(id));
  if(!full||typeof full!=='object'||Array.isArray(full)||(!full.headers&&!full.parts?.length&&typeof full.body!=='string'))return false;
  return await check();
 }catch{return false;}
};
App.openVerifiedWindow=async(message,beforeKey='',proof=async()=>true,asFile=false)=>{
 const {id,headerMessageId}=message,folderId=message.folder?.id,date=+new Date(message.date);
 if(!folderId||!headerMessageId||!await App.messageReady(id,folderId,headerMessageId,date))return null;
 let tab,existing,abandoned=false,file;
 try{
  if(!await proof())return null;
  if(asFile){
   file=await App.windowCall(B.messages.getRaw(id,{data_format:'File'}));
   if(!file||!(file.size>0)||typeof file.arrayBuffer!=='function'||!await App.messageReady(id,folderId,headerMessageId,date)||!await proof())return null;
  }
  existing=await App.windowCall(B.tabs.query({}));if(!Array.isArray(existing))return null;
  const opening=Promise.resolve(B.messageDisplay.open(asFile?{file,location:'window'}:{messageId:id,location:'window'}));
  opening.then(async late=>{
   if(!abandoned||!Number.isSafeInteger(late?.id)||existing.some(t=>t.id===late.id))return;
   App.mailWindows.set(late.id,{messageId:id,folderId,headerMessageId,beforeKey});
   try{await App.windowCall(B.tabs.remove(late.id));App.windowClosed(late.id);}catch{App.log('error',0,'kunde inte stanga forsenat mejlfonster');}
  }).catch(()=>{});
  tab=await App.windowCall(opening,10000);
  if(!Number.isSafeInteger(tab?.id)||existing.some(t=>t.id===tab.id))throw new Error('no_new_message_tab');
  App.mailWindows.set(tab.id,{messageId:id,folderId,headerMessageId,beforeKey});
  // An accepted open() call does not mean a rendered message. Verify the actual
  // tab and identity; close only the new tab we own if it remains blank/wrong.
  for(const delay of [0,150,350,700,1500,2500]){
   if(delay)await new Promise(r=>setTimeout(r,delay));
   if(!await App.windowStillOpen(tab.id))return null;
   const raw=await App.windowCall(B.messageDisplay.getDisplayedMessages(tab.id));
   const shown=Array.isArray(raw)?raw:raw?.messages;
   if(Array.isArray(shown)&&shown.length===1&&(asFile?shown[0]?.external===true&&shown[0].headerMessageId===headerMessageId&&+new Date(shown[0].date)===date:shown[0]?.id===id)&&await App.messageReady(id,folderId,headerMessageId,date)&&await proof()){
    App.raiseReader(tab.windowId);
    App.log('debug',0,asFile?'mejlet verifierat visat fran lokal meddelandekopia':'mejlet verifierat visat i eget fonster');return tab;
   }
  }
 }catch{abandoned=true;}
 if(Number.isSafeInteger(tab?.id)&&Array.isArray(existing)&&!existing.some(t=>t.id===tab.id)){
  try{await App.windowCall(B.tabs.remove(tab.id));App.windowClosed(tab.id);}catch{App.log('error',0,'kunde inte stanga obekraftat mejlfonster');}
 }
 // A local RFC 822 File is independent of a stale IMAP URI. No download or
 // persistent export is created, and the original identity is checked again.
 if(!asFile&&!abandoned&&(!Number.isSafeInteger(tab?.id)||!App.mailWindows.has(tab.id))){
  const fallback=await App.openVerifiedWindow(message,beforeKey,proof,true);if(fallback)return fallback;
 }
 App.log('error',0,'mejlfonstret visade inte ratt meddelande - oppningen avbruten');return null;
};
/* Safe pre-move reader: content is fetched before creating any window. Native
   messageDisplay can report the right header while its body is still white. */
App.readers=new Map();
// Separate from the global sorting pause: never changes rules, their revision,
// display receipts or pending jobs. Absolute deadlines survive reload/sleep.
App.readerPauseUntil=0;App.readerPausePending=0;App.readerPauseEpoch=0;App.readerPauseWasActive=false;
App.readerPauseState=()=>{const state=C.readerPauseState(App.readerPauseUntil,Date.now());return {...state,paused:state.paused||App.readerPausePending>0,saving:App.readerPausePending>0};};
App.readerPauseChanged=()=>{
 App.changed();App.schedulePulse();B.runtime.sendMessage({event:'readerPauseChanged',readerPause:App.readerPauseState()}).catch(()=>{});
};
App.refreshReaderPause=()=>{
 const active=App.readerPauseState().paused;
 if(App.readerPauseWasActive&&!active){App.readerPauseChanged();App.kick();}
 App.readerPauseWasActive=active;
};
App.setReaderPause=async mode=>{
 const until=C.readerPauseDeadline(mode,Date.now());
 // Block new opens immediately, also while storage is queued behind other work.
 App.readerPausePending++;App.readerPauseEpoch++;
 try{
  await App.write(async()=>{await B.storage.local.set({readerPauseUntil:until});App.readerPauseUntil=until;});
 }catch{App.engine?.stop('storage_error');throw new C.RuleError('storage_error');}
 finally{
  App.readerPausePending--;App.readerPauseWasActive=App.readerPauseState().paused;
  App.readerPauseChanged();App.kick();
 }
 return App.readerPauseState();
};
App.readerParts=full=>{
 let size=0,nodes=0;const attachments=[];
 const walk=(part,depth=0)=>{
  if(!part||depth>30||++nodes>1000)throw new Error('mime_limit');
  const type=String(part.contentType||'').split(';')[0].toLowerCase();
  const disposition=part.headers?.['content-disposition']?.join(' ')||'';
  if(part.name||/^attachment\b/i.test(disposition)||depth>0&&type==='message/rfc822'){
   attachments.push(String(part.name||'bilaga').slice(0,256));return [];
  }
  if(['text/plain','text/html'].includes(type)&&typeof part.body==='string'&&part.body.trim()){
   size+=part.body.length;if(size>2*1024*1024)throw new Error('body_limit');
   return [{type,body:part.body}];
  }
  const children=(part.parts||[]).map(p=>walk(p,depth+1));
  if(type==='multipart/alternative')return children.find(p=>p.some(x=>x.type==='text/plain'))||children.find(p=>p.length)||[];
  return children.flat();
 };
 const parts=walk(full);if(!parts.length)throw new Error('no_readable_body');
 return {parts,attachments};
};
App.readerRequest=async(msg,sender)=>{
 const entry=App.readers.get(msg.token);
 const expected=B.runtime.getURL('reader.html')+'#'+msg.token;
 if(sender.id!==B.runtime.id||sender.url!==expected||!Number.isSafeInteger(sender.tab?.id)||!entry||entry.closed)throw new C.RuleError('bad_request');
 if(entry.tabId===null)entry.tabId=sender.tab.id;
 if(entry.tabId!==sender.tab.id)throw new C.RuleError('bad_request');
 if(entry.meta&&!App.mailWindows.has(entry.tabId))App.adoptReader(msg.token,entry.tabId,sender.tab.windowId);
 if(msg.type==='readerData')return {...entry.data,readerPause:App.readerPauseState()};
 if(msg.type==='readerState')return App.readerPauseState();
 if(msg.type==='readerPause')return App.setReaderPause(msg.mode);
 /* Läsfönstret håller på att stängas (du stängde det). */
 if(msg.type==='readerClosing'){setTimeout(async()=>{if(!App.readerViewOpen(msg.token))App.windowClosed(entry.tabId);},300);return true;}
 if(msg.type!=='readerReady')throw new C.RuleError('bad_request');
 entry.ready=true;
 if(entry.late)App.confirmLateReader(entry).catch(()=>{});
 return true;
};
/* Läsfönstret läggs överst (1.0.59). Thunderbird kan öppna ett nytt fönster
   bakom huvudfönstret; därför begär vi fokus direkt och en gång till när
   mejltexten är visad. Misslyckas det händer inget annat – mejlet visas ändå. */
App.raiseReader=windowId=>{
 if(!Number.isSafeInteger(windowId)||typeof B.windows?.update!=='function')return;
 try{Promise.resolve(B.windows.update(windowId,{focused:true,drawAttention:true})).catch(()=>{});}catch{}
};
App.openSourceReader=async(message,record,opts={})=>{
 const after=opts.after===true,stage=after?'efter flytt':'fore flytt';
 const {id,headerMessageId}=message,folderId=message.folder?.id,date=+new Date(message.date);
 const engine=App.engine,epoch=engine.epoch,version=engine.config.rulesVersion,pauseEpoch=App.readerPauseEpoch;
 if(App.readerPauseState().paused)return {deferred:true};
 const valid=async()=>{
  if(!engine.enabled()||engine.config.dryRun||engine.epoch!==epoch||engine.config.rulesVersion!==version)return false;
  const current=await App.windowCall(B.messages.get(id));
  return current.folder?.id===folderId&&current.headerMessageId===headerMessageId&&+new Date(current.date)===date;
 };
 let token,entry,created,abandoned=false,phase='reader_identity';
 App.readerFailure={phase,reason:'not_confirmed'};
 try{
  if(!await valid())return null;
  phase='reader_body';App.readerFailure={phase,reason:'not_confirmed'};
  const content=App.readerParts(await App.windowCall(B.messages.getFull(id),15000));
  phase='reader_identity';App.readerFailure={phase,reason:'not_confirmed'};
  if(!await valid())return null;
  if(App.readerPauseState().paused||pauseEpoch!==App.readerPauseEpoch)return {deferred:true};
  token=crypto.randomUUID();entry={tabId:null,ready:false,closed:false,late:false,meta:{messageId:id,folderId,headerMessageId,beforeKey:record.key,after,stage,valid},data:{...content,subject:String(message.subject||'(utan ämne)'),author:String(message.author||''),date,lang:App.prefs.lang,fontSize:App.prefs.fontSize,theme:App.prefs.theme,after}};
  App.readers.set(token,entry);
  phase='reader_create';App.readerFailure={phase,reason:'not_confirmed'};
  const opening=Promise.resolve(B.windows.create({url:B.runtime.getURL('reader.html')+'#'+token,type:'popup',width:900,height:760,allowScriptsToClose:true}));
  /* Kommer fönstret fram efter tidsgränsen lämnas det öppet (1.0.61). */
  opening.then(late=>{if(abandoned&&Number.isSafeInteger(late?.tabs?.[0]?.id))App.adoptReader(token,late.tabs[0].id,late.id);}).catch(()=>{});
  created=await App.windowCall(opening,10000);
  const tab=created?.tabs?.[0]||(Number.isSafeInteger(created?.id)?(await App.windowCall(B.tabs.query({windowId:created.id})))[0]:null);
  if(!Number.isSafeInteger(tab?.id)||entry.tabId!==null&&entry.tabId!==tab.id)throw new Error('reader_tab');
  entry.tabId=tab.id;entry.openedAt=Date.now();App.watchReader(token);
  App.mailWindows.set(tab.id,{messageId:id,folderId,headerMessageId,beforeKey:record.key,readerToken:token,windowId:created?.id??tab.windowId});
  App.raiseReader(created?.id??tab.windowId);
  phase='reader_receipt';App.readerFailure={phase,reason:'not_confirmed'};
  for(let i=0;i<80;i++){
   if(entry.ready&&await valid()){
    App.raiseReader(created?.id??tab.windowId);
    App.log('debug',0,stage+': mejltext visad i SortBro-lasfonster; vantar pa stangning');return tab;
   }
   if(!await App.windowStillOpen(tab.id))break;
   await new Promise(r=>setTimeout(r,250));
  }
 }catch(error){abandoned=true;App.readerFailure={phase,reason:typeof LasHealth!=='undefined'?LasHealth.reason(error):error?.name==='TimeoutError'?'timeout':'api_error'};}
 /* 1.0.61: läsfönstret är öppet tills du gör ett val. Fönstret stängs aldrig av
    SortBro – inte ens när visningen inte hann bekräftas. Visas mejltexten senare
    bekräftas den då (confirmLateReader); annars visas mejlet igen efter att du
    stängt fönstret. */
 abandoned=true;
 if(entry&&!entry.closed&&entry.tabId!==null&&App.mailWindows.has(entry.tabId)&&await App.windowStillOpen(entry.tabId)){
  entry.late=true;
  if(entry.ready)App.confirmLateReader(entry).catch(()=>{});
  else App.log('debug',0,stage+': lasfonstret ar oppet men visningen ar inte bekraftad an - fonstret lamnas oppet tills du stanger det');
  return {waiting:true,tabId:entry.tabId};
 }
 if(entry&&!entry.closed&&entry.tabId===null&&phase==='reader_create'){entry.late=true;entry.lateSince=Date.now();return null;}
 if(token&&(!entry||entry.tabId===null||entry.closed))App.readers.delete(token);
 return null;
};

/* Läsfönstret svarade inte i tid (Thunderbird var upptaget). Ingen flytt har
   startat, så mejlet får vänta och provas igen: 1, 2, 5 och 10 minuter. Först
   efter fyra försök i rad stoppas bevakningen som förut. Bara tidsgränser –
   andra fel stoppar direkt. Gäller bara den här sessionen. */
App.readerTimeouts=new Map();
App.READER_RETRY_MS=[60000,120000,300000,600000];
App.readerTimeoutDefer=(record,failure)=>{
 if(failure?.reason!=='timeout'||!['reader_identity','reader_body','reader_create'].includes(failure?.phase)||!record?.key)return false;
 /* 1.0.56: efter fyra försök stoppas inte längre bevakningen – en tidsgräns
    betyder att Thunderbird är upptaget, inte att något är fel. Ingen flytt har
    startat, så vi fortsätter vänta tio minuter i taget. */
 const count=(App.readerTimeouts.get(record.key)?.count||0)+1;
 const max=App.READER_RETRY_MS.length,wait=App.READER_RETRY_MS[Math.min(count,max)-1];
 App.readerTimeouts.set(record.key,{count,until:Date.now()+wait});
 App.log('debug',0,'fore flytt: lasfonstret svarade inte i tid ('+failure.phase+') - inget flyttat, forsok '+count+', nytt forsok om '+Math.round(wait/60000)+' min');
 return true;
};
App.beforeMove=async(message,record)=>{
 if(!App.engine?.enabled()||App.engine.config.dryRun)return false;
 for(const key of App.readerTimeouts.keys())if(!App.engine?.records?.has(key))App.readerTimeouts.delete(key);
 const retry=App.readerTimeouts.get(record.key);
 if(retry&&Date.now()<retry.until)return false;
 // Closed-window receipts are session-only. After a restart we verify/open the
 // source again; a saved flag alone never authorises a move.
 for(const key of App.beforeWindows.keys())if(!App.engine?.records?.has(key))App.beforeWindows.delete(key);
 const existing=App.beforeWindows.get(record.key);
 if(existing){
  if(!existing.closed)await App.windowStillOpen(existing.tabId);
  return existing.confirmed===true&&existing.closed===true;
 }
 /* Även mitt under ett svep: högst ett läsfönster åt gången, så inget regnar
    upp – men flyttarna behöver inte vänta tills ett långt svep är klart. */
 if(App.readerPauseState().paused||App.openingWindow||App.afterOpening>0||App.readerCreatePending())return false;
 for(const [id,info] of App.mailWindows)if(info.beforeKey&&await App.windowStillOpen(id))return false;
 App.openingWindow=true;
 try{
  const tab=await App.openSourceReader(message,record);
  if(tab?.deferred||tab?.waiting)return false;
  if(!tab){
   if(App.readerTimeoutDefer(record,App.readerFailure))return false;
   App.engine?.stop('window_error',{...App.readerFailure,called:false,source:record.source||'',target:record.target||'',ruleId:record.ruleId||''});return false;
  }
  App.readerTimeouts.delete(record.key);
  App.beforeWindows.set(record.key,{tabId:tab.id,confirmed:true,closed:!App.mailWindows.has(tab.id)});
  App.log('debug',0,'fore flytt: vantar tills mejlfonstret stangs');return false;
 }finally{App.openingWindow=false;}
};
/* ── Flytta först, visa sedan ──────────────────────────────────────────────
   Efter en bekräftad flytt visas mejlet i SortBros läsfönster, precis som
   Före-fönstret men i målmappen. Nästa mejl från en sådan regel flyttas först
   när fönstret är stängt. Går fönstret inte att öppna är flytten ändå klar:
   det skrivs i loggen, men bevakningen stoppas inte. */
App.afterOpening=0;
App.readAfterBusy=async()=>{
 if(App.afterOpening>0||App.openingWindow||App.readerPauseState().paused||App.readerCreatePending())return true;
 for(const [id,info] of App.mailWindows)if(info.readerToken&&await App.windowStillOpen(id))return true;
 return false;
};
App.readAfter=({targetFolderId='',sourceFolderId='',headerMessageId='',date=NaN}={})=>{
 App.afterOpening++;
 return (async()=>{
  if(!targetFolderId||!headerMessageId||!Number.isFinite(date))return null;
  let message=null;
  for(const delay of [0,300,700,1500,3000]){
   if(delay)await new Promise(r=>setTimeout(r,delay));
   const [target,source]=await Promise.all([App.folderMessage(targetFolderId,headerMessageId),sourceFolderId&&sourceFolderId!==targetFolderId?App.folderMessage(sourceFolderId,headerMessageId):{status:'none'}]);
   if(target.status==='one'&&source.status==='none'&&+new Date(target.message.date)===date){message=target.message;break;}
  }
  if(!message){App.log('error',0,'efter flytt: mejlet hittades inte i malmappen - inget lasfonster oppnades (flytten ar klar)');return null;}
  for(let i=0;i<120&&App.openingWindow;i++)await new Promise(r=>setTimeout(r,250));
  if(App.openingWindow)return null;
  App.openingWindow=true;
  try{
   const tab=await App.openSourceReader(message,{key:'after:'+headerMessageId},{after:true});
   if(tab?.deferred){App.log('debug',0,'efter flytt: lasfonster pausat - mejlet ar flyttat men visas inte');return null;}
   if(tab?.waiting)return tab;
   if(!tab){App.log('error',0,'efter flytt: lasfonstret kunde inte oppnas ('+(App.readerFailure?.phase||'-')+' '+(App.readerFailure?.reason||'-')+') - flytten ar klar');return null;}
   return tab;
  }finally{App.openingWindow=false;}
 })().finally(()=>{App.afterOpening--;App.kick();});
};
/* 1.0.76: en spärr hävdes – svep direkt (inte under viloperioden; autoSweep
   hoppar själv över då och svepvakten tar det när vilan är slut). */
App.afterHeal=count=>{
 App.log('debug',0,'sparrar havda: '+count+' - svep startas sa att mejl som vantat flyttas nu');
 setTimeout(()=>App.autoSweep().catch(()=>{}),1000);
};
/* 1.0.74: ett öppet mejl som ska flyttas. Egna flikar och fönster markeras och
   stängs; i en mejlflik släpps markeringen (fliken kan inte stängas). Svarar
   någon flik inte, eller syns mejlet inte i någon flik, görs ingenting och
   mejlet väntar som förut. Ingen gissning. */
App.releaseShown=async message=>{
 try{
  const tabs=await App.windowCall(B.tabs.query({}),3000);
  if(!Array.isArray(tabs)||!Number.isSafeInteger(message?.id))return null;
  const hits=[];
  for(const tab of tabs.filter(t=>['mail','messageDisplay'].includes(t?.type))){
   const raw=await App.windowCall(B.messageDisplay.getDisplayedMessages(tab.id),3000);
   const shown=Array.isArray(raw)?raw:Array.isArray(raw?.messages)?raw.messages:null;
   if(!shown)return null;
   if(shown.some(x=>x?.id===message.id))hits.push(tab);
  }
  if(!hits.length)return null;
  if(hits.some(t=>t.type==='mail')&&typeof B.mailTabs?.setSelectedMessages!=='function')return null;
  let location='tab';const what=[];
  for(const tab of hits){
   if(tab.type==='mail'){
    await App.windowCall(B.mailTabs.setSelectedMessages(tab.id,[]),3000);
    what.push('forhandsvisning');continue;
   }
   let win=null;try{win=await App.windowCall(B.windows.get(tab.windowId),2000);}catch{}
   const own=win?.type==='messageDisplay';if(own)location='window';
   try{await App.windowCall(B.tabs.update(tab.id,{active:true}),3000);}catch{}
   await App.windowCall(B.tabs.remove(tab.id),5000);
   what.push(own?'eget fonster':'meddelandeflik');
  }
  return {ok:true,location,what:what.join('+')};
 }catch{return null;}
};
/* 1.0.74: öppna mejlet igen i målmappen efter flytten – i ett eget fönster om
   det låg i ett sådant, annars i en ny flik. */
App.reopenShown=async({location='tab',targetFolderId='',sourceFolderId='',headerMessageId='',date=NaN}={})=>{
 if(!targetFolderId||!headerMessageId||!Number.isFinite(date))return null;
 let message=null;
 for(const delay of [0,300,700,1500,3000]){
  if(delay)await new Promise(r=>setTimeout(r,delay));
  const [target,source]=await Promise.all([App.folderMessage(targetFolderId,headerMessageId),sourceFolderId&&sourceFolderId!==targetFolderId?App.folderMessage(sourceFolderId,headerMessageId):{status:'none'}]);
  if(target.status==='one'&&source.status==='none'&&+new Date(target.message.date)===date){message=target.message;break;}
 }
 if(!message){App.log('error',0,'efter flytt: mejlet hittades inte i malmappen och kunde inte oppnas igen (flytten ar klar)');return null;}
 /* 1.0.81: Thunderbird behöver ibland en stund efter flytten. Ett andra försök
    görs efter 3 s innan det räknas som fel. */
 for(const delay of [0,App.reopenRetryMs]){
  if(delay){App.log('debug',0,'efter flytt: mejlet gick inte att oppna - provar igen om '+Math.round(delay/1000)+' s');await new Promise(r=>setTimeout(r,delay));}
  try{
   await App.windowCall(B.messageDisplay.open(location==='window'?{messageId:message.id,location:'window'}:{messageId:message.id,location:'tab',active:true}),8000);
   App.log('debug',0,'efter flytt: mejlet oppnades igen i malmappen ('+(location==='window'?'eget fonster':'ny flik')+')'+(delay?' vid andra forsoket':''));
   return message.id;
  }catch{}
 }
 App.log('error',0,'efter flytt: mejlet kunde inte oppnas igen (flytten ar klar)');return null;
};
App.reopenRetryMs=3000;App.verifyRetryMs=10000;
App.openUnread=async(id,ruleId,targetFolderId='',headerMessageId='',sourceFolderId='',date=NaN,fromSweep=false)=>{
 const rule=App.engine?.config.rules.find(r=>r.id===ruleId),action=rule?.unreadAction||'default';
 if(!rule||!targetFolderId||!sourceFolderId||sourceFolderId===targetFolderId||!headerMessageId||!Number.isFinite(date))return null;
 let message=null;
 /* 1.0.81: hinner Thunderbird inte bli klar får den en andra runda efter 10 s. */
 for(const delay of [0,300,700,1500,3000,'retry',0,1500,3000]){
  if(delay==='retry'){App.log('debug',0,'flyttmal kunde inte verifieras an - provar igen om '+Math.round(App.verifyRetryMs/1000)+' s');await new Promise(r=>setTimeout(r,App.verifyRetryMs));continue;}
  if(delay)await new Promise(r=>setTimeout(r,delay));
  const [target,source]=await Promise.all([App.folderMessage(targetFolderId,headerMessageId),App.folderMessage(sourceFolderId,headerMessageId)]);
  if(target.status==='one'&&source.status==='none'&&await App.messageReady(target.message.id,targetFolderId,headerMessageId,date)){message=target.message;break;}
 }
 if(!message){App.log('error',0,'flyttmal eller lasbart mejl kunde inte verifieras - inget fonster oppnades');return null;}
 const targetId=message.id;
 if(action==='read'){await B.messages.update(targetId,{read:true});return targetId;}
 /* Regler med "flytta först, visa sedan" visar mejlet i läsfönstret i stället. */
 const shouldOpen=rule.readAfterMove!==true&&C.shouldOpenWindow({action,fromSweep,pending:App.engine?.pending.size||0,sweeping:App.engine?.sweeping||0,openWindow:App.engine?.config.openWindow!==false});
 if(shouldOpen&&!App.openingWindow&&App.mailWindows.size<3){
  App.openingWindow=true;
  try{
  // Resolve again immediately before opening, never reuse the source ID or a
  // header-only global lookup. A copy left in source is not a completed move.
  const [target,source]=await Promise.all([App.folderMessage(targetFolderId,headerMessageId),App.folderMessage(sourceFolderId,headerMessageId)]);
  if(target.status!=='one'||source.status!=='none')return null;
  message=target.message;
  if(+new Date(message.date)!==date)return null;
  const proof=async()=>{const [dst,src]=await Promise.all([App.folderMessage(targetFolderId,headerMessageId),App.folderMessage(sourceFolderId,headerMessageId)]);return dst.status==='one'&&dst.message.id===message.id&&+new Date(dst.message.date)===date&&src.status==='none';};
  if(!await App.openVerifiedWindow(message,'',proof))return null;
  }finally{App.openingWindow=false;}
 }
 const firstId=message.id;
 App.keepUnread.set(firstId,Date.now()+30000);
 const restore=App.unreadRestorer(firstId,targetFolderId,headerMessageId,date);
 for(const delay of [250,1000,3000])setTimeout(()=>restore().catch(()=>{}),delay);
 return firstId;
};
/* Håller ett flyttat mejl oläst. Vid IMAP byter Thunderbird ofta mejlets id i
   målmappen när servern synkat klart; det gamla id:t slutar då gälla. Då letas
   mejlet upp igen via Message-ID i målmappen i stället för att ge ett fel. */
App.unreadRestorer=(firstId,targetFolderId,headerMessageId,date)=>{
 let currentId=firstId,reported=false;
 const same=m=>m&&m.folder?.id===targetFolderId&&m.headerMessageId===headerMessageId&&+new Date(m.date)===date;
 return async()=>{
  let current=null;
  try{current=await B.messages.get(currentId);}catch{current=null;}
  if(!same(current)){
   const found=await App.folderMessage(targetFolderId,headerMessageId);
   if(found.status!=='one'||!same(found.message)){
    if(!reported){reported=true;App.log('debug',0,'olast_aterstallning: mejlet hittades inte i malmappen just nu ('+found.status+') - flytten ar klar');}
    return false;
   }
   current=found.message;
   if(current.id!==currentId){
    App.keepUnread.delete(currentId);currentId=current.id;
    App.keepUnread.set(currentId,Date.now()+30000);
    setTimeout(()=>App.keepUnread.delete(currentId),30000);
   }
  }
  try{await B.messages.update(currentId,{read:false});App.resolveErrorKind('aterstall_olast');return true;}
  catch{if(!reported){reported=true;App.log('debug',0,'olast_aterstallning: kunde inte markera som olast - flytten ar klar');}return false;}
 };
};

App.onNewMail=async(folder,list)=>{
 await App.ready;if(![...(folder?.specialUse||[]),folder?.type].includes('inbox'))return;
 let page=list,all=[];
 for(;;){all.push(...(page?.messages||[]));if(!page?.id)break;page=await B.messages.continueList(page.id);}
 await App.engine.newInboxMessages(all);setTimeout(()=>App.kick(),800);
};
App.selected=async()=>{
 let id=App.mailTab;
 if(id!==null){try{const t=await B.tabs.get(id);if(t.type!=='mail')id=null;}catch{id=null;}}
 if(id===null){const tabs=await B.tabs.query({});const t=tabs.find(t=>t.type==='mail'&&t.active)||tabs.find(t=>t.type==='mail');id=t?.id;}
 if(id===undefined||id===null)throw new C.RuleError('no_selection');
 const list=await B.mailTabs.getSelectedMessages(id);
 if(list.id){await B.messages.abortList(list.id);throw new C.RuleError('one_message');}
 if(list.messages.length!==1)throw new C.RuleError('one_message');
 App.mailTab=id;return B.messages.get(list.messages[0].id);
};
App.snapshot=()=>{
 const e=App.engine;
 return {config:e.config,prefs:App.prefs,readerPause:App.readerPauseState(),stats:e.stats,queued:e.pending.size,blocked:e.blocked(),inflight:e.inflight.size,
   health:e.healthState?.()||{global:null,holds:[]},fault:e.fault,lastCheck:e.lastCheck,moveMode:e.config.moveMode,hourly:e.config.hourly,sweepMinutes:e.config.sweepMinutes,newInboxDirect:e.config.newInboxDirect,openWindow:e.config.openWindow,
   lastSweep:e.lastSweep||null,lastAutoSweep:App.lastAutoSweep,autoRestartAt:App.autoRestartAt(),storageProtected:App.storageProtected,healAt:App.nextHealAt(),lastHeal:App.lastHeal,display:e.displayState?.()||null,rest:e.restState?.()||null,ruleRun:e.ruleState?.()||null,nextAutoSweep:e.config.hourly?((App.lastAutoSweep||e.lastSweep||Date.now())+e.config.sweepMinutes*60000):null,
   enabledRules:e.config.rules.filter(r=>r.enabled).length,installType:App.selfInfo.installType,paths:App.paths,
   backups:App.backups.map((x,i)=>({index:i,time:x.time,count:x.config.rules.length})),
   /* Provkörning och inlärda förslag följer med i statusen så att gränssnittet
      kan visa dem utan ett extra anrop. */
   trials:(e.config.rules||[]).filter(r=>r.trialUntil>0).map(r=>({ruleId:r.id,name:r.name,left:C.trialDaysLeft(r),until:r.trialUntil,active:C.trialActive(r),count:e.trialCount?.(r.id)||0,target:r.target})),
   learn:{off:App.learned.off,suggestions:App.learnSuggestions()},
   lastBackupWeek:App.lastBackupWeek||'',logs:App.logs,
   /* Cachen: om den rensas automatiskt, när den senast rensades och vilken dag
      som räknas som gjord. Gränssnittet visar det under Inställningar. */
   cache:{on:e.config.autoClear!==false,at:App.lastCacheClear||0,day:App.lastCacheDay||''},
   /* 1.0.81: svepets förlopp, mejl som väntar för att de är öppna, årsräknaren. */
   sweepProgress:e.sweepProgress?{rule:e.sweepProgress.rule,rules:e.sweepProgress.rules,ruleName:e.sweepProgress.ruleName,folder:e.sweepProgress.folder,folders:e.sweepProgress.folders,cancelling:e.sweepCancel===true}:null,
   shown:e.shownState?.()||[],yearMoved:App.yearMoved?App.cleanYearMoved(App.yearMoved):null,oldErrors:(App.oldErrors||[]).length};
};
App.mutate=fn=>{
 const p=App.editChain.then(async()=>{
  const e=App.engine;e.hold=true;e.epoch++;App.changed();
  try{return await fn();}finally{e.hold=false;App.changed();}
 });App.editChain=p.catch(()=>{});return p;
};
/* ── Uppdateringsskydd ───────────────────────────────────────────────────
   Regler, inställningar, inlärda förslag och kö ligger i Thunderbirds lagring
   och följer med vid en uppdatering – XPI-filen byts, lagringen rörs inte.
   Här skyddas de också mot den nya versionen själv:
   – vid versionsbyte sparas en orörd kopia (de tre senaste versionsbytena),
   – kan den nya versionen inte läsa reglerna låses lagringen för skrivning tills
     du själv importerar eller återställer en kopia. */
App.storageProtected=false;App.protectReason='';
App.protectStorage=reason=>{
 if(App.storageProtected)return;
 App.storageProtected=true;App.protectReason=String(reason||'');
 /* Under starten är loggen inte inläst än; då skrivs raden när den är det. */
 if(App.engine)App.protectLog();
};
App.protectLog=()=>{try{App.log('error',0,'uppdateringsskydd: sparade regler lamnas orörda ('+App.protectReason+') - importera eller aterstall en kopia for att fortsatta');}catch{}};
App.snapshotBeforeUpdate=async data=>{
 const version=String(B.runtime.getManifest?.()?.version||'');
 if(!version||data.appVersion===version)return '';
 const from=typeof data.appVersion==='string'?data.appVersion:'okand';
 const keep=['config','prefs','learned','trial','backups'];
 const has=keep.some(k=>data[k]!==undefined);
 const old=Array.isArray(data.updateSnapshots)?data.updateSnapshots.filter(x=>x&&typeof x==='object').slice(0,2):[];
 const next={};
 if(has){
  const snap={from,to:version,at:new Date().toISOString()};
  for(const k of keep)if(data[k]!==undefined)snap[k]=structuredClone(data[k]);
  next.updateSnapshots=[snap,...old];
 }
 next.appVersion=version;
 await B.storage.local.set(next);
 if(has){
  const n=Array.isArray(data.config?.rules)?data.config.rules.length:0;
  return 'uppdatering '+from+' till '+version+': kopia sparad, regler och installningar orörda ('+n+' regler)';
 }
 return '';
};
App.save=async(next,{backup=false,discard=false,replaceStored=false}={})=>{
 /* Kunde de sparade reglerna inte läsas av den här versionen ligger de kvar
    orörda. Bara ett uttryckligt val (importera eller återställ en kopia) får
    ersätta dem – aldrig en vanlig sparning med tomma standardinställningar. */
 if(App.storageProtected&&!replaceStored)throw new C.RuleError('storage_protected');
 const e=App.engine;next=C.config(next);
 if(discard)await e.clearPending();
 const backups=backup?[{time:new Date().toISOString(),config:structuredClone(e.config)},...App.backups].slice(0,5):App.backups;
 await App.write(()=>B.storage.local.set({config:next,backups,work:e.recordList()}));
 e.config=next;e.epoch++;e.invalidateFolders();for(const j of e.pending.values())j.hiddenSince=null;
 if(typeof App.syncLinkMenu==='function')App.syncLinkMenu();
 if(replaceStored&&App.storageProtected){App.storageProtected=false;App.protectReason='';App.log('debug',0,'uppdateringsskydd havt: nya regler sparades efter ditt val');}
 App.backups=backups;App.changed();
};
App.checkRevision=rev=>{if(rev!==App.engine.config.revision)throw new C.RuleError('stale_config');};
App.checkRules=async rules=>{for(const r of rules){await App.engine.validateRuleFolders(r);for(const b of r.branches||[])await App.engine.validateRuleFolders({...r,target:b.target});}};
App.extractImportedRules=(backup,currentFolders=[],existingRules=[])=>{
 let rawRules=null;
 if(Array.isArray(backup))rawRules=backup;
 else if(backup&&typeof backup==='object'){
  if(backup.format!==undefined&&!['lasfilter-rules','sortbro-rules'].includes(backup.format))throw new C.RuleError('bad_schema');
  if(backup.version!==undefined&&backup.version!==1)throw new C.RuleError('bad_schema');
  if(Array.isArray(backup.rules))rawRules=backup.rules;
  else if(Array.isArray(backup.config?.rules))rawRules=backup.config.rules;
  else if(Array.isArray(backup.conditions))rawRules=[backup];
 }
 if(!Array.isArray(rawRules))throw new C.RuleError('bad_schema');
 const folderById=new Map(currentFolders.map(f=>[f.id,f]));
 const hintById=new Map((Array.isArray(backup?.folders)?backup.folders:[]).filter(f=>f&&f.id).map(f=>[f.id,f]));
 const resolveFolderId=id=>{
  if(typeof id!=='string'||!id.trim())return id;
  if(!currentFolders.length||folderById.has(id))return id;
  const hint=hintById.get(id);
  const unique=rows=>rows.length===1?rows[0].id:id;
  if(hint){
   const byLabel=hint.label?currentFolders.filter(f=>C.norm(f.label)===C.norm(hint.label)):[];
   if(byLabel.length)return unique(byLabel);
   const byAccount=hint.name&&hint.accountName?currentFolders.filter(f=>C.norm(f.name)===C.norm(hint.name)&&C.norm(f.accountName)===C.norm(hint.accountName)):[];
   if(byAccount.length)return unique(byAccount);
   const byName=hint.name?currentFolders.filter(f=>C.norm(f.name)===C.norm(hint.name)):[];
   if(byName.length)return unique(byName);
  }
  let tail=id.split('/').pop()||'';try{tail=decodeURIComponent(tail);}catch{}
  tail=C.norm(tail).trim();
  if(tail){
   const byTail=currentFolders.filter(f=>C.norm(f.name)===tail||C.norm(f.label)===C.norm(id));
   if(byTail.length)return unique(byTail);
  }
  return id;
 };
 const usedIds=new Set(existingRules.map(r=>r.id));
 return rawRules.map((raw,idx)=>{
  if(!raw||typeof raw!=='object')throw new C.RuleError('bad_rule');
  let id=typeof raw.id==='string'&&/^[a-zA-Z0-9_-]+$/.test(raw.id.trim())?raw.id.trim().slice(0,80):'rule-'+Date.now()+'-'+(idx+1);
  while(usedIds.has(id))id=(id.slice(0,70)+'-'+(idx+1)+'-'+Math.random().toString(36).slice(2,6));
  usedIds.add(id);
  const scope=raw.scope==='account'?'account':'folder';
  let source=resolveFolderId(raw.source||'');
  let target=resolveFolderId(raw.target||'');
  let sourceAccount=typeof raw.sourceAccount==='string'?raw.sourceAccount.trim():'';
  if(scope==='account'){
   if(raw.sourceAccounts!==undefined){
    const checked=C.validateRule({...raw,id,source:source||raw.source,target});
    sourceAccount=checked.sourceAccount;
    if(currentFolders.length&&C.accountIds(checked).some(id=>!currentFolders.some(f=>f.accountId===id)))throw new C.RuleError('unsafe_folder');
   }
   if(raw.sourceAccounts===undefined&&currentFolders.length&&!currentFolders.some(f=>f.accountId===sourceAccount)){
    const tFolder=folderById.get(target)||currentFolders[0];
    if(tFolder)sourceAccount=tFolder.accountId;
   }
   if(!source||!folderById.has(source)){
    const accFolder=currentFolders.find(f=>f.accountId===sourceAccount&&f.id!==target)||currentFolders.find(f=>f.accountId===sourceAccount)||currentFolders[0];
    if(accFolder&&!source)source=accFolder.id;
   }
  }
  const branches=(Array.isArray(raw.branches)?raw.branches:[]).map(b=>b&&typeof b==='object'?{...b,target:resolveFolderId(b.target||'')}:b);
  return {...raw,id,scope,source,sourceAccount,target,match:raw.match||'all',enabled:raw.enabled!==false,readFilter:raw.readFilter||'default',unreadAction:raw.unreadAction||'default',branches};
 });
};
App.handle=async msg=>{
 await App.ready;
 if(!msg||typeof msg.type!=='string')throw new C.RuleError('bad_request');
 const e=App.engine;
 switch(msg.type){
  case 'status':return App.snapshot();
  case 'setReaderPause':await App.setReaderPause(msg.mode);return App.snapshot();
  case 'folders':return App.folderList();
  case 'createFolder':return App.createFolder(msg.parentId,msg.name,msg.accountId);
  case 'inboxHints':return App.inboxHints(msg);
  case 'quickPreview':return App.quickPreview(msg);
  case 'filterExport':return App.filterExport(msg);
  case 'importConditions':return App.mutate(async()=>{
   App.checkRevision(msg.revision);
   return App.importConditions(msg);
  });
  case 'addSenderToRule':return App.mutate(async()=>{
   App.checkRevision(msg.revision);
   const rule=e.config.rules.find(r=>r.id===msg.ruleId);if(!rule)throw new C.RuleError('bad_id');
   const plan=C.addSenderCondition(rule,msg.email,msg.wholeDomain===true);
   if(plan.duplicate)return {duplicate:true,ruleId:rule.id,snapshot:App.snapshot()};
   await App.checkRules([plan.rule]);
   const rules=e.config.rules.map(r=>r.id===rule.id?plan.rule:r);
   await App.save({...e.config,rules,revision:e.config.revision+1,rulesVersion:e.config.rulesVersion+1},{backup:true,discard:true});
   App.log('rules_saved',rules.length);App.scheduleAutoBackup();
   return {duplicate:false,ruleId:rule.id,snapshot:App.snapshot()};
  });
  case 'quickRule':return App.mutate(async()=>{
   App.checkRevision(msg.revision);
   return App.quickRule(msg);
  });
  case 'pendingPrefill':return App.prefill;
  case 'prefillConsumed':{if(App.prefill?.token===msg.token)App.prefill=null;return true;}
  case 'selected':{
   const m=await App.selected();return {author:m.author,subject:m.subject,read:m.read,source:m.folder?.id,sourceAccount:m.folder?.accountId||'',email:C.email(m.author),domain:C.email(m.author).split('@')[1]||''};
  }
  case 'testRule':{
   const r=C.validateRule(msg.rule),m=await App.selected();const matches=C.match(r,m,true,true);
   let reason='no_match';
   if(matches){
    const rf=r.readFilter||'default';
    const allowUnread=rf==='both'||rf==='unread'||(rf==='default'&&e.config.moveMode==='direct');
    const onlyUnread=rf==='unread';
    reason=!r.enabled?'disabled':(onlyUnread&&m.read===true)?'already_read':(!allowUnread&&m.read!==true)?'unread':(!allowUnread&&(await e.displayed()).has(m.id))?'displayed':'eligible';
    await e.validateRuleFolders(r);
   }
   App.log('simulated',1);return {matches,reason,conditions:C.explainRule(r,m).conditions.map(c=>c.ok),paused:e.config.paused===true,dryRun:e.config.dryRun===true,trial:C.trialActive(r),fault:!!e.fault,read:m.read,subject:m.subject,author:m.author,target:C.targetFor(r,m),ruleName:r.name,outsideSource:!!(matches&&(r.scope==='account'?!C.accountIds(r).includes(m.folder?.accountId):m.folder?.id!==r.source))};
  }
  case 'catchUp':{
   if(msg.revision!==undefined)App.checkRevision(msg.revision);
   const r=await App.engine.catchUp(msg.ruleId);
   for(const j of App.engine.pending.values())if(j.hiddenSince===null)j.hiddenSince=Date.now()-2500;
   App.kick();
   await Promise.race([App.engine.tick().catch(()=>{}),new Promise(res=>setTimeout(res,350))]);
   App.invalidateScan();
   return r;
  }
  /* Manuell cache-rensning. Auto-rensningen kan stängas av; den här knappen
     fungerar ändå, det är användarens eget val. */
  case 'clearCache':{
   const result=App.clearCaches({manual:true});
   return {result,status:App.snapshot()};
  }
  case 'sweepNow':{
   const r=await App.runAllRules(true);
   App.invalidateScan();
   return r;
  }
  /* "Varför ligger det här mejlet här?" – ett omvänt uppslag för markat mejl,
     eller för ett mejl som skickats in från demot. Svarar med allt gränssnittet
     behöver: vilken regel som vinner, vart den skickar mejlet och vad som stoppar. */
  case 'whyHere':{
   const e=App.engine;
   const message=msg.message&&typeof msg.message==='object'?msg.message:await App.selected();
   let displayed=false;
   try{displayed=(await e.displayed()).has(message.id);}catch{}
   const queueContains=!!e.pending?.has?.(message.id);
   const key=C.fingerprint(message);
   /* Tål att motorn är på väg upp: då finns varken kön eller journalen ännu. */
   const recordsContains=!!(key&&((e.records?.has?.(key))||(e.done?.has?.(key))));
   const result=C.whyHere(e.config.rules,message,{moveMode:e.config.moveMode,displayed,queueContains,recordsContains});
   /* Mappnamnen behövs för att kunna skriva "skulle flyttas till Fakturor" i klartext. */
   const folders=await App.folderList().catch(()=>[]);
   const nameOf=id=>folders.find(f=>f.id===id)?.label||'';
   return {...result,message:{id:message.id,author:message.author||'',subject:message.subject||'',read:message.read===true,folderId:message.folder?.id||'',folderName:nameOf(message.folder?.id||'')},
    winnerName:nameOf(result.winnerTarget),folderNames:folders.map(f=>({id:f.id,label:f.label}))};
  }
  case 'diagnose':{
   const rule=C.validateRule(msg.rule);
   return App.engine.diagnose(rule);
  }
  case 'setOptions':return App.mutate(async()=>{
   App.checkRevision(msg.revision);
   if(!['read','direct'].includes(msg.moveMode)||typeof msg.hourly!=='boolean'||!Number.isInteger(msg.sweepMinutes)||msg.sweepMinutes<15||msg.sweepMinutes>1440||msg.sweepMinutes%15||typeof msg.newInboxDirect!=='boolean'||typeof msg.openWindow!=='boolean'||typeof msg.verbose!=='boolean'||typeof msg.fileLog!=='boolean'||typeof msg.autoBackup!=='boolean'||typeof msg.autoClear!=='boolean')throw new C.RuleError('bad_schema');
   /* Väntetiden innan nästa regel tas (1.0.60). Saknas den behålls den gamla. */
   const ruleWaitMinutes=msg.ruleWaitMinutes===undefined?(e.config.ruleWaitMinutes||1):msg.ruleWaitMinutes;
   /* Öppet mejl stängs och öppnas igen (1.0.74). Saknas fältet behålls det gamla. */
   const reopenShown=msg.reopenShown===undefined?e.config.reopenShown!==false:msg.reopenShown;
   if(typeof reopenShown!=='boolean')throw new C.RuleError('bad_schema');
   if(!C.RULE_WAIT_MINUTES.includes(ruleWaitMinutes))throw new C.RuleError('bad_schema');
   /* Viloperiod (1.0.64). Saknade fält behåller det gamla värdet. */
   const rest={};for(const k of Object.keys(C.REST_DEFAULT))rest[k]=msg[k]===undefined?(e.config[k]??C.REST_DEFAULT[k]):msg[k];
   if(!C.validRest(rest))throw new C.RuleError('bad_schema');
   const modeChanged=msg.moveMode!==e.config.moveMode;
   const verboseChanged=msg.verbose!==e.config.verbose;
   const backupChanged=msg.autoBackup!==e.config.autoBackup;
   await App.save({...e.config,moveMode:msg.moveMode,hourly:msg.hourly,sweepMinutes:msg.sweepMinutes,newInboxDirect:msg.newInboxDirect,openWindow:msg.openWindow,verbose:msg.verbose,fileLog:msg.fileLog,autoBackup:msg.autoBackup,autoClear:msg.autoClear,reopenShown,ruleWaitMinutes,...rest,revision:e.config.revision+1,rulesVersion:e.config.rulesVersion+(modeChanged?1:0)},{discard:modeChanged});
   App.scheduleSweep();
   if(backupChanged&&msg.autoBackup)App.scheduleAutoBackup();
   if(msg.verbose&&verboseChanged)App.log('debug',0,'detaljlogg aktiverad: svep, trafik och avvisningar visas utan mejlinnehall');
   App.log('settings_saved');return App.snapshot();
  });
  case 'queueSelected':{
   if(!e.enabled())throw new C.RuleError('paused');
   const m=await App.selected();
   const rule=e.firstMatchingRule(m,{allowUnread:true});
   if(!rule){
    if(C.firstMatch(e.config.rules,m))throw new C.RuleError(m.read?'already_read':'unread');
    throw new C.RuleError('no_match');
   }
   const direct=e.ruleDirect(rule,m.read!==true);
   const queued=await e.enqueue(m,{rule,target:C.targetFor(rule,m),allowUnread:m.read!==true,notify:direct&&m.read!==true});
   App.invalidateScan();
   return {queued};
  }
  case 'saveRules':return App.mutate(async()=>{
   App.checkRevision(msg.revision);const rules=C.validateRules(msg.rules);await App.checkRules(rules);
   await App.save({...e.config,rules,revision:e.config.revision+1,rulesVersion:e.config.rulesVersion+1},{backup:true,discard:true});
   /* Borttagen regel eller avslutad provkörning: räkningen ska inte ligga kvar
      och spöka om samma regel börjar provköras igen. */
   let trialDropped=false;
   for(const ruleId of [...(e.trialKeys?.keys?.()||[])]){
    const rule=rules.find(r=>r.id===ruleId);
    if(!rule||!rule.trialUntil){e.clearTrial(ruleId);trialDropped=true;}
   }
   if(trialDropped)await App.write(()=>B.storage.local.set({trial:e.trialList()})).catch(()=>{});
   App.log('rules_saved',rules.length);App.scheduleAutoBackup();return App.snapshot();
  });
  case 'setMode':return App.mutate(async()=>{
   App.checkRevision(msg.revision);
   if(typeof msg.paused!=='boolean'||typeof msg.dryRun!=='boolean')throw new C.RuleError('bad_request');
   // Pausing/resuming is never consent to discard an uncertain move.
   const changing=msg.dryRun!==e.config.dryRun;
   await App.save({...e.config,paused:msg.paused,dryRun:msg.dryRun,revision:e.config.revision+1,rulesVersion:e.config.rulesVersion+(changing?1:0)},{discard:changing});
   App.log('settings_saved');if(e.pending.size)App.kick();return App.snapshot();
  });
  case 'export':{
   const folderHints=(await App.folderList().catch(()=>[])).map(f=>({id:f.id,accountId:f.accountId,accountName:f.accountName,name:f.name,label:f.label}));
   return {format:'lasfilter-rules',app:'SortBro',version:1,exported:new Date().toISOString(),rules:e.config.rules,folders:folderHints};
  }
  case 'exportErrorLog':return App.errorLogText();
  case 'exportTextLog':return App.technicalLogText();
  case 'reportUiError':{
   /* Bara kända felkoder. Aldrig exception.message/stack eller mejlinnehåll. */
   const codes=['storage_error','display_error','move_error','sweep_error','uncertain_move','internal_error','invalid_storage','javascript_error','unhandled_rejection'];
   const code=codes.includes(msg.code)?msg.code:'internal_error';
   App.log('error',0,'ui: '+code);return {ok:true};
  }
  case 'exportLog':return {format:'lasfilter-technical-log',version:1,events:C.cleanLogs(App.logs)};
  /* Flik som inte svarar på visningsfrågan (1.0.60): gå till den eller stäng
     den. Bara flikar som motorn själv har sett hänga får styras härifrån. */
  case 'focusStuckTab':{
   const tab=App.engine.displayStuckTabs?.get(msg.tabId);
   if(!tab)throw new C.RuleError('bad_request');
   try{await App.windowCall(B.tabs.update(tab.id,{active:true}),3000);}catch{}
   try{App.raiseReader(tab.windowId);}catch{}
   App.log('debug',0,'visningskontroll: anvandaren gick till flik '+tab.id);
   return App.snapshot();
  }
  case 'closeStuckTab':return App.write(async()=>{
   const tab=App.engine.displayStuckTabs?.get(msg.tabId);
   if(!tab||msg.confirmed!==true||!App.engine.tabClosable(tab))throw new C.RuleError('bad_request');
   /* 1.0.79: Thunderbird som inte hinner stänga fliken (t.ex. mitt i ett stort
      svep) är inget fel i bevakningen. Förr stoppade det hela motorn med
      internal_error. Nu får användaren ett lugnt besked och kan försöka igen. */
   try{await App.windowCall(B.tabs.remove(tab.id),5000);}
   catch{App.log('debug',0,'visningskontroll: flik '+tab.id+' gick inte att stanga nu (Thunderbird svarade inte) - bevakningen fortsatter');throw new C.RuleError('tab_busy');}
   App.engine.displayStuckTabs.delete(tab.id);
   App.log('debug',0,'visningskontroll: anvandaren stangde flik '+tab.id+' ('+App.engine.tabLabel(tab)+')');
   App.engine.retryDisplay();App.kick();return App.snapshot();
  });
  /* 1.0.77: lås upp en spärrad mapp/ett konto, eller alla. Kräver bekräftelse. */
  case 'unlockHold':return App.write(async()=>{
   if(msg.confirmed!==true||!(msg.all===true||typeof msg.key==='string'))throw new C.RuleError('bad_request');
   const n=await App.engine.unlockHolds(msg.all===true?'all':[msg.key]);
   App.afterHeal(n);return App.snapshot();
  });
  /* 1.0.81: avbryt ett pågående svep. Bevakningen och kön fortsätter. */
  case 'cancelSweep':{
   if(!App.engine.cancelSweep())throw new C.RuleError('bad_request');
   return App.snapshot();
  }
  /* 1.0.81: gå till fliken där ett väntande mejl är öppet. */
  case 'focusShownMail':{
   const item=(App.engine.shownState?.(0)||[]).find(x=>x.id===msg.jobId);
   if(!item||!Number.isSafeInteger(item.tabId))throw new C.RuleError('bad_request');
   try{await App.windowCall(B.tabs.update(item.tabId,{active:true}),3000);}catch{throw new C.RuleError('tab_busy');}
   App.log('debug',0,'oppet mejl: anvandaren gick till flik '+item.tabId+' (jobb '+item.id+')');
   return App.snapshot();
  }
  case 'exportReport':return App.reportText();
  case 'exportAllLogs':return App.allLogsText();
  case 'retryDisplay':return App.write(async()=>{
   App.engine.retryDisplay();App.kick();return App.snapshot();
  });
  case 'clearErrors':return App.mutate(async()=>{
   if(msg.confirmed!==true)throw new C.RuleError('bad_request');
   /* Endast åtgärdade fel får rensas. En aktiv spärr eller ett pågående jobb
      betyder att felet inte är utrett ännu. */
   if(e.fault||e.failure||(e.pending?.size||0)||(e.inflight?.size||0)||(e.sweeping||0)||e.blocked()||(e.healthState?.().holds?.length||0))throw new C.RuleError('bad_request');
   const removed=App.errorLogs.length;
   App.errorLogs=[];
   App.logs=App.logs.filter(x=>x.event!=='error'&&x.event!=='queue_full');
   await App.write(()=>B.storage.local.set({logs:App.logs,errorLogs:App.errorLogs}));
   App.log('debug',0,'atgardade fel rensades ur loggen: '+removed);
   return App.snapshot();
  });
  case 'backupNow':return App.autoBackup({force:true});
  case 'import':return App.mutate(async()=>{
   App.checkRevision(msg.revision);
   const currentFolders=await App.folderList().catch(()=>[]);
   const baseRules=msg.merge===true?e.config.rules:[];
   const normalized=App.extractImportedRules(msg.backup,currentFolders,baseRules);
   const combined=msg.merge===true?[...baseRules,...normalized]:normalized;
   const rules=C.validateRules(combined);await App.checkRules(rules);
   const pauseOnImport=!msg.keepMode;
   await App.save({...e.config,rules,paused:pauseOnImport?true:e.config.paused,dryRun:pauseOnImport?true:e.config.dryRun,revision:e.config.revision+1,rulesVersion:e.config.rulesVersion+1},{backup:true,discard:true,replaceStored:true});
   App.log('rules_saved',rules.length);return App.snapshot();
  });
  case 'restoreBackup':return App.mutate(async()=>{
   App.checkRevision(msg.revision);const backup=App.backups[msg.index];if(!backup)throw new C.RuleError('bad_request');
   const rules=C.validateRules(backup.config.rules);await App.checkRules(rules);
   await App.save({...e.config,rules,paused:true,dryRun:true,revision:e.config.revision+1,rulesVersion:e.config.rulesVersion+1},{backup:true,discard:true,replaceStored:true});
   App.log('backup_restored',rules.length);return App.snapshot();
  });
  case 'clearBlocked':return App.mutate(async()=>{if(msg.confirmed!==true)throw new C.RuleError('bad_request');await e.clearBlocked();await App.save({...e.config,paused:false,revision:e.config.revision+1});App.log('settings_saved');return App.snapshot();});
  case 'prefs':return App.write(async()=>{
   const p=msg.prefs||{},next={...App.prefs};
   if(['system','light','dark'].includes(p.theme))next.theme=p.theme;
   if(Number.isInteger(p.fontSize)&&p.fontSize>=12&&p.fontSize<=24)next.fontSize=p.fontSize;
   if(['compact','comfortable','airy'].includes(p.density))next.density=p.density;
   if(['normal','roomy'].includes(p.lineSpacing))next.lineSpacing=p.lineSpacing;
   if(typeof p.introCollapsed==='boolean')next.introCollapsed=p.introCollapsed;
   if(typeof p.lastRule==='string'&&p.lastRule.length<=80)next.lastRule=p.lastRule;
   if(typeof p.lastTarget==='string'&&p.lastTarget.length<=80)next.lastTarget=p.lastTarget;
   if(['sv','en'].includes(p.lang))next.lang=p.lang;
   if(['auto',...SEASONS].includes(p.season))next.season=p.season;
   if(p.filterUris&&typeof p.filterUris==='object'&&!Array.isArray(p.filterUris)){
    const clean={};
    for(const [k,v] of Object.entries(p.filterUris).slice(0,10))if(typeof k==='string'&&k.length>=1&&k.length<=64&&typeof v==='string'&&v.length<=240)clean[k]=v;
    next.filterUris=clean;
   }
   await B.storage.local.set({prefs:next});App.prefs=next;App.applySeasonIcon();App.syncMenu();return next;
  });
  /* Provkörning är slut: aktivera, förläng en vecka eller stäng av regeln. */
  case 'trialResolve':return App.mutate(async()=>{
   const ruleId=String(msg.ruleId||'');
   const action=['activate','extend','off'].includes(msg.action)?msg.action:'';
   if(!action)throw new C.RuleError('bad_request');
   const r=e.config.rules.find(x=>x.id===ruleId);
   if(!r)throw new C.RuleError('bad_id');
   const next={...r,trialUntil:action==='extend'?Date.now()+C.LIMITS.trialDays*86400000:0,enabled:action!=='off'};
   const rules=e.config.rules.map(x=>x.id===ruleId?next:x);
   await App.save({...e.config,rules,revision:e.config.revision+1,rulesVersion:e.config.rulesVersion+1},{backup:true,discard:true});
   e.clearTrial(ruleId);
   await App.write(()=>B.storage.local.set({trial:e.trialList()})).catch(()=>{});
   App.log('settings_saved');
   App.log('debug',0,'provkorning '+action+': '+r.name);
   return {rule:next,snapshot:App.snapshot()};
  });
  case 'learnCreate':return App.mutate(()=>App.learnCreate(String(msg.key||'')));
  case 'learnSnooze':{
   const key=String(msg.key||'');
   const entry=App.learned.entries.find(x=>App.learnKey(x)===key);
   if(!entry)throw new C.RuleError('bad_id');
   App.learned.snooze[key]={at:Date.now(),count:entry.count};
   await App.saveLearned();App.changed();
   return App.snapshot();
  }
  /* Samma väg som knappen i förslagsraden, men styrd från Inställningar. */
  case 'learnToggle':{
   const off=msg.off===true;
   App.learned={off,entries:off?[]:App.learned.entries,snooze:off?{}:App.learned.snooze};
   await App.saveLearned();App.changed();
   App.log('settings_saved');
   return App.snapshot();
  }
  case 'learnOff':{
   App.learned={off:true,entries:[],snooze:{}};
   await App.saveLearned();App.changed();
   App.log('settings_saved');
   return App.snapshot();
  }
  default:throw new C.RuleError('bad_request');
 }
};
App.open=async tab=>{
 await App.ready;await App.captureTab(tab);
 if(App.uiTab!==null){try{await B.tabs.update(App.uiTab,{active:true});return;}catch{App.uiTab=null;}}
 const created=await B.tabs.create({url:B.runtime.getURL('ui.html')});App.uiTab=created.id;
};
App.ready=(async()=>{
 const data=await B.storage.local.get(['config','work','health','logs','errorLogs','backups','prefs','sweepAt','backupWeek','cacheDay','trial','learned','beforeReaderMigration','readerPauseUntil','lastArchivedDay','appVersion','updateSnapshots','healthReportDay','lastHealthReport','oldErrors','yearMoved']);
 /* Uppdateringsskydd: före allt annat sparas en orörd kopia av det som låg
    lagrat när versionen byttes. Inget i lagringen skrivs över av en uppdatering. */
 const updateNote=await App.snapshotBeforeUpdate(data).catch(()=>'');
 /* Vilken vecka som senast fick en daterad kopia – avgör om nästa körning ska skriva en. */
 if(typeof data.backupWeek==='string'&&/^\d{4}-W\d{2}$/.test(data.backupWeek))App.lastBackupWeek=data.backupWeek;
 if(typeof data.cacheDay==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(data.cacheDay))App.lastCacheDay=data.cacheDay;
 if(typeof data.healthReportDay==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(data.healthReportDay))App.healthReportDay=data.healthReportDay;
 if(typeof data.lastHealthReport==='string')App.lastHealthReport=data.lastHealthReport.slice(0,500);
 if(Array.isArray(data.oldErrors))App.oldErrors=C.cleanLogs(data.oldErrors).slice(-200);
 App.yearMoved=App.cleanYearMoved(data.yearMoved,Date.now());
 if(typeof data.lastArchivedDay==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(data.lastArchivedDay))App.lastArchivedDay=data.lastArchivedDay;
 let cfg=C.defaults(),fault='';
 try{App.readerPauseUntil=C.readerPauseState(data.readerPauseUntil===undefined?0:data.readerPauseUntil,Date.now()).until;App.readerPauseWasActive=App.readerPauseState().paused;}catch{App.readerPauseUntil=-1;fault='invalid_storage';}
 try{if(data.config!==undefined)cfg=C.config(data.config);}catch{fault='invalid_storage';App.protectStorage('config_unreadable');}
 // The requested correction is applied once to existing window rules. Later
 // explicit timing choices remain untouched; no weekly backup is triggered here.
 if(!fault&&data.beforeReaderMigration!==1){
  const rules=cfg.rules.map(r=>(r.unreadAction==='window'||(r.unreadAction==='default'&&cfg.openWindow!==false))?{...r,openTiming:'before'}:r);
  const changed=rules.some((r,i)=>r.openTiming!==cfg.rules[i].openTiming);
  const next=changed?{...cfg,rules,revision:cfg.revision+1,rulesVersion:cfg.rulesVersion+1}:cfg;
  try{await B.storage.local.set({config:next,beforeReaderMigration:1});cfg=next;}catch{fault='storage_error';}
 }
 App.logs=C.cleanLogs(data.logs);App.errorLogs=C.cleanErrorLogs(Array.isArray(data.errorLogs)?data.errorLogs:data.logs);App.backups=[];
 for(const b of (Array.isArray(data.backups)?data.backups:[]).slice(0,5)){try{App.backups.push({time:b.time,config:C.config(b.config)});}catch{}}
 const p=data.prefs||{};
 if(['system','light','dark'].includes(p.theme))App.prefs.theme=p.theme;
 if(Number.isInteger(p.fontSize)&&p.fontSize>=12&&p.fontSize<=24)App.prefs.fontSize=p.fontSize;
 if(['compact','comfortable','airy'].includes(p.density))App.prefs.density=p.density;
 if(['normal','roomy'].includes(p.lineSpacing))App.prefs.lineSpacing=p.lineSpacing;
 if(typeof p.introCollapsed==='boolean')App.prefs.introCollapsed=p.introCollapsed;
 if(typeof p.lastRule==='string'&&p.lastRule.length<=80)App.prefs.lastRule=p.lastRule;
 if(typeof p.lastTarget==='string'&&p.lastTarget.length<=80)App.prefs.lastTarget=p.lastTarget;
 if(['sv','en'].includes(p.lang))App.prefs.lang=p.lang;
 if(['auto',...SEASONS].includes(p.season))App.prefs.season=p.season;
 App.applySeasonIcon();
 App.engine=new LasEngine(B,cfg,{persist:App.persistWork,persistHealth:App.persistHealth,log:App.log,change:App.changed,kick:App.kick,debug:t=>{if(App.engine.config.verbose||App.engine.config.fileLog)App.log('debug',0,t);},displayOk:()=>App.resolveErrorKind('display_error'),
  notify:App.openUnread,beforeMove:App.beforeMove,readAfter:App.readAfter,afterBusy:App.readAfterBusy,windowOpen:App.windowOpen,releaseShown:App.releaseShown,reopenShown:App.reopenShown,healed:App.afterHeal,ruleDone:App.recordSweep});
 try{App.engine.restoreHealth?.(data.health);}catch{fault='invalid_storage';}
 App.engine.trialRestore?.(data.trial);
 App.learned=App.cleanLearned(data.learned);
 if(fault){App.engine.stop(fault,{phase:'restore_attempted',called:null,reason:'invalid_storage'});App.engine.fault=fault;App.log('error',0,'start_lagring_kunde_inte_lasas code='+fault);}
 // Preserve uncertain work even if configuration or failure metadata is corrupt.
 await App.engine.restore(data.work);
 await App.readTbVersion();
 await App.readSelfInfo();
 /* Senaste svepet från förra gången, så att starten vet om det är dags att ta igen något. */
 const savedSweep=Number(data.sweepAt);
 if(Number.isFinite(savedSweep)&&savedSweep>0){App.lastAutoSweep=savedSweep;if(!App.engine.lastSweep)App.engine.lastSweep=savedSweep;}
 App.log('start');
 if(updateNote)App.log('debug',0,updateNote);
 if(App.storageProtected)App.protectLog();
 /* En visningsspärr från en äldre version är inte längre ett stopp. Rensa den
    innan felloggen städas, så att uppdateringen inte visar en falsk "STOPPAD". */
 App.clearLegacyDisplayFault();
 /* Historiska fel som hör till en redan rättad version ska inte ligga kvar i
    felloggen och se ut som om de fortfarande pågår. */
 App.clearResolvedOnStart();
 App.maybeArchiveLogs().catch(()=>{});
 /* Är installationen tillfällig står det i klartext i loggfilen, så att nästa gång
    tillägget är borta går det att se varför i stället för att gissa. */
 if(App.installLogNote())App.log('debug',0,App.installLogNote());
 /* Egen rad med båda versionerna: bara debug-rader bär detaljtext, och den här
    raden är det sista spåret i loggfilen om tillägget en dag är borta. */
 App.log('debug',0,App.startDetail());
 /* En färsk kopia direkt vid start: den senaste kända uppsättningen regler. */
 App.scheduleAutoBackup();App.changed();
/* Sidor som var öppna när tillägget uppdaterades kör kvar sin gamla kod och visar
   därför den gamla versionen tills de laddas om. Här gick det inte att leta upp dem:
   tabbarnas adresser är dolda utan behörigheten "tabs", och den lägger vi inte till.
   I stället bär varje ärende från en sida med sig sin version (uiBuild), och
   App.reloadStaleUi laddar om den som inte matchar den här versionen. */
 App.schedulePulse();App.startPulseGuard();App.scheduleSweep();
 if(App.engine.pending.size)App.kick();
 App.lastTickAt=Date.now();App.startedAt=Date.now();
 /* Ett svep vid varje start när bevakningen är på. 1.0.81: det väntar 2 minuter,
    så att Thunderbird hinner synka med servern först – ett svep mitt i synken
    gav tidsgränser och spärrar. Kön (redan hittade mejl) går direkt. */
 if(App.engine.enabled()&&App.engine.config.rules.some(r=>r.enabled)){
  const overdue=App.sweepOverdue();
  setTimeout(()=>{if(App.engine?.enabled()&&!App.startSweepDone)App.startSweep().catch(()=>{});},App.startSweepDelayMs);
  App.log('debug',0,'svep vid start om '+Math.round(App.startSweepDelayMs/60000)+' min - Thunderbird hinner synka forst'+(overdue?' (svepet ar forsenat sedan forra gangen)':''));
 }
})().catch(()=>{
 /* Starten kraschade: arbeta vidare, men skriv aldrig över det som ligger lagrat. */
 App.protectStorage('start_failed');
 if(!App.engine)App.engine=new LasEngine(B,C.defaults(),{persist:App.persistWork,persistHealth:App.persistHealth,log:App.log,change:App.changed,kick:App.kick,debug:t=>{if(App.engine.config.verbose||App.engine.config.fileLog)App.log('debug',0,t);}});
 App.engine.stop('storage_error');
});
/* En sida som skickar ett ärende hit talar om vilken version dess kod har. Stämmer
   den inte med den installerade versionen laddas fliken om en gång – efter det kör
   den nya koden och hör av sig med rätt version. Utan det här fortsätter en flik
   som var öppen under uppdateringen att visa den gamla versionen i sidfoten. */
const UI_BUILD=B.runtime.getManifest().version;
App.staleUi=new Set();
App.reloadStaleUi=(sender,msg)=>{
 const tabId=sender?.tab?.id;
 if(typeof tabId!=='number')return;
 if(typeof UI_BUILD!=='string'||!UI_BUILD)return;
 if(msg?.uiBuild===UI_BUILD)return;
 if(App.staleUi.has(tabId))return;
 App.staleUi.add(tabId);
 B.tabs.reload(tabId).catch(()=>App.staleUi.delete(tabId));
 App.log('debug',0,'sida med annan version omladdad ('+(msg?.uiBuild||'utan versionsmarkering')+' mot '+UI_BUILD+')');
};
/* Tyst omstart när en ny version har laddats ner. Så länge tillägget lyssnar på
   onUpdateAvailable skjuter Thunderbird upp bytet – annars hade koden bytts ut mitt
   i en flytt – och vi laddar om själva när inget pågår. Det är hela "omstarten":
   inget fönster, ingen fråga, ingen omstart av Thunderbird.
   Går det inte att vänta längre (något har hängt i trettio minuter) byter vi ändå;
   kön och reglerna ligger i storage och plockas upp igen av restore(). */
App.pendingUpdate='';
App.updateDeadline=0;
App.engineBusy=()=>{
 const e=App.engine;
 if(!e)return false;
 return !!((e.pending&&e.pending.size)||(e.inflight&&e.inflight.size)||e.sweeping||e.hold);
};
/* Loggraden skrivs med 500 ms fördröjning och loggfilen med 1 200 ms. En omstart
   som sker direkt efter loggningen skulle alltså slänga bort exakt den rad som
   förklarar omstarten. Här spolas allt ut först. */
App.flushWrites=async()=>{
 clearTimeout(App.logTimer);clearTimeout(App.fileLogTimer);App.fileLogTimer=null;
 try{await App.write(()=>B.storage.local.set({logs:App.logs,errorLogs:App.errorLogs,work:App.engine?.recordList?.()||[]}));}catch{}
 try{await App.writeChain;}catch{}
};
App.applyPendingUpdate=async()=>{
 if(!App.pendingUpdate)return false;
 if(App.updateWaitsForReader())return false;
 const overdue=!!App.updateDeadline&&Date.now()>App.updateDeadline;
 if(App.engineBusy()&&!overdue)return false;
 const version=App.pendingUpdate;
 App.pendingUpdate='';
 App.log('debug',0,'byter till version '+version+(overdue?' (inget blev ledigt pa 30 min)':' nar inget pagick'));
 await App.flushWrites();
 /* Spolningen kan ha hunnit starta en flytt. Kontrollera en gång till precis
    före omladdningen; annars väntar vi hellre än att byta mitt i en flytt. */
 if(App.updateBusy(overdue)){App.pendingUpdate=version;App.updateDeadline=Date.now()+30*60*1000;App.schedulePulse();return false;}
 try{B.runtime.reload();}catch{App.pendingUpdate=version;return false;}
 return true;
};
try{
 B.runtime.onUpdateAvailable.addListener(details=>{
  App.pendingUpdate=String(details?.version||'okand');
  App.updateDeadline=Date.now()+30*60*1000;
  App.applyPendingUpdate().catch(()=>{});
 });
}catch{}

/* En kontroll om dagen, så nära midnatt som pulsen hinner. Thunderbird äger
   den egentliga uppdateringskontrollen; runtime.requestUpdateCheck finns bara
   som deklaration och är märkt "unsupported" i Thunderbird. Finns anropet i en
   framtid används det tyst här, annars loggar vi det en gång och låter
   Thunderbirds egen kontroll (extensions.update.interval) sköta resten. */
App.updateCheckHour=0;
App.updateDay='';
App.updateDayOf=(now=Date.now())=>{const d=new Date(Number.isFinite(now)?now:Date.now());return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
App.maybeDailyUpdateCheck=async(now=Date.now())=>{
 const day=App.updateDayOf(now);
 if(App.updateDay===day)return 'already_checked';
 App.updateDay=day;
 const status=await App.requestUpdateCheck();
 if(status==='unsupported')App.log('debug',0,'uppdateringskontroll: Thunderbird har inget sadant anrop - dess egen timer skoter kontrollen');
 else if(status!=='no_update')App.log('debug',0,'uppdateringskontroll '+day+': '+status);
 return status;
};
App.requestUpdateCheck=async()=>{
 const call=B.runtime?.requestUpdateCheck;
 if(typeof call!=='function')return 'unsupported';
 try{
  const r=await call.call(B.runtime);
  if(r&&r.status==='update_available'){
   App.pendingUpdate=String(r.version||'okand');
   App.updateDeadline=Date.now()+30*60*1000;
   App.schedulePulse();
   await App.applyPendingUpdate();
  }
  return (r&&r.status)||'unknown';
 }catch{return 'failed';}
};
App.startUpdateWatch=()=>{
 /* Första kontrollen görs vid start; därefter en gång per dygn från pulsen. */
 App.maybeDailyUpdateCheck(Date.now()).catch(()=>{});
};
App.startUpdateWatch();

B.browserAction.onClicked.addListener(tab=>App.open(tab).catch(()=>App.log('error',0,'oppna_granssnitt_misslyckades')));
/* 1.0.79: knappar som bara visar, läser eller styr en flik får aldrig stoppa
   bevakningen. Ett oväntat fel där loggas och visas, men motorn går vidare.
   Allt som sparar, flyttar eller ändrar regler stoppar fortfarande vid ett
   okänt fel, för där vet vi inte vad som hann hända. */
App.uiOnlyTypes=new Set(['cancelSweep','focusShownMail','status','folders','inboxHints','quickPreview','filterExport','pendingPrefill','selected','testRule','whyHere','diagnose','export','exportErrorLog','exportTextLog','exportLog','exportReport','exportAllLogs','reportUiError','focusStuckTab','closeStuckTab']);
App.rpcFailed=(msg,err)=>{
 const code=err instanceof C.RuleError?err.code:'internal_error';
 if(!(err instanceof C.RuleError)&&App.uiOnlyTypes.has(msg?.type)){
  try{App.log('error',0,'knapp misslyckades: '+msg.type+' - bevakningen fortsatter');}catch{}
  return {success:false,error:'ui_action_failed'};
 }
 if(code==='storage_error'||!(err instanceof C.RuleError))App.engine?.stop(code);
 return {success:false,error:code};
};
B.runtime.onMessage.addListener((msg,sender)=>{
 if(sender.id!==B.runtime.id||msg?.event)return undefined;
 if(['readerData','readerReady','readerState','readerPause','readerClosing'].includes(msg?.type))return App.readerRequest(msg,sender).then(data=>({success:true,data})).catch(()=>({success:false,error:'reader_unavailable'}));
 if(msg?.uiBuild!==UI_BUILD)App.reloadStaleUi(sender,msg);
 return App.handle(msg).then(data=>({success:true,data})).catch(err=>App.rpcFailed(msg,err));
});
B.messages.onUpdated.addListener((m,props,old)=>App.ready.then(async()=>{
 const until=App.keepUnread.get(m.id)||0;
 if(until>Date.now()){
  if(props.read===true){await B.messages.update(m.id,{read:false}).catch(()=>{});App.log('debug',0,'olast_status_aterstalld');}
  return;
 }
 if(until)App.keepUnread.delete(m.id);
 await App.engine.readChanged(m,props,old);
}).catch(()=>App.fail('internal_error')));
B.messages.onNewMailReceived.addListener((folder,list)=>App.onNewMail(folder,list).catch(()=>App.log('error',0,'nyinkommet_misslyckades')));
B.messages.onMoved.addListener((old,moved)=>App.ready.then(async()=>{
 App.invalidateScan();
 /* Fånga först om flytten var vår egen – efter bekräftelsen är jobbet borta ur kön. */
 const ours=(old?.messages||[]).some(m=>App.engine.inflight.has(m.id)||App.engine.pending.has(m.id));
 const done=await App.engine.onMoved(old,moved);
 if(ours)App.resolveErrorKind('move_error');
 await App.learnMove(old,moved,{ours});
 return done;
}).catch(()=>App.fail('internal_error')));
/* 1.0.64: vilket mejl varje flik visar sparas, så att en flik som senare slutar
   svara fortfarande skyddar just sina mejl. */
B.messageDisplay.onMessagesDisplayed.addListener((tab,shown)=>App.ready.then(()=>{
 try{const list=Array.isArray(shown)?shown:Array.isArray(shown?.messages)?shown.messages:shown?[shown]:[];App.engine?.noteDisplayed?.(tab?.id,list);}catch{}
 return App.engine.tick();
}).catch(()=>App.fail('display_error')));
try{B.messageDisplay.onMessageDisplayed?.addListener((tab,m)=>{App.ready.then(()=>App.engine?.noteDisplayed?.(tab?.id,m?[m]:[])).catch(()=>{});});}catch{}
try{B.windows.onRemoved.addListener(windowId=>{App.windowRemoved(windowId);});}catch{}
B.tabs.onRemoved.addListener(id=>{App.windowClosed(id);if(App.uiTab===id)App.uiTab=null;if(App.mailTab===id)App.mailTab=null;App.ready.then(()=>App.engine.tick()).catch(()=>{});});
B.tabs.onActivated.addListener(({tabId})=>B.tabs.get(tabId).then(App.captureTab).catch(()=>{}));
B.mailTabs.onSelectedMessagesChanged.addListener(tab=>App.captureTab(tab));
B.commands.onCommand.addListener(cmd=>{
 if(cmd==='sweep')App.ready.then(()=>App.autoSweep()).catch(()=>App.log('error',0,'snabbkommando_svep_misslyckades'));
 if(cmd==='open_ui')B.tabs.query({active:true,currentWindow:true}).then(tabs=>App.open(tabs[0])).catch(()=>App.log('error',0,'oppna_granssnitt_misslyckades'));
});
/* Högerklicksmeny på mejl i Thunderbird: förifyller en ny regel i SortBro. */
App.rulePrefillFromMessage=message=>{
 const address=C.email(message?.author);
 return {author:message?.author||'',email:address,domain:address.split('@')[1]||'',subject:typeof message?.subject==='string'?message.subject.slice(0,256):'',
  folderId:message?.folder?.id||'',accountId:message?.folder?.accountId||'',time:new Date().toISOString()};
};
App.ruleFromMessage=async (info,action='new')=>{
 const list=info?.selectedMessages?.messages;
 const first=Array.isArray(list)&&list.length?list[0]:null;
 const folder=info?.displayedFolder||first?.folder;
 let message=first;
 if(!message)return false;
 if(!message.author||message.subject===undefined){
  try{message=await B.messages.get(message.id);}catch{return false;}
 }
 App.prefill={...App.rulePrefillFromMessage({...message,folder:message.folder||folder}),action,selectionCount:list.length,token:String(++App.prefillSerial)};
 App.log('debug',0,'regelforslag fran hogerklicksmeny');
 const tabs=await B.tabs.query({active:true,currentWindow:true}).catch(()=>[]);
 await App.open(tabs?.[0]);
 setTimeout(()=>B.runtime.sendMessage({event:'ruleFromMessage'}).catch(()=>{}),150);
 return true;
};
/* Snabbmenyn skapas en gång, men titeln ska följa språkvalet som allt annat.
   Den skapas innan inställningarna är inlästa, så titeln synkas om så snart de
   finns – och varje gång språket byts. */
const MENU_ID='sortbro-rule-from-message',ADD_SENDER_MENU_ID='sortbro-add-sender';
App.menuTitle=()=>App.prefs?.lang==='en'?'SortBro: Create a rule from this sender…':'SortBro: Skapa regel från avsändaren…';
App.addSenderMenuTitle=()=>App.prefs?.lang==='en'?'SortBro: Add sender to an existing rule…':'SortBro: Lägg avsändaren i en befintlig regel…';
App.syncMenu=()=>{
 try{
  if(!B.menus?.update)return;
  Promise.resolve(B.menus.update(ADD_SENDER_MENU_ID,{title:App.addSenderMenuTitle()})).catch(()=>{});
  Promise.resolve(B.menus.update(MENU_ID,{title:App.menuTitle()})).catch(()=>{});
  App.syncLinkMenu?.();
 }catch{}
};
try{
 if(B.menus?.create){
  Promise.resolve(B.menus.create({id:MENU_ID,title:App.menuTitle(),contexts:['message_list']})).catch(()=>{});
  Promise.resolve(B.menus.create({id:ADD_SENDER_MENU_ID,title:App.addSenderMenuTitle(),contexts:['message_list']})).catch(()=>{});
 }
}catch{}
/* 1.0.69: snabbval "Koppla avsändaren till regel ▸ <regel>". Ett klick lägger
   Från-adressen som ELLER-villkor i regeln – utan att öppna SortBro. Regler där
   det inte går säkert (OCH-regel med flera villkor, fullt) visas inte; "Fler
   val…" öppnar den vanliga dialogen. Undermenyn byggs om när reglerna ändras. */
const LINK_MENU_ID='sortbro-link-sender',LINK_MORE_ID='sortbro-link-more',LINK_PREFIX='sortbro-link:';
App.linkMenuTitle=()=>App.prefs?.lang==='en'?'SortBro: Link sender to rule':'SortBro: Koppla avsändaren till regel';
App.linkMenuRules=()=>(App.engine?.config?.rules||[]).filter(r=>r&&!(r.match==='all'&&r.conditions.length>1)&&r.conditions.length<C.LIMITS.conditions).slice(0,30);
App.linkRuleTitle=(r,linked=false)=>(linked?'✓ ':'')+(r.name||'?')+(r.enabled?'':(App.prefs?.lang==='en'?' (off)':' (avstängd)'));
App.linkMenuIds=[];App.linkMenuKey='';
App.syncLinkMenu=async()=>{
 try{
  if(!B.menus?.create)return;
  const rules=App.linkMenuRules(),en=App.prefs?.lang==='en';
  const key=JSON.stringify([en,rules.map(r=>[r.id,r.name,r.enabled])]);
  if(key===App.linkMenuKey)return;App.linkMenuKey=key;
  await Promise.resolve(B.menus.update?.(LINK_MENU_ID,{title:App.linkMenuTitle()})).catch(()=>{});
  const old=App.linkMenuIds;App.linkMenuIds=[];
  for(const id of old)await Promise.resolve(B.menus.remove?.(id)).catch(()=>{});
  const add=async opts=>{App.linkMenuIds.push(opts.id);await Promise.resolve(B.menus.create({...opts,parentId:LINK_MENU_ID,contexts:['message_list']})).catch(()=>{});};
  for(const r of rules)await add({id:LINK_PREFIX+r.id,title:App.linkRuleTitle(r)});
  await add({id:'sortbro-link-sep',type:'separator'});
  await add({id:LINK_MORE_ID,title:en?'More choices…':'Fler val…'});
 }catch{}
};
App.selectedSenders=async info=>{
 const list=Array.isArray(info?.selectedMessages?.messages)?info.selectedMessages.messages:[];
 const out=[];
 for(const m of list.slice(0,50)){
  let author=m?.author;
  if(!author&&m?.id!==undefined){try{author=(await B.messages.get(m.id))?.author;}catch{}}
  const address=C.email(author);if(address&&!out.includes(address))out.push(address);
 }
 return out;
};
App.linkSender=async(info,ruleId)=>{
 const senders=await App.selectedSenders(info);if(!senders.length)throw new C.RuleError('sender_invalid');
 return App.mutate(async()=>{
  const e=App.engine;let rule=e.config.rules.find(r=>r.id===ruleId);if(!rule)throw new C.RuleError('bad_id');
  let added=0;
  for(const address of senders){
   const plan=C.addSenderCondition(rule,address,false);
   if(!plan.duplicate){rule=plan.rule;added++;}
  }
  if(added){
   await App.checkRules([rule]);
   const rules=e.config.rules.map(r=>r.id===rule.id?rule:r);
   await App.save({...e.config,rules,revision:e.config.revision+1,rulesVersion:e.config.rulesVersion+1},{backup:true,discard:true});
   App.scheduleAutoBackup?.();
  }
  App.log('debug',0,'snabbval: '+added+' avsandare kopplad(e) till regeln '+String(rule.name||'').slice(0,60)+(senders.length>added?' ('+(senders.length-added)+' fanns redan)':''));
  /* Kvitto utan extra behörighet: en bock på knappen i några sekunder. */
  Promise.resolve(B.browserAction?.setBadgeText?.({text:'✓'})).catch(()=>{});
  Promise.resolve(B.browserAction?.setBadgeBackgroundColor?.({color:'#1E9E74'})).catch(()=>{});
  setTimeout(()=>App.changed(),4000);
  return {added,existing:senders.length-added};
 });
};
try{
 if(B.menus?.create)Promise.resolve(B.menus.create({id:LINK_MENU_ID,title:App.linkMenuTitle(),contexts:['message_list']})).catch(()=>{});
}catch{}
App.ready.then(()=>{App.syncMenu();return App.syncLinkMenu();}).catch(()=>{});
/* Bock framför regler som redan har avsändaren – visas när menyn öppnas. */
try{
 B.menus?.onShown?.addListener(async info=>{
  try{
   if(!info?.menuIds?.includes?.(LINK_MENU_ID))return;
   const senders=await App.selectedSenders(info);if(!senders.length)return;
   for(const r of App.linkMenuRules()){
    let linked=true;for(const a of senders){try{if(!C.addSenderCondition(r,a,false).duplicate){linked=false;break;}}catch{linked=false;break;}}
    await Promise.resolve(B.menus.update(LINK_PREFIX+r.id,{title:App.linkRuleTitle(r,linked)})).catch(()=>{});
   }
   Promise.resolve(B.menus.refresh?.()).catch(()=>{});
  }catch{}
 });
}catch{}
if(B.menus?.onClicked)B.menus.onClicked.addListener((info,tab)=>{
 const item=String(info?.menuItemId||'');
 if(item===LINK_MORE_ID){App.ruleFromMessage(info,'add').catch(()=>App.log('error',0,'hogerklicksmeny_misslyckades'));return;}
 if(item.startsWith(LINK_PREFIX)){
  App.ready.then(()=>App.linkSender(info,item.slice(LINK_PREFIX.length))).catch(()=>{
   /* Gick det inte (fel regeltyp, skyddade regler …) visas den vanliga dialogen med förklaring. */
   App.log('debug',0,'snabbval gick inte - oppnar dialogen');
   return App.ruleFromMessage(info,'add');
  }).catch(()=>App.log('error',0,'hogerklicksmeny_misslyckades'));
  return;
 }
 if(![MENU_ID,ADD_SENDER_MENU_ID].includes(info?.menuItemId))return;

 App.ruleFromMessage(info,info.menuItemId===ADD_SENDER_MENU_ID?'add':'new').catch(()=>App.log('error',0,'hogerklicksmeny_misslyckades'));
});
B.folders.onFolderInfoChanged.addListener(folder=>{
 App.engine?.invalidateFolders([folder?.id]);
 if(!App.engine)return;
 if(App.engine.pending.size){App.kick();return;}
 if(App.engine.config.moveMode!=='direct'||App.engine.busy||App.engine.sweeping)return;
 clearTimeout(App.sweepDebounce);
 App.sweepDebounce=setTimeout(()=>{
  if(App.engine&&!App.engine.busy&&!App.engine.sweeping&&!App.engine.pending.size)App.engine.sweepAll().catch(()=>App.log('error',0,'direkt_svep_misslyckades'));
 },10000);
});
