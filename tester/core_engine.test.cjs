const {test}=require('node:test');const assert=require('node:assert/strict');
const C=require('../addon/core.js'),Engine=require('../addon/engine.js');
/* Ett mejl i taget (1.0.51): varje kontroll flyttar högst ett mejl. drain kör
   kontroller tills ingen fler flytt sker. */
const drain=async(e,max=1000)=>{for(let i=0;i<max&&e.pending.size;i++){const n=e.moveCalls;await e.tick();if(e.moveCalls===n)break;}};
const base=()=>({id:'rule1',name:'Fakturor',enabled:true,source:'inbox',target:'archive',match:'all',conditions:[{field:'domain',op:'equals',value:'example.se'},{field:'subject',op:'contains',value:'Faktura'}]});
const msg=(id=1)=>({id,read:true,folder:{id:'inbox',accountId:'a'},author:'Anna <anna@example.se>',subject:'Faktura 1042',date:new Date('2026-10-08T08:00:00Z'),size:123,headerMessageId:'fake-'+id+'@example.invalid'});
function fixture(options={}){
 const cfg={...C.defaults(),restOn:false,dryRun:options.dryRun??false,moveMode:options.moveMode||'read',rules:[base()]};let now=Date.UTC(2026,9,8,12);const messages=new Map([[1,msg()]]),shown=new Set(),logs=[],saved=[];let engine;const notifications=[],notifyArgs=[],debugs=[];
 const folderNode=(id,sub)=>({id,accountId:'a',name:id,specialUse:[],...(sub?{subFolders:sub}:{})});
 const api={tabs:{query:async()=>[{id:4,type:'mail'},{id:8,type:'messageDisplay'},{id:9,type:'content'}]},messageDisplay:{getDisplayedMessages:async id=>[...shown].filter(x=>id===4||options.otherTab&&id===8).map(id=>({id}))},
 accounts:{list:async()=>[{id:'a',rootFolder:{id:'root',accountId:'a',isRoot:true,subFolders:[folderNode('inbox'),folderNode('archive'),folderNode('other',[folderNode('sub1')]),folderNode('brt'),folderNode('third')]}},{id:'b',rootFolder:{id:'rootb',accountId:'b',isRoot:true,subFolders:[folderNode('binbox')]}}]},
 folders:{get:async id=>({id,accountId:'a',name:id,specialUse:[]}),getFolderCapabilities:async()=>({canAddMessages:true,canDeleteMessages:true})},
 messages:{get:async id=>{if(!messages.has(id))throw Error('missing');return structuredClone(messages.get(id));},query:async q=>({messages:[...messages.values()].filter(m=>m.folder.id===q.folderId&&(q.headerMessageId===undefined||m.headerMessageId===q.headerMessageId)&&(q.unread===undefined||m.read===!q.unread))}),continueList:async()=>({messages:[]}),abortList:async()=>{},move:async(ids,target,opts)=>{
  api.calls.push({ids,target,opts});if(options.moveReject)throw Error('SECRET@example.invalid raw');
  if(options.noAck)return;const old=structuredClone(messages.get(ids[0])),m={...old,id:ids[0]+1000,folder:{id:target,accountId:'a'}};messages.delete(ids[0]);messages.set(m.id,m);
  await engine.onMoved({messages:[old]},{messages:[m]});
 }},calls:[]};
 if(options.yearFolders){
  /* Riktigt mappträd så att årsmappar (Arkiv/<år>) kan hittas och skapas. */
  const tree=new Map();
  const add=(id,name,parentId,extra={})=>tree.set(id,{id,accountId:'a',name,parentId,...extra});
  add('root','Rot',null);add('inbox','Inkorg','root',{specialUse:['inbox']});add('archive','Arkiv','root');
  add('other','Annan','root');add('brt','Brt','root');add('third','Tredje','root');add('sub1','Sub1','other');
  const shape=id=>[...tree.values()].filter(f=>f.parentId===id).map(f=>({id:f.id,accountId:f.accountId,name:f.name,specialUse:f.specialUse||[],subFolders:shape(f.id)}));
  api.addFolder=add;
  api.created=[];
  api.folders.get=async(id,includeSub)=>{
   const node=tree.get(id)||{id,accountId:'a',name:id};
   return {id:node.id,accountId:node.accountId,name:node.name,specialUse:node.specialUse||[],...(includeSub?{subFolders:[...tree.values()].filter(f=>f.parentId===id).map(f=>({id:f.id,accountId:f.accountId,name:f.name,specialUse:f.specialUse||[]}))}:{})};
  };
  api.folders.create=async(parentId,name)=>{
   if(options.createReject)throw Error('mappen kunde inte skapas');
   const id='year-'+name;add(id,name,parentId);api.created.push({parentId,name,id});
   return {id,accountId:'a',name,specialUse:[]};
  };
  api.accounts.list=async()=>[{id:'a',rootFolder:{id:'root',accountId:'a',isRoot:true,name:'Rot',subFolders:shape('root')}}];
 }
 if(options.folderInfo)api.folders.getFolderInfo=async id=>{const list=[...messages.values()].filter(m=>m.folder?.id===id);return {totalMessageCount:list.length,unreadMessageCount:list.filter(m=>m.read!==true).length};};
 if(options.folderInfoReject)api.folders.getFolderInfo=async()=>{throw Error('folder info offline');};
 if(options.folderInfo){const queryInfo=api.folders.getFolderInfo;const queries=[];api.infoCalls=queries;api.folders.getFolderInfo=async id=>{queries.push(id);return queryInfo(id);};}
 engine=new Engine(api,cfg,{now:()=>now,ackTimeout:5,log:(n,c,d)=>logs.push(C.event(n,c,now,d)),notify:(...a)=>{notifications.push(a[0]);notifyArgs.push(a);},debug:t=>debugs.push(t),persist:async()=>{if(options.persistReject)throw Error('disk SECRET');saved.push(structuredClone(engine.recordList()));},
  ruleDone:options.onRuleDone});
 return {e:engine,api,messages,shown,logs,saved,notifications,notifyArgs,debugs,advance:(ms=2100)=>now+=ms,ready:async()=>{await engine.enqueue(messages.get(1));await engine.tick();now+=2100;await engine.tick();}};
}
for(const [author,expected] of [['Anna <Anna@EXAMPLE.SE>','anna@example.se'],['anna@example.se','anna@example.se'],['"Anna, A" <a@example.se>','a@example.se'],['A <a@example.se>, B <b@example.se>',''],['"space name"@example.se',''],['not an address',''],['evil <a@example.se> <b@evil.invalid>','']])test('conservative sender '+author,()=>assert.equal(C.email(author),expected));
test('IDN domains normalized',()=>assert.equal(C.domain('räksmörgås.se'),'xn--rksmrgs-5wao1o.se'));
for(const d of ['example.se/evil','example.se:99','example..se','localhost','a@b.se','-example.se','x y.se'])test('reject domain '+d,()=>assert.throws(()=>C.domain(d)));
test('all conditions match',()=>assert.equal(C.match(base(),msg()),true));
test('all rejects wrong subject',()=>assert.equal(C.match(base(),{...msg(),subject:'Hej'}),false));
test('any accepts a single matching condition',()=>assert.equal(C.match({...base(),match:'any'},{...msg(),subject:'Hej'}),true));
test('domain boundary not substring',()=>assert.equal(C.match(base(),{...msg(),author:'x@example.se.evil.invalid'}),false));
test('disabled ignored',()=>assert.equal(C.match({...base(),enabled:false},msg()),false));
test('source exact',()=>assert.equal(C.match(base(),{...msg(),folder:{id:'other'}}),false));
test('first matching rule wins',()=>assert.equal(C.firstMatch([base(),{...base(),id:'second'}],msg()).id,'rule1'));
for(const op of ['equals','contains','starts','ends'])test('literal string operator '+op,()=>assert(C.match({...base(),conditions:[{field:'subject',op,value:op==='equals'?'Faktura 1042':op==='ends'?'1042':'Faktura'}]},msg())));
for(const changes of [{source:'archive'},{conditions:[]},{conditions:[{field:'domain',op:'contains',value:'se'}]},{name:''},{conditions:[{field:'subject',op:'contains',value:''}]},{id:'bad id'},{conditions:Array(9).fill({field:'subject',op:'equals',value:'x'})}])test('invalid rule rejected '+JSON.stringify(changes),()=>assert.throws(()=>C.validateRule({...base(),...changes})));
test('unknown fields not retained',()=>assert(!('secret' in C.validateRule({...base(),secret:'private'}))));
test('loop blocked',()=>assert.throws(()=>C.validateRules([base(),{...base(),id:'r2',source:'archive',target:'inbox'}])));
test('acyclic chain allowed',()=>assert.equal(C.validateRules([base(),{...base(),id:'r2',source:'archive',target:'third'}]).length,2));
test('disabled reverse edge no loop',()=>assert.equal(C.validateRules([base(),{...base(),id:'r2',enabled:false,source:'archive',target:'inbox'}]).length,2));
test('duplicate ids rejected',()=>assert.throws(()=>C.validateRules([base(),base()])));
test('rule count bounded',()=>assert.throws(()=>C.validateRules(Array.from({length:201},(_,i)=>({...base(),id:'r'+i})))));
for(const key of ['isRoot','isVirtual','isUnified','isTag'])test('exclude '+key,()=>assert(!C.usableFolder({id:'x',accountId:'a',[key]:true})));
for(const type of ['trash','junk','drafts','sent','templates','outbox'])test('exclude '+type,()=>assert(!C.usableFolder({id:'x',accountId:'a',specialUse:[type]})));
test('cross account target allowed when capable',()=>C.validatePair({id:'a',accountId:'x'},{id:'b',accountId:'y'},{canDeleteMessages:true},{canAddMessages:true}));
test('read-only cannot fall back to copy',()=>assert.throws(()=>C.validatePair({id:'a',accountId:'x'},{id:'b',accountId:'x'},{canDeleteMessages:false},{canAddMessages:true})));
test('technical log rejects arbitrary event',()=>assert.equal(C.event('SECRET@email.invalid'),null));
test('technical log strips foreign keys and text',()=>{const v=C.cleanLogs([{...C.event('error'),secret:'PRIVATE',data:{count:'secret',address:'PRIVATE'}}]);assert(!JSON.stringify(v).includes('PRIVATE'));assert.equal(v[0].data.count,0);});
test('technical log retention',()=>assert.equal(C.cleanLogs([C.event('start',0,Date.now()-31*86400000)]).length,0));
test('technical log bounded',()=>assert.equal(C.cleanLogs(Array.from({length:5700},()=>C.event('start'))).length,5000));
test('unread never queues',async()=>{const f=fixture();assert.equal(await f.e.enqueue({...msg(),read:false}),false);});
test('read event needs explicit change',async()=>{const f=fixture();await f.e.readChanged(msg(),{flagged:true});assert.equal(f.e.pending.size,0);});
test('already read old property not new transition',async()=>{const f=fixture();await f.e.readChanged(msg(),{read:true},{read:true});assert.equal(f.e.pending.size,0);});
test('read event queues once',async()=>{const f=fixture();await f.e.readChanged(msg(),{read:true},{read:false});await f.e.enqueue(msg());assert.equal(f.e.pending.size,1);});
test('pause does not accept new jobs',async()=>{const f=fixture();f.e.config.paused=true;assert.equal(await f.e.enqueue(msg()),false);});
test('displayed message held',async()=>{const f=fixture();f.shown.add(1);await f.ready();assert.equal(f.api.calls.length,0);assert.equal(f.e.pending.size,1);});
test('background message tab also holds',async()=>{const f=fixture();f.api.messageDisplay.getDisplayedMessages=async id=>id===8?[{id:1}]:[];await f.ready();assert.equal(f.api.calls.length,0);});
test('two seconds quiet required',async()=>{const f=fixture();await f.e.enqueue(msg());await f.e.tick();f.advance(1900);await f.e.tick();assert.equal(f.api.calls.length,0);f.advance(200);await f.e.tick();assert.equal(f.api.calls.length,1);});
test('reopening resets quiet interval',async()=>{const f=fixture();await f.e.enqueue(msg());await f.e.tick();f.advance();f.shown.add(1);await f.e.tick();f.shown.clear();await f.e.tick();assert.equal(f.api.calls.length,0);f.advance();await f.e.tick();assert.equal(f.api.calls.length,1);});
test('dry-run does not call move',async()=>{const f=fixture({dryRun:true});await f.ready();assert.equal(f.api.calls.length,0);assert.equal(f.e.stats.simulated,1);assert.equal(f.e.records.size,0);});
test('live moves once with native user action and ack',async()=>{const f=fixture();await f.ready();assert.equal(f.api.calls.length,1);assert.equal(f.api.calls[0].opts.isUserAction,true);assert.equal(f.e.stats.moved,1);assert.equal(f.e.blocked(),0);});
test('native moved message not chained',async()=>{const f=fixture();await f.ready();f.e.config.rules.push({...base(),id:'r2',source:'archive',target:'third'});await f.e.enqueue(f.messages.get(1001));assert.equal(f.e.pending.size,0);});
test('marked unread while waiting cancels',async()=>{const f=fixture();await f.e.enqueue(msg());await f.e.readChanged({...msg(),read:false},{read:false});assert.equal(f.e.pending.size,0);});
test('live rechecks unread even without event',async()=>{const f=fixture();await f.e.enqueue(msg());await f.e.tick();f.messages.get(1).read=false;f.advance();await f.e.tick();assert.equal(f.api.calls.length,0);});
test('changed source cancels',async()=>{const f=fixture();await f.e.enqueue(msg());await f.e.tick();f.messages.get(1).folder.id='changed';f.advance();await f.e.tick();assert.equal(f.api.calls.length,0);});
test('read-only source never moves',async()=>{const f=fixture();f.api.folders.getFolderCapabilities=async()=>({canDeleteMessages:false,canAddMessages:true});await f.ready();assert.equal(f.api.calls.length,0);assert.equal(f.e.fault,'');assert.equal(f.e.faultHolds.get('folder:inbox').phase,'source_capabilities');});
test('display lookup failure defers instead of stopping',async()=>{const f=fixture();f.api.messageDisplay.getDisplayedMessages=async()=>{throw Error('private');};await f.ready();assert.equal(f.api.calls.length,0);assert.equal(f.e.fault,'');assert.equal(f.e.pending.size,1);assert(f.e.displayFailures>=1);});
test('pause during validation prevents move',async()=>{const f=fixture();f.api.folders.getFolderCapabilities=async()=>{f.e.config.paused=true;return {canDeleteMessages:true,canAddMessages:true};};await f.ready();assert.equal(f.api.calls.length,0);});
test('storage failure prevents enqueue and move',async()=>{const f=fixture({persistReject:true});await assert.rejects(f.e.enqueue(msg()));await f.e.tick();assert.equal(f.api.calls.length,0);assert.equal(f.e.fault,'storage_error');});
test('attempt journal exists before API',async()=>{const f=fixture();const orig=f.api.messages.move;f.api.messages.move=async(...args)=>{assert.equal(f.saved.at(-1)[0].stage,'attempted');return orig(...args);};await f.ready();});
test('API error blocks retry and hides raw error',async()=>{const f=fixture({moveReject:true});await f.ready();await f.e.tick();assert.equal(f.api.calls.length,1);assert.equal(f.e.blocked(),1);assert.equal(f.e.stats.moved,0);assert(!JSON.stringify(f.logs).includes('SECRET'));});
test('no move ack is not success',async()=>{const f=fixture({noAck:true});await f.ready();assert.equal(f.e.stats.moved,0);assert.equal(f.e.fault,'uncertain_move');assert.equal(f.e.blocked(),1);});
test('restore resolves fresh session id',async()=>{const f=fixture();await f.e.enqueue(msg());const records=f.e.recordList();const g=fixture();g.messages.clear();g.messages.set(77,{...msg(),id:77});await g.e.restore(records);assert(g.e.pending.has(77));assert(!g.e.pending.has(1));});
test('uncertain journal restored as blocked, not pending',async()=>{const f=fixture({noAck:true});await f.ready();const g=fixture();await g.e.restore(f.e.recordList());assert.equal(g.e.blocked(),1);assert.equal(g.e.pending.size,0);assert.equal(g.e.fault,'uncertain_move');});
test('ambiguous restore skipped',async()=>{const f=fixture();await f.e.enqueue(msg());const g=fixture();g.messages.set(2,{...msg(),id:2});await g.e.restore(f.e.recordList());assert.equal(g.e.pending.size,0);});
test('old rule version not restored',async()=>{const f=fixture();await f.e.enqueue(msg());const g=fixture();g.e.config.rulesVersion=9;await g.e.restore(f.e.recordList());assert.equal(g.e.pending.size,0);});
test('restore unknown metadata skipped',async()=>{const f=fixture();await f.e.restore([{key:'fake',stage:'pending'}]);assert.equal(f.e.records.size,0);});
test('rule edit clears queued jobs and dry-run done markers',async()=>{const f=fixture({dryRun:true});await f.ready();assert(f.e.done.size);await f.e.clearPending();assert.equal(f.e.done.size,0);assert(await f.e.enqueue(msg()));});
test('queue bound defers safely without stopping monitoring',async()=>{const f=fixture();for(let i=1;i<=101;i++)await f.e.enqueue(msg(i));assert.equal(C.LIMITS.queue,100);assert.equal(f.e.records.size,100);assert.equal(f.e.fault,'');});

test('old rule generation never executed from live queue',async()=>{const f=fixture();await f.e.enqueue(msg());f.e.config.rulesVersion++;await f.e.tick();f.advance();await f.e.tick();assert.equal(f.api.calls.length,0);assert.equal(f.e.pending.size,0);});
test('cannot clear journal during preparation',async()=>{const f=fixture();await f.e.enqueue(msg());f.e.records.values().next().value.stage='attempted';f.e.busy=true;assert.equal(f.e.blocked(),0);await assert.rejects(f.e.clearBlocked(),e=>e.code==='operation_running');assert.equal(f.e.records.size,1);});

test('confirmed closed tab during display query is harmless',async()=>{const f=fixture();let first=true;f.api.tabs.query=async()=>{if(first){first=false;return [{id:4,type:'mail'}];}return [];};f.api.messageDisplay.getDisplayedMessages=async()=>{throw Error('tab closed');};await f.ready();assert.equal(f.api.calls.length,1);assert.equal(f.e.fault,'');});

const branched=()=>({...base(),id:'br',conditions:[{field:'domain',op:'equals',value:'example.se'}],branches:[{condition:{field:'subject',op:'contains',value:'Order'},target:'brt'}]});
test('branch routes matching mail to branch target',async()=>{const f=fixture();f.e.config.rules=[branched()];await f.e.enqueue({...msg(),subject:'Order 9'});assert.equal(f.e.recordList()[0].target,'brt');});
test('branch falls back to default target',async()=>{const f=fixture();f.e.config.rules=[branched()];await f.e.enqueue(msg());assert.equal(f.e.recordList()[0].target,'archive');});
test('live move uses branch target',async()=>{const f=fixture();f.e.config.rules=[branched()];f.messages.set(1,{...msg(1),subject:'Order 9'});await f.e.enqueue(f.messages.get(1));await f.e.tick();f.advance();await f.e.tick();assert.equal(f.api.calls[0].target,'brt');});
test('branch target same as source rejected',()=>assert.throws(()=>C.validateRule({...base(),branches:[{condition:{field:'subject',op:'contains',value:'x'},target:'inbox'}]})));
test('branch without condition rejected',()=>assert.throws(()=>C.validateRule({...base(),branches:[{target:'archive'}]})));
test('branch loop rejected',()=>assert.throws(()=>C.validateRules([branched(),{...base(),id:'r2',source:'brt',target:'inbox'}])));
test('catchUp queues only matching old read mail',async()=>{const f=fixture();f.messages.clear();f.messages.set(5,{...msg(5)});f.messages.set(6,{...msg(6),subject:'Hej'});f.messages.set(7,{...msg(7),read:false});const r=await f.e.catchUp('rule1');assert.deepEqual([r.scanned,r.queued],[2,1]);assert(f.e.pending.has(5));assert(!f.e.pending.has(6));assert(!f.e.pending.has(7));});
test('catchUp applies the chosen rule even when another rule exists',async()=>{const f=fixture();f.messages.clear();f.messages.set(5,{...msg(5),subject:'Order 5'});f.e.config.rules=[{...base(),id:'first',target:'other'},branched()];const r=await f.e.catchUp('br');assert.equal(r.queued,1);assert.equal(f.e.recordList()[0].target,'brt');});
test('catchUp scans account subfolders but skips targets and other accounts',async()=>{const f=fixture();f.messages.clear();f.messages.set(5,msg(5));f.messages.set(8,{...msg(8),folder:{id:'sub1',accountId:'a'}});f.messages.set(9,{...msg(9),folder:{id:'archive',accountId:'a'}});f.messages.set(10,{...msg(10),folder:{id:'binbox',accountId:'b'}});const r=await f.e.catchUp('rule1');assert.deepEqual([r.scanned,r.queued],[2,2]);assert(f.e.pending.has(5)&&f.e.pending.has(8));assert(!f.e.pending.has(9));assert(!f.e.pending.has(10));const rec=f.e.recordList().find(x=>x.source==='sub1');assert(rec&&rec.target==='archive');});
test('catchUp move uses the actual current folder as source',async()=>{const f=fixture();f.messages.clear();f.messages.set(8,{...msg(8),folder:{id:'sub1',accountId:'a'}});await f.e.catchUp('rule1');await f.e.tick();f.advance();await f.e.tick();assert.equal(f.api.calls.length,1);assert.equal(f.api.calls[0].target,'archive');assert.equal(f.e.stats.moved,1);});
test('catchUp disabled rule rejected',async()=>{const f=fixture();f.e.config.rules=[{...base(),enabled:false}];await assert.rejects(f.e.catchUp('rule1'),e=>e.code==='disabled');});
test('catchUp paused rejected',async()=>{const f=fixture();f.e.config.paused=true;await assert.rejects(f.e.catchUp('rule1'),e=>e.code==='paused');});

test('direct mode sweep queues unread matching mail with notify',async()=>{const f=fixture({moveMode:'direct'});f.messages.clear();f.messages.set(5,{...msg(5),read:false});const r=await f.e.catchUp('rule1');assert.equal(r.queued,1);assert.equal(f.e.recordList()[0].notify,true);});
test('direct move opens notify window after confirmed move',async()=>{const f=fixture({moveMode:'direct'});f.messages.clear();f.messages.set(5,{...msg(5),read:false});await f.e.catchUp('rule1');await f.e.tick();f.advance();await f.e.tick();assert.equal(f.e.stats.moved,1);assert.deepEqual(f.notifications,[1005]);});
test('notisen får alltid målmappen och Message-ID så öppnaren kan vänta in mejlet',async()=>{
 const f=fixture({moveMode:'direct'});
 f.messages.clear();
 f.messages.set(5,{...msg(5),headerMessageId:'<nyckel@x>',read:false});
 await f.e.catchUp('rule1');
 await f.e.tick();f.advance();await f.e.tick();
 assert.equal(f.e.stats.moved,1);
 assert.equal(f.notifyArgs.length,1);
 assert.equal(f.notifyArgs[0][0],1005,'id:t i målmappen');
 assert.equal(f.notifyArgs[0][1],'rule1');
 assert.equal(f.notifyArgs[0][2],'archive','målmappen följer med');
 assert.equal(f.notifyArgs[0][3],'<nyckel@x>','Message-ID följer med');
});
test('direct mode moves immediately even if message is displayed',async()=>{const f=fixture({moveMode:'direct'});f.shown.add(1);await f.e.enqueue(msg());await f.e.tick();assert.equal(f.e.stats.moved,1);});
test('read mode sweep skips unread',async()=>{const f=fixture();f.messages.clear();f.messages.set(5,{...msg(5),read:false});const r=await f.e.catchUp('rule1');assert.equal(r.queued,0);});
test('MV2 sweep uses unread false instead of invalid read query field',async()=>{const f=fixture();const queries=[],query=f.api.messages.query;f.api.messages.query=async q=>{queries.push({...q});return query(q);};await f.e.catchUp('rule1');assert.ok(queries.length);assert.ok(queries.every(q=>q.unread===false&&!('read' in q)));});
test('sweepAll runs all enabled rules',async()=>{const f=fixture({moveMode:'direct'});f.messages.clear();f.messages.set(5,msg(5));f.messages.set(6,{...msg(6),author:'x@other.se',subject:'Faktura 6'});f.e.config.rules=[base(),{...base(),id:'r2',conditions:[{field:'domain',op:'equals',value:'other.se'}],target:'third'}];const r=await f.e.sweepAll();assert.equal(r.queued,2);});
test('config rejects unknown moveMode',()=>assert.throws(()=>C.config({...C.defaults(),moveMode:'always'})));

test('debug event keeps detail through cleanLogs',()=>{const e=C.event('debug',0,Date.now(),'svep regel r1: skannade 3 koade 0');assert.equal(e.data.detail,'svep regel r1: skannade 3 koade 0');const k=C.cleanLogs([e]);assert.equal(k.length,1);assert.equal(k[0].data.detail,e.data.detail);});
test('config accepts verbose flag',()=>assert.equal(C.config({...C.defaults(),verbose:true}).verbose,true));
test('config rejects non-boolean verbose',()=>assert.throws(()=>C.config({...C.defaults(),verbose:'ja'})));
test('sweep writes per-rule debug line',async()=>{const f=fixture();f.messages.clear();f.messages.set(5,msg(5));await f.e.catchUp('rule1');assert.ok(f.debugs.some(t=>t.startsWith('svep regel rule1')));});
test('move validates the actual sweep source and branch target',async()=>{const f=fixture();const checked=[];f.api.folders.getFolderCapabilities=async id=>{checked.push(id);return {canAddMessages:true,canDeleteMessages:true};};f.e.config.rules=[branched()];f.messages.clear();f.messages.set(8,{...msg(8),subject:'Order 8',folder:{id:'sub1',accountId:'a'}});await f.e.catchUp('br');await f.e.tick();f.advance();await f.e.tick();assert.ok(checked.includes('sub1'));assert.ok(checked.includes('brt'));assert.equal(f.api.calls[0].target,'brt');});
test('unknown account-list failure stops globally with exact stage',async()=>{const f=fixture();f.api.accounts.list=async()=>{throw Error('offline');};await assert.rejects(f.e.sweepAll(),e=>e.code==='sweep_error');assert.equal(f.e.fault,'sweep_error');assert.equal(f.e.failure.phase,'accounts_read');});
test('account scope matches every folder in the selected account',()=>{const r=C.validateRule({...base(),scope:'account',sourceAccount:'a'});assert(C.match(r,{...msg(),folder:{id:'other',accountId:'a'}}));assert(!C.match(r,{...msg(),folder:{id:'other',accountId:'b'}}));});
test('account scope does not requeue mail already in its target',()=>{const r=C.validateRule({...base(),scope:'account',sourceAccount:'a'}),m={...msg(),folder:{id:'archive',accountId:'a'}};assert.equal(C.firstMatch([r],m),null);});
test('sweep skips one unavailable folder and continues the account',async()=>{const f=fixture();const query=f.api.messages.query;f.api.messages.query=async q=>{if(q.folderId==='sub1')throw Error('offline folder');return query(q);};const r=await f.e.sweepAll();assert.equal(r.skippedFolders,1);assert.ok(r.searchedFolders>0);assert.equal(f.e.fault,'');});
test('account sweep continues beyond first 500 messages and reaches later folders',async()=>{const f=fixture();f.messages.clear();for(let i=1;i<=600;i++)f.messages.set(i,{...msg(i),subject:'Ej match'});f.messages.set(1000,{...msg(1000),folder:{id:'sub1',accountId:'a'}});const r=await f.e.sweepAll();assert.ok(r.scanned>500);assert.equal(r.queued,1);assert.ok(f.e.pending.has(1000));});
test('account sweep does not depend on the old source folder id',async()=>{const f=fixture();f.e.config.rules=[C.validateRule({...base(),scope:'account',sourceAccount:'a',source:'deleted-folder'})];f.api.folders.get=async id=>{if(id==='deleted-folder')throw Error('gone');return {id,accountId:'a',name:id,specialUse:[]};};const r=await f.e.sweepAll();assert.ok(r.searchedFolders>0);assert.equal(f.e.fault,'');});
test('old config enables automatic text log on migration',()=>{const raw=C.defaults();delete raw.fileLog;assert.equal(C.config(raw).fileLog,true);});
test('error diagnostics survive log cleaning',()=>{const e=C.event('error',0,Date.now(),'motor_stoppad code=sweep_error');assert.equal(C.cleanLogs([e])[0].data.detail,'motor_stoppad code=sweep_error');});
test('sweep interval accepts 15 minute steps',()=>{assert.equal(C.config({...C.defaults(),sweepMinutes:15}).sweepMinutes,15);assert.throws(()=>C.config({...C.defaults(),sweepMinutes:20}));});
test('new unread inbox mail moves directly even in read mode',async()=>{const f=fixture();const incoming={...msg(5),read:false};f.messages.clear();f.messages.set(5,incoming);assert.equal(await f.e.newInboxMessages([incoming]),1);await f.e.tick();assert.equal(f.e.stats.moved,1);});
test('onMoved confirms move when Thunderbird recalculates message size in target folder',async()=>{
 const f=fixture();
 f.api.messages.move=async(ids,target)=>{
  const old=structuredClone(f.messages.get(ids[0])),m={...old,id:ids[0]+1000,size:old.size+47,folder:{id:target,accountId:'a'}};
  f.messages.delete(ids[0]);f.messages.set(m.id,m);
  await f.e.onMoved({messages:[old]},{messages:[m]});
 };
 await f.ready();
 assert.equal(f.e.stats.moved,1);assert.equal(f.e.fault,'');assert.equal(f.e.blocked(),0);
});
test('IMAP move without onMoved event is confirmed via folder verification',async()=>{
 const f=fixture();
 f.api.messages.move=async(ids,target)=>{
  const old=structuredClone(f.messages.get(ids[0])),m={...old,id:ids[0]+1000,size:old.size+12,folder:{id:target,accountId:'a'}};
  f.messages.delete(ids[0]);f.messages.set(m.id,m);
 };
 await f.ready();
 assert.equal(f.e.stats.moved,1);assert.equal(f.e.fault,'');assert.equal(f.e.blocked(),0);
});
test('restart preserves uncertain attempted record even when target seems present',async()=>{
 const f=fixture({noAck:true});await f.ready();assert.equal(f.e.blocked(),1);
 const g=fixture();
 const old=g.messages.get(1);g.messages.delete(1);g.messages.set(1001,{...old,id:1001,size:old.size+32,folder:{id:'archive',accountId:'a'}});
 await g.e.restore(f.e.recordList());
 assert.equal(g.e.blocked(),1);assert.equal(g.e.fault,'uncertain_move');assert.equal(g.e.failure.called,null);
});
test('sweepAll picks up unread matching mail in real inbox when newInboxDirect is enabled',async()=>{
 const f=fixture();
 f.api.accounts.list=async()=>[{id:'a',rootFolder:{id:'root',accountId:'a',isRoot:true,subFolders:[{id:'inbox',accountId:'a',name:'Inkorg',specialUse:['inbox']},{id:'archive',accountId:'a',name:'Arkiv',specialUse:[]}]}}];
 f.messages.clear();f.messages.set(9117,{...msg(9117),read:false});
 const r=await f.e.sweepAll();
 assert.equal(r.queued,1);await f.e.tick();assert.equal(f.e.stats.moved,1);
});
test('failed message lookup is unknown, not proof that message vanished',async()=>{
 const f=fixture();await f.e.enqueue(msg(1));await f.e.tick();
 f.messages.delete(1);f.advance();await f.e.tick();
 assert.equal(f.e.fault,'move_error');assert.equal(f.e.failure.phase,'message_read');assert.equal(f.e.failure.called,false);assert.equal(f.e.pending.size,0);
});
test('rule readFilter supports read, unread, both and default',()=>{
 for(const rf of ['default','read','unread','both'])assert.equal(C.validateRule({...base(),readFilter:rf}).readFilter,rf);
 assert.throws(()=>C.validateRule({...base(),readFilter:'invalid'}));
});
test('rule with readFilter=both moves both unread and read mail immediately',async()=>{
 const f=fixture();f.e.config.rules=C.validateRules([{...base(),id:'r-both',readFilter:'both'}]);
 const unreadMsg={...msg(10),read:false};
 const readMsg={...msg(11),read:true};
 f.messages.clear();f.messages.set(10,unreadMsg);f.messages.set(11,readMsg);
 const r=await f.e.sweepAll();
 assert.equal(r.queued,2);
 await drain(f.e);
 assert.equal(f.e.stats.moved,2);
});
test('rule with readFilter=unread moves only unread mail and skips read mail',async()=>{
 const f=fixture();f.e.config.newInboxDirect=false;f.e.config.rules=C.validateRules([{...base(),id:'r-unread',readFilter:'unread'}]);
 const unreadMsg={...msg(20),read:false};
 const readMsg={...msg(21),read:true};
 f.messages.clear();f.messages.set(20,unreadMsg);f.messages.set(21,readMsg);
 const r=await f.e.sweepAll();
 assert.equal(r.queued,1);
 await f.e.tick();
 assert.equal(f.e.stats.moved,1);
 assert.equal(f.messages.get(21)?.folder.id,'inbox');
});
test('rule with readFilter=read skips unread mail even when newInboxDirect is enabled',async()=>{
 const f=fixture();f.e.config.newInboxDirect=true;f.e.config.rules=C.validateRules([{...base(),id:'r-read',readFilter:'read'}]);
 const unreadMsg={...msg(30),read:false};
 f.messages.clear();f.messages.set(30,unreadMsg);
 assert.equal(await f.e.newInboxMessages([unreadMsg]),0);
 const r=await f.e.sweepAll();
 assert.equal(r.queued,0);
 f.messages.set(30,{...unreadMsg,read:true});
 await f.e.readChanged(f.messages.get(30),{read:true},{read:false});
 await f.e.tick();f.advance();await f.e.tick();
 assert.equal(f.e.stats.moved,1);
});
test('multiple rules with different readFilter settings route unread and read mail to separate folders',async()=>{
 const f=fixture();
 f.e.config.newInboxDirect=false;
 f.e.config.rules=C.validateRules([
  {...base(),id:'r1',name:'Olästa fakturor',target:'brt',readFilter:'unread'},
  {...base(),id:'r2',name:'Lästa fakturor',target:'archive',readFilter:'read'}
 ]);
 const mUnread={...msg(40),read:false};
 const mRead={...msg(41),read:true};
 f.messages.clear();f.messages.set(40,mUnread);f.messages.set(41,mRead);
 await f.e.sweepAll();
 await f.e.tick();f.advance();await f.e.tick();
 assert.equal(f.e.stats.moved,2);
 const movedFolders=[...f.messages.values()].map(m=>m.folder.id).sort();
 assert.deepEqual(movedFolders,['archive','brt']);
});
test('rule unreadAction supports default, keep, window and read',()=>{
 for(const ua of ['default','keep','window','read'])assert.equal(C.validateRule({...base(),unreadAction:ua}).unreadAction,ua);
 assert.throws(()=>C.validateRule({...base(),unreadAction:'invalid'}));
});
test('hung background tab is unknown and defers instead of permitting a move',async()=>{
 const f=fixture();
 f.e.hooks.displayTimeout=20;
 f.api.messageDisplay.getDisplayedMessages=async id=>{if(id===8)return new Promise(()=>{});return [];};
 await f.ready();
 assert.equal(f.e.stats.moved,0);assert.equal(f.api.calls.length,0);
 assert.equal(f.e.fault,'');assert.equal(f.e.pending.size,1);assert(f.e.displayFailures>=1);
});
test('tick processes pending messages even when sweeping counter is non-zero',async()=>{
 const f=fixture({moveMode:'direct'});
 await f.e.enqueue(msg(1));
 f.e.sweeping=1;
 await f.e.tick();
 assert.equal(f.e.stats.moved,1);
});
test('sweepRule silently skips already queued messages without spamming debug log',async()=>{
 const f=fixture({moveMode:'direct'});
 f.messages.clear();f.messages.set(5,msg(5));
 await f.e.catchUp('rule1');
 f.debugs.length=0;
 await f.e.catchUp('rule1');
 assert.equal(f.debugs.filter(d=>d.includes('redan hanterad eller köad')).length,0);
});
test('sweepRule deduplicates folders when both rootFolder and folders are populated and moves on first tick',async()=>{
 const f=fixture();
 const sub=[{id:'inbox',accountId:'a',name:'Inkorg',specialUse:['inbox']},{id:'archive',accountId:'a',name:'Arkiv',specialUse:[]}];
 f.api.accounts.list=async()=>[{id:'a',rootFolder:{id:'root',accountId:'a',isRoot:true,subFolders:sub},folders:sub}];
 f.messages.clear();f.messages.set(5,msg(5));
 const r=await f.e.catchUp('rule1');
 assert.equal(r.searchedFolders,1);
 assert.equal(r.queued,1);
 await f.e.tick();
 assert.equal(f.e.stats.moved,1);
});
test('unmovable subfolder message from sweep is dropped without stopping other queued messages',async()=>{
 const f=fixture();
 f.api.folders.getFolderCapabilities=async id=>({canAddMessages:true,canDeleteMessages:id!=='sub1'});
 f.messages.clear();
 f.messages.set(8,{...msg(8),folder:{id:'sub1',accountId:'a'}});
 f.messages.set(9,{...msg(9),folder:{id:'inbox',accountId:'a'}});
 await f.e.catchUp('rule1');
 await drain(f.e);
 assert.equal(f.e.fault,'');
 assert.equal(f.e.stats.moved,1);
 assert.equal(f.e.faultHolds.get('folder:sub1').phase,'source_capabilities');
});
test('sweepRule moves messages concurrently while building the queue and drains when reaching 100 in queue',async()=>{
 const f=fixture();
 delete f.e.hooks.ackTimeout;f.e.hooks.moveGapMs=0;
 f.messages.clear();
 let movedDuringEnqueue=0;
 const origMove=f.api.messages.move;
 f.api.messages.move=async(ids,target,opts)=>{
  if(f.e.sweeping>0)movedDuringEnqueue++;
  return origMove(ids,target,opts);
 };
 for(let i=1;i<=125;i++)f.messages.set(i,msg(i));
 const r=await f.e.catchUp('rule1');
 await drain(f.e);
 assert.equal(r.queued,125);
 assert.equal(r.deferred,0);
  assert.ok(movedDuringEnqueue>0,'moves should happen concurrently while sweepRule is still building the queue');
  assert.equal(f.e.stats.moved,125);
  assert.equal(f.e.pending.size,0);
});

test('folder cache skips empty folders without querying them',async()=>{
 const f=fixture({folderInfo:true});
 const queried=[],query=f.api.messages.query;
 f.api.messages.query=async q=>{queried.push(q.folderId);return query(q);};
 const r=await f.e.catchUp('rule1');
 assert.equal(r.emptyFolders,4);
 assert.equal(r.searchedFolders,1);
 assert.deepEqual(queried,['inbox']);
 assert.ok(f.api.infoCalls.includes('other'));
});

test('folder cache skips unchanged folders without hits on the next sweep',async()=>{
 const f=fixture({folderInfo:true});
 f.messages.set(9,{...msg(9),subject:'Hej',author:'x@other.invalid',folder:{id:'brt',accountId:'a'}});
 const queried=[],query=f.api.messages.query;
 f.api.messages.query=async q=>{queried.push(q.folderId);return query(q);};
 const first=await f.e.catchUp('rule1');
 assert.ok(first.searchedFolders>=2);
 assert.equal(first.cachedFolders,0);
 const before=queried.filter(id=>id==='brt').length;
 const second=await f.e.catchUp('rule1');
 assert.ok(second.cachedFolders>=1);
 assert.equal(queried.filter(id=>id==='brt').length,before);
 assert.equal(second.scanned,0);
 assert.equal(second.queued,0);
});

test('folder cache is invalidated when the engine sees new mail, moves or reads',async()=>{
 const f=fixture({folderInfo:true});
 f.messages.set(9,{...msg(9),subject:'Hej',author:'x@other.invalid',folder:{id:'brt',accountId:'a'}});
 await f.e.catchUp('rule1');
 assert.equal((await f.e.catchUp('rule1')).cachedFolders,2);
 f.e.invalidateFolders();
 const after=await f.e.catchUp('rule1');
 assert.equal(after.cachedFolders,0);
 assert.ok(after.searchedFolders>=2);
 f.e.config.dryRun=false;
 f.e.folderCache.set('third',{total:1,unread:0,scanned:true,rulesVersion:f.e.config.rulesVersion});
 await drain(f.e);
 assert.ok(f.e.stats.moved>=1,'flytten gjordes');
 assert.equal(f.e.folderCache.has('inbox'),false,'källmappen glöms efter en bekräftad flytt');
 assert.equal(f.e.folderCache.has('archive'),false,'målmappen glöms efter en bekräftad flytt');
 assert.ok(f.e.folderCache.has('third'),'orörda mappar står kvar i cachen');
});

test('1.0.54: cachen glöms per mapp – okänt id eller inget id glömmer allt',()=>{
 const f=fixture({folderInfo:true});
 const fill=()=>{for(const id of ['inbox','brt','third'])f.e.folderCache.set(id,{total:1,unread:0,scanned:true,rulesVersion:f.e.config.rulesVersion});};
 fill();f.e.invalidateFolders(['brt']);
 assert.deepEqual([...f.e.folderCache.keys()].sort(),['inbox','third']);
 fill();f.e.invalidateFolders([undefined]);assert.equal(f.e.folderCache.size,0,'okänt mapp-id: allt glöms');
 fill();f.e.invalidateFolders([]);assert.equal(f.e.folderCache.size,0,'tom lista: allt glöms');
 fill();f.e.invalidateFolders();assert.equal(f.e.folderCache.size,0,'utan argument: allt glöms');
 assert.equal(f.e.folderGap(),0,'ingen mapp-paus i tester');
 const g=new Engine({},C.defaults(),{});assert.equal(g.folderGap(),500,'en kort paus mellan mapparna i drift');
});

test('1.0.54: läsändring och nytt mejl glömmer bara den egna mappen',async()=>{
 const f=fixture({folderInfo:true});
 const fill=()=>{for(const id of ['inbox','brt','third'])f.e.folderCache.set(id,{total:1,unread:0,scanned:true,rulesVersion:f.e.config.rulesVersion});};
 fill();await f.e.readChanged({...msg(),folder:{id:'brt',accountId:'a'}},{read:true},{read:false});
 assert.equal(f.e.folderCache.has('brt'),false);assert.ok(f.e.folderCache.has('inbox')&&f.e.folderCache.has('third'));
 fill();await f.e.newInboxMessages([{...msg(5),folder:{id:'inbox',accountId:'a'}}]);
 assert.equal(f.e.folderCache.has('inbox'),false);assert.ok(f.e.folderCache.has('brt')&&f.e.folderCache.has('third'));
});

const slowGet=f=>{f.e.withTimeout=(p,ms,on)=>Engine.prototype.withTimeout.call(f.e,p,Math.min(ms,20),on);};
test('1.0.54: mejl som inte läses i tid väntar och provas igen – bevakningen stoppas inte',async()=>{
 const f=fixture({moveMode:'direct'});f.e.hooks.readRetryMs=[1000,2000,3000,4000];
 await f.e.enqueue(msg());f.advance(2100);
 const get=f.api.messages.get;let hang=true;
 f.api.messages.get=async id=>hang?new Promise(()=>{}):get(id);
 slowGet(f);
 await f.e.tick();
 assert.equal(f.e.fault,'','motorn är inte stoppad');
 assert.equal(f.e.pending.size,1,'jobbet ligger kvar');
 assert.equal(f.api.calls.length,0,'inget flyttat');
 assert.ok(f.logs.some(l=>JSON.stringify(l).includes('message_read')),'loggen säger varför');
 await f.e.tick();
 assert.equal([...f.e.pending.values()][0].readTimeouts,1,'väntetiden respekteras – inget nytt försök direkt');
 hang=false;f.advance(1100);f.e.withTimeout=Engine.prototype.withTimeout;
 await drain(f.e);f.advance(2100);await drain(f.e);
 assert.equal(f.api.calls.length,1,'flyttas när mejlet svarar igen');
 assert.equal(f.e.fault,'');
});

test('1.0.54: femte tidsgränsen i rad för samma mejl stoppar som förut',async()=>{
 const f=fixture({moveMode:'direct'});f.e.hooks.readRetryMs=[10,10,10,10];
 await f.e.enqueue(msg());f.advance(2100);
 f.api.messages.get=async()=>new Promise(()=>{});
 slowGet(f);
 for(let i=0;i<4;i++){await f.e.tick();assert.equal(f.e.fault,'','försök '+(i+1)+' stoppar inte');f.advance(2100);}
 await f.e.tick();
 assert.equal(f.e.fault,'move_error');assert.equal(f.e.failure?.phase,'message_read');assert.equal(f.api.calls.length,0);
});

test('en manuell körning läser om mappar som cachen annars hoppar över',async()=>{
 const f=fixture({folderInfo:true});
 f.messages.set(9,{...msg(9),subject:'Hej',author:'x@other.invalid',folder:{id:'brt',accountId:'a'}});
 await f.e.catchUp('rule1');
 const cached=await f.e.catchUp('rule1');
 assert.ok(cached.cachedFolders>=1,'cachen hoppar över oförändrade mappar');
 const forced=await f.e.sweepAll({force:true});
 assert.equal(forced.cachedFolders,0,'en tvingad körning hoppar inte över något på grund av cachen');
 assert.ok(forced.searchedFolders>=2);
 assert.ok(forced.scanned>=cached.scanned);
 assert.deepEqual(f.api.calls,[]);
});

test('folder info failure falls back to a normal scan',async()=>{
 const f=fixture({folderInfoReject:true});
 const r=await f.e.catchUp('rule1');
 assert.equal(r.emptyFolders,0);
 assert.equal(r.cachedFolders,0);
 assert.ok(r.searchedFolders>=5);
 assert.equal(f.e.fault,'');
});

test('folder cache counters report hits and misses',async()=>{
 const f=fixture({folderInfo:true});
 await f.e.catchUp('rule1');
 assert.ok(f.e.cacheStats.misses>=1);
 f.messages.clear();
 f.messages.set(9,{...msg(9),subject:'Hej',author:'x@other.invalid',folder:{id:'brt',accountId:'a'}});
 await f.e.catchUp('rule1');
 const hits=f.e.cacheStats.hits;
 await f.e.catchUp('rule1');
 assert.ok(f.e.cacheStats.hits>hits);
});

test('seasonOf maps the calendar to the four seasons',()=>{
 const monthOf=m=>C.seasonOf(new Date(Date.UTC(2026,m,15)));
 assert.deepEqual([0,1,11].map(m=>C.seasonOf(new Date(Date.UTC(2026,m,15)))),['winter','winter','winter']);
 assert.deepEqual([2,3,4].map(monthOf),['spring','spring','spring']);
 assert.deepEqual([5,6,7].map(monthOf),['summer','summer','summer']);
 assert.deepEqual([8,9,10].map(monthOf),['autumn','autumn','autumn']);
 assert.equal(C.seasonOf('2026-10-12T08:00:00Z'),'autumn');
 assert.equal(C.seasonOf('inte-ett-datum'),C.seasonOf());
 assert.deepEqual([...C.SEASONS],['spring','summer','autumn','winter']);
});

test('suggestFrom groups inbox mail by domain and ignores covered domains',()=>{
 const inbox={id:'inbox',accountId:'a'};
 const list=[
  {author:'Faktura <faktura@fortnox.se>',subject:'Faktura 1042',folder:inbox},
  {author:'Faktura <faktura@fortnox.se>',subject:'Faktura 1043',folder:inbox},
  {author:'Klarna <order@klarna.se>',subject:'Order 5',folder:inbox},
  {author:'Klarna <order@klarna.se>',subject:'Order 6',folder:inbox},
  {author:'Klarna <order@klarna.se>',subject:'Order 7',folder:inbox},
  {author:'Ensamt <en@enskild.se>',subject:'Hej',folder:inbox},
  {author:'trasig-adress',subject:'Hej',folder:inbox}
 ];
 const out=C.suggestFrom(list,{minCount:2});
 assert.deepEqual(out.map(s=>s.domain),['klarna.se','fortnox.se']);
 assert.equal(out[0].count,3);
 assert.equal(out[0].subject,'Order 5');
 assert.equal(out[0].sender,'order@klarna.se');
 const covered=C.suggestFrom(list,{minCount:2,rules:[C.validateRule({id:'r1',name:'Fortnox',enabled:true,source:'inbox',sourceAccount:'a',scope:'account',target:'archive',match:'all',conditions:[{field:'domain',op:'equals',value:'fortnox.se'}]})]});
 assert.deepEqual(covered.map(s=>s.domain),['klarna.se']);
 assert.equal(C.suggestFrom(list,{minCount:2,limit:1}).length,1);
 assert.deepEqual(C.suggestFrom(null),[]);
});

/* ===== Årsmappar: arkivera tidigare år i Arkiv/<år>, aldrig olästa ===== */
const yearRule=over=>({...base(),id:'years',name:'Årsarkiv',target:'archive',match:'all',readFilter:'read',yearFolders:true,
 conditions:[{field:'date',op:'before',value:'2026'}],...over});
const oldMsg=(id,year,read=true)=>({...msg(id),read,date:new Date(year+'-04-02T08:00:00Z')});
const folderOf=(f,headerMessageId)=>[...f.messages.values()].find(m=>m.headerMessageId===headerMessageId)?.folder?.id;

test('date before year matches previous years but not the current one',()=>{
 const r=C.validateRule({...base(),conditions:[{field:'date',op:'before',value:'2026'}]});
 const at=y=>({...msg(),date:new Date(y+'-06-01T00:00:00Z')});
 assert.equal(C.match(r,at(2025)),true);
 assert.equal(C.match(r,at(2023)),true);
 assert.equal(C.match(r,at(2026)),false);
});

test('date older and newer count days from now',()=>{
 const now=Date.parse('2026-10-12T00:00:00Z');
 const older=C.validateRule({...base(),conditions:[{field:'date',op:'older',value:'90'}]});
 const newer=C.validateRule({...base(),conditions:[{field:'date',op:'newer',value:'30'}]});
 const days=n=>({...msg(),date:new Date(now-n*86400000)});
 assert.equal(C.match(older,days(91),false,false,now),true);
 assert.equal(C.match(older,days(89),false,false,now),false);
 assert.equal(C.match(newer,days(10),false,false,now),true);
 assert.equal(C.match(newer,days(40),false,false,now),false);
 assert.equal(C.match(older,{...msg(),date:'inte-ett-datum'}),false);
});

test('size conditions use kilobytes and recipients are matched',()=>{
 const big=C.validateRule({...base(),conditions:[{field:'size',op:'larger',value:'100'}]});
 const small=C.validateRule({...base(),conditions:[{field:'size',op:'smaller',value:'100'}]});
 assert.equal(C.match(big,{...msg(),size:200*1024}),true);
 assert.equal(C.match(big,{...msg(),size:99*1024}),false);
 assert.equal(C.match(small,{...msg(),size:50*1024}),true);
 assert.equal(C.match(big,{...msg(),size:undefined}),false);
 const to=C.validateRule({...base(),conditions:[{field:'recipient',op:'contains',value:'faktura@'}]});
 assert.equal(C.match(to,{...msg(),recipients:['Faktura <faktura@x.se>']}),true);
 assert.equal(C.match(to,{...msg(),recipients:['annan@x.se']}),false);
 const cc=C.validateRule({...base(),conditions:[{field:'cc',op:'contains',value:'ekonomi@'}]});
 assert.equal(C.match(cc,{...msg(),ccList:['Ekonomi <ekonomi@x.se>']}),true);
 assert.equal(C.match(cc,{...msg(),ccList:[]}),false);
});

for(const bad of [{field:'size',op:'contains',value:'5'},{field:'size',op:'larger',value:'0'},{field:'size',op:'larger',value:'abc'},
 {field:'date',op:'equals',value:'2025'},{field:'date',op:'before',value:'20'},{field:'date',op:'older',value:'0'},
 {field:'recipient',op:'older',value:'5'},{field:'unknown',op:'contains',value:'x'}])test('reject condition '+JSON.stringify(bad),()=>assert.throws(()=>C.validateRule({...base(),conditions:[bad]})));

test('yearFolders flag is validated as a boolean',()=>{
 assert.equal(C.validateRule({...yearRule()}).yearFolders,true);
 assert.equal(C.validateRule({...base(),yearFolders:'ja'}).yearFolders,false);
 assert.equal(C.validateRule(base()).yearFolders,false);
 assert.equal(C.yearOf(oldMsg(1,2025)),2025);
 assert.equal(C.yearFolderName(oldMsg(1,2024)),'2024');
 assert.equal(C.yearFolderName({date:'trasigt'}),'');
});

test('year archive moves last year read mail into Arkiv/<year> and leaves unread and current year',async()=>{
 const f=fixture({yearFolders:true});
 f.e.config.rules=C.validateRules([yearRule()]);
 f.messages.clear();
 f.messages.set(1,oldMsg(1,2025,true));
 f.messages.set(2,oldMsg(2,2025,false));
 f.messages.set(3,oldMsg(3,2026,true));
 const r=await f.e.sweepAll();
 assert.equal(r.queued,1);
 assert.ok(f.api.created.some(c=>c.parentId==='archive'&&c.name==='2025'),'årsmappen 2025 skapas under Arkiv');
 assert.equal(f.e.recordList()[0].target,'year-2025');
 await f.e.tick();f.advance();await f.e.tick();
 assert.equal(folderOf(f,'fake-1@example.invalid'),'year-2025');
 assert.equal(folderOf(f,'fake-2@example.invalid'),'inbox','oläst mejl väntar');
 assert.equal(folderOf(f,'fake-3@example.invalid'),'inbox','årets mejl arkiveras inte');
 assert.equal(f.e.fault,'');
});

test('unread mail is archived only after it is read',async()=>{
 const f=fixture({yearFolders:true});
 f.e.config.rules=C.validateRules([yearRule()]);
 f.messages.clear();
 f.messages.set(2,oldMsg(2,2025,false));
 await f.e.sweepAll();
 assert.equal(f.e.pending.size,0);
 f.messages.get(2).read=true;
 await f.e.readChanged(f.messages.get(2),{read:true},{read:false});
 await f.e.tick();f.advance();await f.e.tick();
 assert.equal(folderOf(f,'fake-2@example.invalid'),'year-2025');
});

test('year archive reuses an existing year folder and creates no duplicate',async()=>{
 const f=fixture({yearFolders:true});
 f.api.addFolder('year-2024','2024','archive');
 f.e.config.rules=C.validateRules([yearRule({conditions:[{field:'date',op:'before',value:'2026'}]})]);
 f.messages.clear();
 f.messages.set(1,oldMsg(1,2024,true));
 const first=await f.e.sweepAll();
 f.messages.set(1,oldMsg(1,2024,true));
 const second=await f.e.sweepAll();
 assert.deepEqual(f.api.created,[],'ingen ny mapp skapas när årsmappen finns');
 assert.ok(first.cachedFolders+first.emptyFolders>=0);
 assert.equal(f.e.recordList().at(-1)?.target,'year-2024');
 assert.equal(second.queued,0,'redan köat mejl köas inte om');
});

test('mail already inside its year folder is not queued again',async()=>{
 const f=fixture({yearFolders:true});
 f.api.addFolder('year-2025','2025','archive');
 f.e.config.rules=C.validateRules([yearRule()]);
 f.messages.clear();
 f.messages.set(1,{...oldMsg(1,2025,true),folder:{id:'year-2025',accountId:'a',name:'2025'}});
 const r=await f.e.sweepAll();
 assert.equal(r.queued,0);
 assert.equal(f.e.pending.size,0);
 assert.equal(f.e.fault,'');
});

test('year archive falls back to the plain target folder when creation is denied',async()=>{
 const f=fixture({yearFolders:true,createReject:true});
 f.e.config.rules=C.validateRules([yearRule()]);
 f.messages.clear();
 f.messages.set(1,oldMsg(1,2025,true));
 const r=await f.e.sweepAll();
 assert.equal(r.queued,1);
 assert.equal(f.e.recordList()[0].target,'archive');
 await f.e.tick();f.advance();await f.e.tick();
 assert.equal(folderOf(f,'fake-1@example.invalid'),'archive');
 assert.equal(f.e.fault,'');
});

test('restored year folder job survives a restart when the year folder exists',async()=>{
 const f=fixture({yearFolders:true});
 f.e.config.rules=C.validateRules([yearRule()]);
 f.messages.clear();
 f.messages.set(1,oldMsg(1,2025,true));
 await f.e.sweepAll();
 const records=f.e.recordList();
 const g=fixture({yearFolders:true});
 g.e.config.rules=C.validateRules([yearRule()]);
 g.messages.clear();
 /* Samma Message-ID som i journalen – det är så återställningen hittar mejlet. */
 g.messages.set(77,{...oldMsg(77,2025,true),headerMessageId:records[0].headerMessageId});
 await g.api.folders.create('archive','2025');
 await g.e.restore(records);
 assert(g.e.pending.has(77),'jobbet återställs när årsmappen finns');
 await g.e.tick();g.advance();await g.e.tick();
 assert.equal(folderOf(g,records[0].headerMessageId),'year-2025');
});

test('year folder limit guards against runaway folder creation',async()=>{
 const f=fixture({yearFolders:true});
 f.e.config.rules=C.validateRules([yearRule({conditions:[{field:'date',op:'older',value:'1'}]})]);
 f.messages.clear();
 for(let i=1;i<=20;i++)f.messages.set(i,{...msg(i),date:new Date((2000+i)+'-04-02T08:00:00Z')});
 await f.e.sweepAll();
 assert.ok(f.api.created.length<=C.LIMITS.yearFolders,'högst '+C.LIMITS.yearFolders+' årsmappar skapas per session');
 assert.equal(f.e.fault,'');
});

test('yearNameOf godkänner bara riktiga årtal som årsmappenamn',()=>{
 assert.equal(C.yearNameOf('2025'),2025);
 assert.equal(C.yearNameOf(' 1999 '),1999);
 assert.equal(C.yearNameOf('1899'),0);
 assert.equal(C.yearNameOf('Arkiv'),0);
 assert.equal(C.yearNameOf('2025x'),0);
 assert.equal(C.yearNameOf(''),0);
 assert.equal(C.yearNameOf(null),0);
});

test('svepet räknar träffar och hoppar över målmappen helt',async()=>{
 const f=fixture();
 f.e.config.rules=C.validateRules([base()]);
 f.messages.clear();
 f.messages.set(1,{...msg(1),folder:{id:'archive',accountId:'a'}}); /* redan i målmappen – skannas inte */
 f.messages.set(2,msg(2));                                          /* ska flyttas */
 f.messages.set(3,{...msg(3),subject:'Hej'});                       /* matchar inte */
 const r=await f.e.sweepAll();
 assert.equal(r.scanned,2,'målmappen skannas aldrig');
 assert.equal(r.matched,1,'ett mejl matchade regeln');
 assert.equal(r.inTarget,0);
 assert.equal(r.queued,1);
 assert.equal(r.handled,0);
});

test('mejl som redan ligger i sin årsmapp räknas som klara i stället för att köas om',async()=>{
 const f=fixture({yearFolders:true});
 f.api.addFolder('year-2025','2025','archive');
 f.api.addFolder('other-2025','2025','other');
 f.e.config.rules=[C.validateRule(yearRule())];
 f.messages.clear();
 /* Samma år men i en mapp som heter 2025 någon annanstans: känns igen på namnet. */
 f.messages.set(1,{...oldMsg(1,2025,true),folder:{id:'other-2025',accountId:'a',name:'2025'}});
 /* Redan i årsmappen under målmappen: känns igen på mapp-id:t. */
 f.messages.set(2,{...oldMsg(2,2025,true),folder:{id:'year-2025',accountId:'a'}});
 const r=await f.e.sweepAll();
 assert.equal(r.matched,2);
 assert.equal(r.inTarget,2,'bägge ligger redan i en årsmapp');
 assert.equal(r.queued,0);
 assert.equal(f.api.created.length,0,'ingen ny årsmapp skapas för mejl som redan är arkiverat');
});

test('svepet skiljer på redan hanterade mejl och nya träffar',async()=>{
 const f=fixture();
 f.e.config.rules=C.validateRules([base()]);
 f.messages.clear();
 f.messages.set(1,msg(1));
 await f.e.sweepAll();                    /* första svepet köar mejlet */
 const r=await f.e.sweepAll();            /* andra svepet ser att det redan är köat */
 assert.equal(r.matched,1);
 assert.equal(r.handled,1);
 assert.equal(r.queued,0);
 assert.equal(r.inTarget,0);
});

test('inga årsmappar läggs inuti en målmapp som redan är en årsmapp',async()=>{
 const f=fixture({yearFolders:true});
 f.api.addFolder('year-2025','2025','archive');
 const rule=C.validateRule({...yearRule(),id:'nested',target:'year-2025'});
 f.e.config.rules=[rule];
 f.messages.clear();
 f.messages.set(1,oldMsg(1,2025,true));
 const target=await f.e.resolveTarget(rule,f.messages.get(1));
 assert.equal(target,'year-2025','Arkiv/2025 ska inte få en årsmapp inuti sig');
 assert.equal(f.api.created.length,0,'ingen ny mapp skapas');
});

test('year folders are optional and off unless the rule asks for them',async()=>{
 const f=fixture({yearFolders:true});
 f.e.config.rules=C.validateRules([{...base(),id:'plain',target:'archive'}]);
 assert.equal(f.e.config.rules[0].yearFolders,false,'årsmappar är avstängt som standard');
 f.messages.clear();
 f.messages.set(1,oldMsg(1,2025,true));
 const r=await f.e.sweepAll();
 assert.equal(r.queued,1);
 await f.e.tick();await f.e.tick();
 assert.equal(f.api.created.length,0,'ingen årsmapp skapas för en vanlig regel');
 assert.equal(f.e.stats.moved,1);
});

test('ticked box: readFilter=both moves unread mail outside the inbox too',async()=>{
 const f=fixture();
 f.e.config.rules=C.validateRules([{...base(),id:'r-both',readFilter:'both'}]);
 f.messages.clear();
 f.messages.set(1,{...msg(1),read:false,folder:{id:'sub1',accountId:'a'}});
 const r=await f.e.sweepAll();
 assert.equal(r.queued,1,'olästa mejl i undermappar flyttas när rutan är kryssad');
 await f.e.tick();f.advance();await f.e.tick();
 assert.equal(f.e.stats.moved,1);
 assert.equal(f.messages.get(1001).folder.id,'archive');
});

test('unticked box: readFilter=read leaves the same unread mail in place',async()=>{
 const f=fixture();
 f.e.config.rules=C.validateRules([{...base(),id:'r-read',readFilter:'read'}]);
 f.messages.clear();
 f.messages.set(1,{...msg(1),read:false,folder:{id:'sub1',accountId:'a'}});
 const r=await f.e.sweepAll();
 assert.equal(r.queued,0);
 assert.equal(f.api.calls.length,0);
 assert.equal(f.messages.get(1).folder.id,'sub1');
});

test('date before/after the current year follow the calendar instead of a fixed year',()=>{
 const before=C.validateRule({...base(),conditions:[{field:'date',op:'beforeThisYear',value:''}]});
 const after=C.validateRule({...base(),conditions:[{field:'date',op:'afterThisYear',value:''}]});
 assert.equal(before.conditions[0].value,'');
 const at=(y,now)=>({...msg(),date:new Date(y+'-06-01T00:00:00Z'),_now:now});
 const now2026=Date.UTC(2026,9,12),now2027=Date.UTC(2027,0,5);
 assert.equal(C.match(before,at(2025,now2026),false,false,now2026),true);
 assert.equal(C.match(before,at(2026,now2026),false,false,now2026),false);
 assert.equal(C.match(before,at(2026,now2027),false,false,now2027),true,'2026 blir tidigare år 2027');
 assert.equal(C.match(after,at(2027,now2026),false,false,now2026),true);
 assert.equal(C.match(after,at(2026,now2026),false,false,now2026),false);
});

test('diagnose explains why matching mail is not moved yet',async()=>{
 const f=fixture({yearFolders:true});
 f.api.addFolder('year-2025','2025','archive');
 f.e.config.rules=C.validateRules([yearRule()]);
 f.messages.clear();
 f.messages.set(1,oldMsg(1,2025,true));                                   /* redo att flyttas */
 f.messages.set(2,oldMsg(2,2025,false));                                  /* oläst – väntar */
 f.messages.set(3,{...oldMsg(3,2025,true),folder:{id:'year-2025',accountId:'a',name:'2025'}}); /* redan i årsmappen */
 f.messages.set(4,{...oldMsg(4,2026,true)});                              /* matchar inte villkoret */
 const r=await f.e.diagnose(C.validateRule(yearRule()));
 assert.equal(r.matched,3,'tre mejl matchar årsvillkoret');
 assert.equal(r.wouldMove,1);
 assert.equal(r.waitingUnread,1);
 assert.equal(r.alreadyInTarget,1);
 assert.equal(f.e.pending.size,0,'diagnosen köar ingenting');
 assert.equal(f.api.calls.length,0,'diagnosen flyttar ingenting');
 assert.equal(f.e.fault,'');
 assert.deepEqual(r.examples.map(e=>e.reason).sort(),['move','target','unread']);
});

test('diagnosen visar träffar per villkor så att ett dött villkor syns',async()=>{
 const f=fixture();
 const rule=C.validateRule({...base(),match:'all',conditions:[
  {field:'subject',op:'starts',value:'WordPress Alert'},
  {field:'subject',op:'contains',value:'Wordfence activity'},
  {field:'sender',op:'contains',value:'wordpress@limoeurope.com'}]});
 f.e.config.rules=[rule];
 f.messages.clear();
 f.messages.set(1,{...msg(1),author:'WordPress <wordpress@limoeurope.com>',subject:'Wordfence activity for 12 oct, 2026 on limoeurope.com'});
 const r=await f.e.diagnose(rule);
 assert.equal(r.matched,0,'alla villkor måste stämma och det första gör det aldrig');
 assert.equal(r.matchMode,'all');
 assert.deepEqual(r.conditions.map(c=>c.hits),[0,1,1]);
 assert.equal(r.conditions[0].field,'subject');
 assert.equal(r.anyMatched,1,'med ELLER skulle mejlet matcha');
 assert.equal(f.e.fault,'');
 assert.deepEqual(f.api.calls,[]);
});

test('diagnosen räknar mejl (inte villkor) som skulle matcha med ELLER',async()=>{
 const f=fixture();
 const rule=C.validateRule({...base(),match:'all',conditions:[
  {field:'subject',op:'contains',value:'Wordfence'},
  {field:'subject',op:'contains',value:'WordPress Alert'}]});
 f.e.config.rules=[rule];
 f.messages.clear();
 /* Ett mejl stämmer på båda villkoren, ett bara på det första, ett på inget. */
 f.messages.set(1,{...msg(1),subject:'Wordfence activity och WordPress Alert'});
 f.messages.set(2,{...msg(2),subject:'Wordfence activity for 12 oct'});
 f.messages.set(3,{...msg(3),subject:'Veckobrev från webbplatsen'});
 const r=await f.e.diagnose(rule);
 assert.equal(r.matched,1,'bara mejlet med båda orden klarar OCH');
 assert.deepEqual(r.conditions.map(c=>c.hits),[2,1]);
 assert.equal(r.anyMatched,2,'två unika mejl matchar minst ett villkor');
 assert.equal(r.unmatched,2);
 assert.deepEqual(f.api.calls,[]);
});

test('diagnosen visar samma siffra när regeln redan använder ELLER',async()=>{
 const f=fixture();
 const rule=C.validateRule({...base(),match:'any',conditions:[
  {field:'subject',op:'contains',value:'Wordfence'},
  {field:'subject',op:'contains',value:'WordPress Alert'}]});
 f.e.config.rules=[rule];
 f.messages.clear();
 f.messages.set(1,{...msg(1),subject:'Wordfence activity for 12 oct'});
 const r=await f.e.diagnose(rule);
 assert.equal(r.matchMode,'any');
 assert.equal(r.matched,1);
 assert.equal(r.anyMatched,r.matched);
 assert.deepEqual(f.api.calls,[]);
});

test('diagnosen visar vad som ligger i mapparna när inget matchar regeln',async()=>{
 const f=fixture();
 const rule=C.validateRule(base());
 f.e.config.rules=[rule];
 f.messages.clear();
 f.messages.set(1,{...msg(1),folder:{id:'inbox',accountId:'a'},author:'WordPress <wordpress@limoeurope.com>',subject:'Wordfence activity for 12 oct, 2026 on limoeurope.com'});
 f.messages.set(2,{...msg(2),folder:{id:'sub1',accountId:'a'},author:'Någon <nagon@annat.se>',subject:'Hej'});
 const r=await f.e.diagnose(rule);
 assert.equal(r.scanned,2);
 assert.equal(r.matched,0);
 assert.equal(r.unmatched,2);
 assert.equal(r.examples.length,0);
 assert.equal(r.near.length,2,'exempel på vad som finns i mapparna');
 assert.equal(r.near[0].inbox,true,'inkorgen visas först');
 assert.equal(r.near[0].domain,'limoeurope.com');
 assert.ok(r.near[0].subject.startsWith('Wordfence activity'));
 assert.deepEqual(f.api.calls,[],'diagnosen flyttar fortfarande ingenting');
});

test('diagnose works even when the engine is paused or in test mode',async()=>{
 const f=fixture({yearFolders:true,dryRun:true});
 f.e.config.rules=C.validateRules([yearRule()]);
 f.messages.clear();
 f.messages.set(1,oldMsg(1,2025,true));
 f.e.config.paused=true;
 const r=await f.e.diagnose(C.validateRule(yearRule()));
 assert.equal(r.wouldMove,1,'diagnosen räknar även när bevakningen är pausad');
 assert.equal(r.paused,true);
 assert.equal(r.dryRun,true);
 assert.equal(r.engineEnabled,false);
});

test('diagnose reports already queued mail separately',async()=>{
 const f=fixture({yearFolders:true});
 f.e.config.rules=C.validateRules([yearRule()]);
 f.messages.clear();
 f.messages.set(1,oldMsg(1,2025,true));
 await f.e.catchUp('years');
 const r=await f.e.diagnose(C.validateRule(yearRule()));
 assert.equal(r.alreadyQueued,1);
 assert.equal(r.wouldMove,0);
});

test('year template rule uses the rolling year condition',async()=>{
 const f=fixture({yearFolders:true});
 f.e.config.rules=C.validateRules([yearRule({conditions:[{field:'date',op:'beforeThisYear',value:''}]})]);
 f.messages.clear();
 f.messages.set(1,oldMsg(1,2025,true));
 f.messages.set(2,oldMsg(2,2027,true));
 const r=await f.e.sweepAll();
 assert.equal(r.queued,1,'bara tidigare år arkiveras');
 assert.equal(f.e.recordList()[0].target,'year-2025');
 assert.equal(f.e.fault,'');
});

test('shouldOpenWindow suppresses popups during a batch sweep',()=>{
 assert.equal(C.shouldOpenWindow({action:'window',pending:1,sweeping:0,openWindow:true}),true);
 assert.equal(C.shouldOpenWindow({action:'window',pending:1,sweeping:1,openWindow:true}),false);
 assert.equal(C.shouldOpenWindow({action:'window',pending:0,fromSweep:true}),false);
 assert.equal(C.shouldOpenWindow({action:'window',pending:4}),false);
 assert.equal(C.shouldOpenWindow({action:'default',openWindow:true,pending:1}),true);
 assert.equal(C.shouldOpenWindow({action:'default',openWindow:false,pending:1}),false);
 assert.equal(C.shouldOpenWindow({action:'keep',pending:0}),false);
 assert.equal(C.shouldOpenWindow({action:'read',pending:0}),false);
 assert.equal(C.shouldOpenWindow({}),true);
 assert.equal(C.shouldOpenWindow({action:'window',pending:null,sweeping:null}),true);
});





/* ===== ⚡ Snabbregeln: ett val i stället för handskrivna villkor ===== */

test('choiceCondition gör rätt villkor av det användaren pekar på',()=>{
 assert.deepEqual(C.choiceCondition({field:'domain',value:'klarna.se'}),{field:'domain',op:'equals',value:'klarna.se'});
 assert.deepEqual(C.choiceCondition({field:'domain',value:'klarna'}),{field:'sender',op:'contains',value:'klarna'});
 assert.deepEqual(C.choiceCondition({field:'sender',value:'order@klarna.se'}),{field:'sender',op:'equals',value:'order@klarna.se'});
 assert.deepEqual(C.choiceCondition({field:'sender',value:'klarna'}),{field:'sender',op:'contains',value:'klarna'});
 assert.deepEqual(C.choiceCondition({field:'subject',value:'Faktura'}),{field:'subject',op:'contains',value:'Faktura'});
 assert.deepEqual(C.choiceCondition({field:'subject',value:'  Faktura  '}),{field:'subject',op:'contains',value:'Faktura'},'blanksteg städas bort');
 assert.deepEqual(C.choiceCondition({field:'nonsense',value:'x.se'}),{field:'domain',op:'equals',value:'x.se'},'okänt fält blir avsändardomän');
 assert.throws(()=>C.choiceCondition({field:'domain',value:'   '}),e=>e.code==='bad_value');
 assert.throws(()=>C.choiceCondition({field:'domain',value:''}),e=>e.code==='bad_value');
});

test('ruleFromChoice ger en komplett, giltig regel med förnuftiga standardval',()=>{
 const rule=C.ruleFromChoice({field:'domain',value:'klarna.se',target:'fin',source:'inbox',sourceAccount:'a'});
 assert.deepEqual(C.validateRule(rule),rule,'regeln klarar valideringen');
 assert.equal(rule.enabled,true);
 assert.equal(rule.scope,'account');
 assert.equal(rule.match,'any');
 assert.equal(rule.name,'klarna.se','namnet blir valet när inget annat anges');
 assert.equal(rule.readFilter,'both','olästa mejl flyttas direkt som standard');
 assert.equal(rule.unreadAction,'keep');
 assert.equal(rule.yearFolders,false,'årsmappar är fortfarande avstängt som standard');
 assert.ok(/^[a-zA-Z0-9_-]+$/.test(rule.id),'id:t är giltigt: '+rule.id);
 const readOnly=C.ruleFromChoice({field:'subject',value:'Kvitto',target:'fin',source:'inbox',sourceAccount:'a',moveUnread:false,openWindow:true});
 assert.equal(readOnly.readFilter,'read','omarkerad ruta väntar på läsning');
 assert.equal(readOnly.unreadAction,'window');
 assert.equal(readOnly.name,'Kvitto');
 assert.throws(()=>C.ruleFromChoice({field:'domain',value:'x.se',target:'',source:'inbox',sourceAccount:'a'}),e=>e.code==='choose_target');
 assert.throws(()=>C.ruleFromChoice({field:'domain',value:'x.se',target:'fin',source:'',sourceAccount:'a'}),e=>e.code==='choose_source');
});

test('countMatches räknar mejl, inte villkor',()=>{
 const messages=[
  {author:'Order <order@klarna.se>',subject:'Order bekräftad',folder:{id:'i'}},
  {author:'Order <order@klarna.se>',subject:'Order skickad',folder:{id:'i'}},
  {author:'Faktura <faktura@fortnox.se>',subject:'Faktura 1042',folder:{id:'i'}}];
 assert.equal(C.countMatches(messages,C.choiceRule({field:'domain',value:'klarna.se'})),2);
 assert.equal(C.countMatches(messages,C.choiceRule({field:'domain',value:'klarna'})),2,'löst ord i avsändaren fångar samma mejl');
 assert.equal(C.countMatches(messages,C.choiceRule({field:'subject',value:'Order'})),2);
 assert.equal(C.countMatches(messages,C.choiceRule({field:'domain',value:'finns-inte.se'})),0);
 assert.equal(C.countMatches([],C.choiceRule({field:'domain',value:'klarna.se'})),0);
 assert.equal(C.countMatches(messages,{conditions:[]}),0,'utan villkor räknas ingenting');
});

test('countHits räknar rätt konto och håller reda på olästa',()=>{
 const rule=C.choiceRule({field:'domain',value:'klarna.se'});
 const messages=[
  {author:'Order <order@klarna.se>',subject:'Order',folder:{id:'i',accountId:'a'},read:true},
  {author:'Order <order@klarna.se>',subject:'Order',folder:{id:'i',accountId:'a'},read:false},
  {author:'Order <order@klarna.se>',subject:'Order',folder:{id:'j',accountId:'b'},read:true},
  {author:'Order <order@klarna.se>',subject:'Order',folder:{id:'j',accountId:'b'},read:false}];
 assert.deepEqual(C.countHits(messages,rule),{matched:4,unread:2,read:2},'utan konto räknas allt');
 assert.deepEqual(C.countHits(messages,rule,{accountId:'a'}),{matched:2,unread:1,read:1},'kontot styr siffran');
 assert.deepEqual(C.countHits(messages,rule,{accountId:'c'}),{matched:0,unread:0,read:0},'okänt konto ger noll');
 assert.deepEqual(C.countHits(messages,{conditions:[]}),{matched:0,unread:0,read:0},'utan villkor räknas ingenting');
 assert.deepEqual(C.countHits([],rule,{accountId:'a'}),{matched:0,unread:0,read:0});
});

test('inboxHints föreslår återkommande avsändare och vanliga ämnesord',()=>{
 const messages=[
  {author:'Order <order@klarna.se>',subject:'Order bekräftad 88213',folder:{id:'i'}},
  {author:'Order <order@klarna.se>',subject:'Din order har skickats',folder:{id:'i'}},
  {author:'Order <order@klarna.se>',subject:'Order levererad',folder:{id:'i'}},
  {author:'Faktura <faktura@fortnox.se>',subject:'Faktura 1042',folder:{id:'i'}}];
 const hints=C.inboxHints(messages,{});
 assert.deepEqual(hints.senders.map(x=>x.domain),['klarna.se'],'minst två mejl krävs för ett förslag');
 assert.equal(hints.senders[0].count,3);
 assert.equal(hints.senders[0].sender,'order@klarna.se');
 assert.ok(!hints.words.some(w=>w.word==='klarna'),'avsändarens namn föreslås inte som ämnesord');
 assert.deepEqual(hints.words.map(w=>w.word),['order'],'bara ord som återkommer');
 assert.equal(hints.words[0].count,3);
 assert.ok(typeof hints.words[0].subject==='string'&&hints.words[0].subject.length>0,'exempelämne följer med');
});

test('inboxHints föreslår inte sådant som redan har en regel',()=>{
 const messages=[
  {author:'Order <order@klarna.se>',subject:'Order bekräftad',folder:{id:'i'}},
  {author:'Order <order@klarna.se>',subject:'Order skickad',folder:{id:'i'}},
  {author:'Order <order@klarna.se>',subject:'Order levererad',folder:{id:'i'}}];
 const rules=[
  C.validateRule({id:'r1',name:'Klarna',enabled:true,source:'i',target:'t',match:'all',conditions:[{field:'domain',op:'equals',value:'klarna.se'}],branches:[]}),
  C.validateRule({id:'r2',name:'Order',enabled:true,source:'i',target:'t2',match:'all',conditions:[{field:'subject',op:'contains',value:'Order'}],branches:[]})];
 const hints=C.inboxHints(messages,{rules});
 assert.deepEqual(hints.senders,[],'avsändaren har redan en regel');
 assert.deepEqual(hints.words,[],'ämnesordet ingår redan i en regel');
 const off=C.inboxHints(messages,{rules:rules.map(r=>({...r,enabled:false}))});
 assert.equal(off.senders.length,1,'en avstängd regel blockerar inget förslag');
 assert.equal(off.words.length,1,'en avstängd regel blockerar inget ämnesord');
});

test('suggestWords filtrerar bort stoppord och korta ord',()=>{
 const messages=Array.from({length:4},(_,i)=>({author:`A <a${i}@exempel.se>`,subject:'Din nya faktura för dig och mig',folder:{id:'i'}}));
 const words=C.inboxHints(messages,{wordMinCount:2}).words.map(w=>w.word);
 assert.ok(words.includes('faktura'));
 for(const stop of ['din','och','för','dig','nya'])assert.ok(!words.includes(stop),'stoppordet '+stop+' ska inte föreslås');
 assert.ok(!words.includes('mig')||'mig'.length>=4,'för korta ord tas bort');
});

/* ===== Importera domäner/adresser till en befintlig regel ===== */

test('importedCondition väljer rätt villkor för adress, domän och löst ord',()=>{
 assert.deepEqual(C.importedCondition('order@klarna.se'),{field:'sender',op:'equals',value:'order@klarna.se'});
 assert.deepEqual(C.importedCondition('KLARNA.SE'),{field:'domain',op:'equals',value:'KLARNA.SE'});
 assert.deepEqual(C.importedCondition('klarna'),{field:'sender',op:'contains',value:'klarna'});
 assert.deepEqual(C.importedCondition('mailto:info@exempel.se'),{field:'sender',op:'equals',value:'info@exempel.se'});
 assert.deepEqual(C.importedCondition(' <Viktigt@Exempel.se> '),{field:'sender',op:'equals',value:'Viktigt@Exempel.se'});
 assert.throws(()=>C.importedCondition('   '),e=>e.code==='bad_value');
 assert.equal(C.looksLikeEmail('a@b.se'),true);
 assert.equal(C.looksLikeEmail('a@b'),false);
 assert.equal(C.looksLikeDomain('a.b.se'),true);
 assert.equal(C.looksLikeDomain('localhost'),false);
});

test('parseImportList delar upp en inklistrad lista och hoppar över dubbletter',()=>{
 const one=C.parseImportList('klarna.se');
 assert.deepEqual(one.conditions,[{field:'domain',op:'equals',value:'klarna.se'}]);
 assert.equal(one.skipped,0);
 const many=C.parseImportList('klarna.se, order@fortnox.se\nWordfence ;  nyheter@klarna.se\nklarna.se');
 assert.deepEqual(many.conditions,[
  {field:'domain',op:'equals',value:'klarna.se'},
  {field:'sender',op:'equals',value:'order@fortnox.se'},
  {field:'sender',op:'contains',value:'Wordfence'},
  {field:'sender',op:'equals',value:'nyheter@klarna.se'}]);
 assert.equal(many.skipped,1,'dubbletten räknas, inte tystas');
 assert.deepEqual(C.parseImportList('').conditions,[]);
 assert.deepEqual(C.parseImportList('   ,  ;  ').conditions,[]);
 assert.equal(C.parseImportList('a1.se a2.se a3.se',{limit:2}).conditions.length,2,'gränsen hålls');
 assert.equal(C.parseImportList('a1.se a2.se a3.se',{limit:2}).skipped,1);
 assert.deepEqual(C.parseImportList('Faktura',{field:'subject'}).conditions,[{field:'subject',op:'contains',value:'Faktura'}]);
});

test('mergeConditions lägger till utan att röra de gamla villkoren',()=>{
 const existing=[{field:'subject',op:'contains',value:'Faktura'}];
 const added=[{field:'domain',op:'equals',value:'klarna.se'},{field:'domain',op:'equals',value:'fortnox.se'}];
 const merged=C.mergeConditions(existing,added);
 assert.deepEqual(merged.conditions,merged.conditions);
 assert.equal(merged.conditions[0].value,'Faktura','första villkoret är orört');
 assert.deepEqual(merged.added,added);
 assert.equal(merged.suggestedMatch,'any','flera villkor ska kopplas med minst ett');
 assert.equal(merged.skipped,0);
 const single=C.mergeConditions([],added.slice(0,1));
 assert.equal(single.suggestedMatch,'all','ett enda villkor behåller alla-måste-stämma');
});

test('mergeConditions hoppar över dubbletter och respekterar åtta villkor',()=>{
 const existing=[{field:'domain',op:'equals',value:'klarna.se'}];
 const dup=C.mergeConditions(existing,[{field:'domain',op:'equals',value:'KLARNA.SE'}]);
 assert.equal(dup.added.length,0,'samma värde i annan storlek är en dubblett');
 assert.equal(dup.duplicates,1);
 assert.equal(dup.skipped,1);
 const full=Array.from({length:8},(_,i)=>({field:'subject',op:'contains',value:'v'+i}));
 const over=C.mergeConditions(full,[{field:'domain',op:'equals',value:'ny.se'}]);
 assert.equal(over.added.length,0);
 assert.equal(over.overflow,1);
 assert.equal(over.conditions.length,8,'regeln får aldrig fler än åtta villkor');
 const mixed=C.mergeConditions([{field:'subject',op:'contains',value:'Faktura'}],[{field:'subject',op:'contains',value:'Faktura'},{field:'domain',op:'equals',value:'ny.se'}]);
 assert.equal(mixed.added.length,1,'bara den nya läggs till');
 assert.equal(mixed.duplicates,1);
});

/* ── Konfliktvarning: två regler som kan matcha samma mejl ─────────────── */

const mkRule=(id,{enabled=true,scope='folder',source='inbox',sourceAccount='',target='mål',match='all',conditions=[]}={})=>({
 id,name:id,enabled,scope,source,sourceAccount,target,match,readFilter:'both',unreadAction:'keep',yearFolders:false,branches:[],conditions
});
const cmp=(a,op,value)=>({field:a,op,value});
const conflictIds=(rules,extra={})=>C.conflicts(rules,extra).map(c=>c.aId+'/'+c.bId);

test('konflikt: samma avsändardomän till olika mappar varnas',()=>{
 const a=mkRule('a',{target:'google',conditions:[cmp('domain','equals','gmail.com')]});
 const b=mkRule('b',{target:'ovrigt',conditions:[cmp('domain','equals','gmail.com')]});
 const found=C.conflicts([a,b]);
 assert.equal(found.length,1,'en konflikt');
 assert.equal(found[0].aId,'a','den som ligger först vinner');
 assert.equal(found[0].bId,'b');
 assert.equal(JSON.stringify(found[0].fields),JSON.stringify(['domain']),'fältet som krockar anges');
});

test('konflikt: samma mål är ingen konflikt',()=>{
 const a=mkRule('a',{target:'samma',conditions:[cmp('domain','equals','gmail.com')]});
 const b=mkRule('b',{target:'samma',conditions:[cmp('domain','equals','gmail.com')]});
 assert.equal(C.conflicts([a,b]).length,0,'samma målmapp – då spelar ordningen ingen roll');
});

test('konflikt: olika domäner krockar inte',()=>{
 const a=mkRule('a',{conditions:[cmp('domain','equals','gmail.com')]});
 const b=mkRule('b',{target:'b-mål',conditions:[cmp('domain','equals','hotmail.com')]});
 assert.equal(C.conflicts([a,b]).length,0);
});

test('konflikt: olika källmappar krockar inte',()=>{
 const a=mkRule('a',{source:'inkorg',conditions:[cmp('domain','equals','gmail.com')]});
 const b=mkRule('b',{source:'arkiv',conditions:[cmp('domain','equals','gmail.com')]});
 assert.equal(C.conflicts([a,b]).length,0,'reglerna läser olika mappar');
});

test('konflikt: kontoregeln och mappregeln i samma konto krockar',()=>{
 const account=mkRule('hela',{scope:'account',source:'',sourceAccount:'konto-1',conditions:[cmp('domain','equals','gmail.com')]});
 const folder=mkRule('mapp',{source:'inkorg',target:'mapp-mal',conditions:[cmp('domain','equals','gmail.com')]});
 const same=C.conflicts([account,folder],{accountOf:id=>id==='inkorg'?'konto-1':''});
 assert.equal(same.length,1,'mappregeln ligger i kontoregeln');
 const other=C.conflicts([account,folder],{accountOf:id=>id==='inkorg'?'konto-2':''});
 assert.equal(other.length,0,'mappen ligger i ett annat konto');
});

test('konflikt: två kontoregler i olika konton krockar inte',()=>{
 const a=mkRule('a',{scope:'account',source:'',sourceAccount:'k1',conditions:[cmp('domain','equals','gmail.com')]});
 const b=mkRule('b',{scope:'account',source:'',sourceAccount:'k2',conditions:[cmp('domain','equals','gmail.com')]});
 assert.equal(C.conflicts([a,b]).length,0);
});

test('konflikt: ELLER-regel krockar bara när något villkor kan sammanfalla',()=>{
 const any=mkRule('any',{match:'any',conditions:[cmp('domain','equals','gmail.com'),cmp('domain','equals','hotmail.com')]});
 const gmail=mkRule('gmail',{target:'gmail-mal',conditions:[cmp('domain','equals','gmail.com')]});
 const yahoo=mkRule('yahoo',{target:'yahoo-mal',conditions:[cmp('domain','equals','yahoo.se')]});
 assert.equal(C.conflicts([any,gmail]).length,1,'gmail-villkoret sammanfaller');
 assert.equal(C.conflicts([any,yahoo]).length,0,'inget av villkoren kan gälla samma mejl');
});

test('konflikt: oförenliga villkor i samma regelpar varnar inte',()=>{
 const a=mkRule('a',{conditions:[cmp('domain','equals','gmail.com'),cmp('subject','contains','faktura')]});
 const b=mkRule('b',{target:'b-mål',conditions:[cmp('domain','equals','hotmail.com')]});
 assert.equal(C.conflicts([a,b]).length,0,'olika domän kan aldrig båda stämma');
});

test('konflikt: textvillkor jämförs som text, inte som gissning',()=>{
 const startsAnna=mkRule('anna',{conditions:[cmp('sender','starts','anna@')]});
 const containsAnna=mkRule('anna2',{target:'b-mål',conditions:[cmp('sender','contains','anna@')]});
 assert.equal(C.conflicts([startsAnna,containsAnna]).length,1,'anna@ uppfyller båda');
 const startsBob=mkRule('bob',{target:'c-mål',conditions:[cmp('sender','starts','bob@')]});
 assert.equal(C.conflicts([startsAnna,startsBob]).length,0,'en adress kan inte börja med både anna@ och bob@');
 const ends=mkRule('ends',{target:'d-mål',conditions:[cmp('subject','ends','faktura')]});
 const starts2=mkRule('starts2',{target:'e-mål',conditions:[cmp('subject','starts','Faktura')]});
 assert.equal(C.conflicts([ends,starts2]).length,1,'"Faktura … faktura" uppfyller båda');
});

test('konflikt: storleksvillkor jämförs som intervall',()=>{
 const big=mkRule('big',{conditions:[cmp('size','larger','100')]});
 const small=mkRule('small',{target:'b-mål',conditions:[cmp('size','smaller','50')]});
 assert.equal(C.conflicts([big,small]).length,0,'större än 100 kB och mindre än 50 kB kan aldrig båda gälla');
 const mid=mkRule('mid',{target:'c-mål',conditions:[cmp('size','smaller','500')]});
 assert.equal(C.conflicts([big,mid]).length,1,'50–500 kB ligger inom båda');
});

test('konflikt: avstängda regler varnar aldrig',()=>{
 const a=mkRule('a',{enabled:false,conditions:[cmp('domain','equals','gmail.com')]});
 const b=mkRule('b',{conditions:[cmp('domain','equals','gmail.com')]});
 assert.equal(C.conflicts([a,b]).length,0);
});

test('konflikt: flera par rapporteras i listordning',()=>{
 const a=mkRule('a',{target:'1',conditions:[cmp('domain','equals','x.se')]});
 const b=mkRule('b',{target:'2',conditions:[cmp('domain','equals','x.se')]});
 const c=mkRule('c',{target:'3',conditions:[cmp('domain','equals','x.se')]});
 assert.equal(JSON.stringify(conflictIds([a,b,c])),JSON.stringify(['a/b','a/c','b/c']),'alla tre paren');
});

/* ── "Varför ligger det här mejlet här?" ──────────────────────────────── */

const whyMsg=(over={})=>({id:1,read:true,folder:{id:'inbox',accountId:'a'},author:'Anna <anna@example.se>',
 subject:'Faktura 1042',date:new Date('2026-10-01T08:00:00Z'),size:2000,headerMessageId:'w1@example.se',...over});

test('whyHere: pekar ut regeln som gäller och vart mejlet skulle flyttas',()=>{
 const rule=mkRule('fakturor',{target:'fin',conditions:[cmp('domain','equals','example.se')]});
 const out=C.whyHere([rule],whyMsg());
 assert.equal(out.winner,'fakturor','rätt regel vinner');
 assert.equal(out.winnerTarget,'fin','och målmappen anges');
 assert.equal(out.alreadyThere,false);
 assert.equal(out.rules.length,1);
});

test('whyHere: en regel som läser en annan mapp kan inte gälla – och säger det',()=>{
 const rule=mkRule('annanstans',{source:'arkiv',target:'fin',conditions:[cmp('domain','equals','example.se')]});
 const out=C.whyHere([rule],whyMsg());
 assert.equal(out.winner,'','ingen regel gäller');
 const info=out.rules[0];
 assert.equal(info.matches,true,'villkoren stämmer visst');
 assert.match(info.reason,/annan mapp/,'men regeln läser fel mapp');
 assert.equal(info.blocked,true);
});

test('whyHere: avstängd regel rapporteras som avstängd, inte som omatch',()=>{
 const rule=mkRule('av',{enabled:false,target:'fin',conditions:[cmp('domain','equals','example.se')]});
 const out=C.whyHere([rule],whyMsg());
 assert.equal(out.winner,'');
 assert.match(out.rules[0].reason,/avstängd/);
});

test('whyHere: kontoregel gäller bara sitt eget konto',()=>{
 const rule=mkRule('konto',{scope:'account',source:'',sourceAccount:'b',target:'fin',conditions:[cmp('domain','equals','example.se')]});
 const out=C.whyHere([rule],whyMsg());
 assert.match(out.rules[0].reason,/annat konto/);
});

test('whyHere: oläst mejl med regel som bara flyttar lästa – förklaringen säger varför',()=>{
 const rule={...mkRule('lasta',{target:'fin',conditions:[cmp('domain','equals','example.se')]}),readFilter:'read'};
 const out=C.whyHere([rule],whyMsg({read:false}),{moveMode:'read'});
 assert.equal(out.winner,'lasta','regeln matchar');
 assert.equal(out.rules[0].blocked,true,'men flytten stoppas');
 assert.ok(out.rules[0].state.some(s=>/oläst/.test(s.text)),'och texten säger att mejlet är oläst');
});

test('whyHere: mejlet som visas just nu får egen förklaring',()=>{
 const rule={...mkRule('fakturor',{target:'fin',conditions:[cmp('domain','equals','example.se')]}),readFilter:'default'};
 const out=C.whyHere([rule],whyMsg(),{moveMode:'read',displayed:true});
 assert.ok(out.rules[0].state.some(s=>/visas just nu/.test(s.text)));
});

test('whyHere: redan hanterade och köade mejl känns igen',()=>{
 const rule=mkRule('fakturor',{target:'fin',conditions:[cmp('domain','equals','example.se')]});
 const queued=C.whyHere([rule],whyMsg(),{queueContains:true});
 assert.ok(queued.rules[0].state.some(s=>/ligger redan i kön/.test(s.text)&&s.ok),'köat är ett besked, inte ett fel');
 const done=C.whyHere([rule],whyMsg(),{recordsContains:true});
 assert.ok(done.rules[0].state.some(s=>/redan hanterat/.test(s.text)&&!s.ok));
});

test('whyHere: ett mejl som redan ligger i målmappen får sin förklaring',()=>{
 const rule=mkRule('fakturor',{target:'fin',conditions:[cmp('domain','equals','example.se')]});
 const out=C.whyHere([rule],whyMsg({folder:{id:'fin',accountId:'a'}}));
 assert.equal(out.alreadyThere,true,'det ligger redan rätt');
 assert.equal(out.winner,'fakturor','och vi vet vilken regel som skickade det dit');
 assert.ok(out.rules[0].state.some(s=>/ligger i regelns målmapp/.test(s.text)),'förklaringen säger varför');
 assert.equal(out.rules[0].blocked,false,'det är inget fel – det är meningen');
});

test('whyHere: en förgrening kan också förklara var mejlet ligger',()=>{
 const rule={...mkRule('gren',{target:'fin',conditions:[cmp('domain','equals','example.se')]}),
  branches:[{condition:{field:'subject',op:'contains',value:'faktura'},target:'fakturor-gren'}]};
 const out=C.whyHere([rule],whyMsg({folder:{id:'fakturor-gren',accountId:'a'}}));
 assert.equal(out.alreadyThere,true,'grenens mål räknas som regelns mål');
 assert.ok(out.rules[0].arrived);
});

test('whyHere: äldre antalsstopp ignoreras',()=>{
 const rule=mkRule('stoppad',{target:'fin',conditions:[cmp('domain','equals','example.se')]});
 const out=C.whyHere([rule],whyMsg(),{heldIds:['stoppad']});
 assert.equal(out.rules[0].state.some(s=>/säkerhetsbromsen/.test(s.text)),false);
 assert.equal(out.rules[0].blocked,false);
});

test('whyHere: visar vilka villkor som stämde, villkor för villkor',()=>{
 const rule=mkRule('blandad',{target:'fin',conditions:[cmp('domain','equals','example.se'),cmp('subject','contains','faktura'),cmp('size','larger','5000')]});
 const out=C.whyHere([rule],whyMsg());
 const info=out.rules[0];
 assert.equal(info.conditions.length,3);
 assert.equal(JSON.stringify(info.conditions.map(c=>c.ok)),JSON.stringify([true,true,false]),'storleken stämmer inte');
 assert.equal(info.matches,false,'match=all kräver alla tre');
 assert.ok(info.state.some(s=>/större än 5000 kB/.test(s.text)&&/stämmer inte/.test(s.text)),'och det sägs i klartext: '+JSON.stringify(info.state));
});

test('regelinspektören visar faktiskt värde och en tydlig slutsats',()=>{
 const rule=mkRule('inspektion',{target:'fin',conditions:[cmp('domain','equals','example.se'),cmp('size','larger','5000')]});
 const out=C.whyHere([rule],whyMsg());
 const info=out.rules[0];
 assert.equal(info.hits,1);assert.equal(info.total,2);assert.equal(info.matchMode,'all');
 assert.equal(info.conditions[0].actual,'example.se');
 assert.equal(info.conditions[1].actual,'2 kB','storleken visas i kB, inte som rått antal byte');
 assert.equal(info.decision,'no_match');
 assert.equal(info.conditions[1].ok,false);
});
test('whyHere: ELLER-regel matchar på ett enda villkor',()=>{
 const rule=mkRule('eller',{match:'any',target:'fin',conditions:[cmp('domain','equals','annan.se'),cmp('subject','contains','faktura')]});
 const out=C.whyHere([rule],whyMsg());
 assert.equal(out.rules[0].matches,true,'ämnet räckte');
 assert.equal(out.winner,'eller');
});

test('whyHere: flera regler listas i ordning och den första vinner',()=>{
 const first=mkRule('forst',{target:'a',conditions:[cmp('domain','equals','example.se')]});
 const second=mkRule('andra',{target:'b',conditions:[cmp('domain','equals','example.se')]});
 const out=C.whyHere([first,second],whyMsg());
 assert.equal(out.winner,'forst','ordningen avgör');
 assert.equal(JSON.stringify(out.matches),JSON.stringify(['forst','andra']),'båda matchar');
 assert.equal(out.winnerTarget,'a');
});

test('whyHere: förgreningens mål används när den gäller',()=>{
 const rule={...mkRule('gren',{target:'fin',conditions:[cmp('domain','equals','example.se')]}),
  branches:[{condition:{field:'subject',op:'contains',value:'faktura'},target:'fakturor-gren'}]};
 const out=C.whyHere([rule],whyMsg());
 assert.equal(out.winnerTarget,'fakturor-gren','grenen skickar mejlet till sitt eget mål');
});


test('villkorstexterna är läsbar svenska',()=>{
 assert.equal(C.conditionText({field:'subject',op:'contains',value:'faktura'}),'Ämne innehåller faktura');
 assert.equal(C.conditionText({field:'size',op:'larger',value:'100'}),'större än 100 kB');
 assert.equal(C.conditionText({field:'date',op:'older',value:'90'}),'äldre än 90 dagar');
 assert.equal(C.conditionText(C.pseudoCondition('regeln är avstängd')),'regeln är avstängd');
});

test('whyHere rör aldrig mejlet – bara läser',()=>{
 const rule=mkRule('fakturor',{target:'fin',conditions:[cmp('domain','equals','example.se')]});
 const before=JSON.stringify(whyMsg());
 const out=C.whyHere([rule],whyMsg());
 assert.equal(JSON.stringify(whyMsg()),before,'inget i mejlet ändras');
 assert.equal(typeof out.winner,'string');
});

/* ── Provkörning per regel ────────────────────────────────────────────────
   En regel kan gå i testläge en vecka: den räknar vad den skulle flytta men
   rör ingenting och påverkar inte de andra reglerna. */
test('trialUntil är 0 när fältet saknas och ett heltal annars',()=>{
 assert.equal(C.validateRule(base()).trialUntil,0,'gamla regler får ingen provkörning');
 const until=Date.UTC(2026,9,20);
 assert.equal(C.validateRule({...base(),trialUntil:until}).trialUntil,until);
 assert.throws(()=>C.validateRule({...base(),trialUntil:'snart'}),'text avvisas');
 assert.throws(()=>C.validateRule({...base(),trialUntil:-5}),'negativ tid avvisas');
});

test('trialActive och trialDaysLeft räknar mot klockan',()=>{
 const now=Date.UTC(2026,9,8,12);
 const active={trialUntil:now+3*86400000};
 assert.equal(C.trialActive(active,now),true);
 assert.equal(C.trialDaysLeft(active,now),3);
 assert.equal(C.trialActive({trialUntil:now-1},now),false,'utgången tid är ingen provkörning');
 assert.equal(C.trialDaysLeft({trialUntil:now-1},now),0);
 assert.equal(C.trialActive({},now),false);
 assert.equal(C.trialDaysLeft({},now),0);
});

test('regel i provkörning räknar men flyttar ingenting',async()=>{
 const f=fixture();
 f.e.config.rules=[C.validateRule({...base(),trialUntil:Date.UTC(2026,9,20)})];
 const r=await f.e.sweepRule(f.e.config.rules[0],{force:true});
 assert.equal(r.trial,true);
 assert.equal(r.trialNew,1,'mejlet räknas som nytt');
 assert.equal(r.trialTotal,1);
 assert.equal(f.api.calls.length,0,'ingen flytt begärdes');
 assert.equal(f.e.pending.size,0,'inget köades');
 assert.equal(f.e.stats.moved,0);
});

test('samma mejl räknas bara en gång under provkörningen',async()=>{
 const f=fixture();
 f.e.config.rules=[C.validateRule({...base(),trialUntil:Date.UTC(2026,9,20)})];
 await f.e.sweepRule(f.e.config.rules[0],{force:true});
 const r=await f.e.sweepRule(f.e.config.rules[0],{force:true});
 assert.equal(r.trialNew,0,'andra svepet räknar inte om mejlet');
 assert.equal(r.trialTotal,1);
});

test('regel i provkörning släpper fram nästa regel',async()=>{
 const f=fixture();
 f.e.config.rules=C.validateRules([{...base(),id:'trial',trialUntil:Date.UTC(2026,9,20)},{...base(),id:'second',target:'third'}]);
 const found=f.e.firstMatchingRule(msg());
 assert.equal(found?.id,'second','testregeln får inte skugga en riktig regel');
});

test('provkörningen flyttar igen när tiden är ute',async()=>{
 const f=fixture();
 f.e.config.rules=[C.validateRule({...base(),trialUntil:Date.UTC(2026,9,1)})];
 const r=await f.e.sweepRule(f.e.config.rules[0],{force:true});
 assert.equal(r.trial,undefined);
 assert.equal(f.e.pending.size,1,'utgången provkörning är en vanlig regel igen');
});

test('provkörningens räkning följer med i minnet och kan tömmas',()=>{
 const f=fixture();
 const rule=C.validateRule({...base(),trialUntil:Date.UTC(2026,9,20)});
 f.e.noteTrial(rule,msg());
 assert.equal(f.e.trialCount(rule.id),1);
 const list=f.e.trialList();
 assert.deepEqual(list[rule.id].length,1);
 const other=new Engine({},C.defaults());
 other.trialRestore(list);
 assert.equal(other.trialCount(rule.id),1,'räkningen kan läsas tillbaka från lagringen');
 other.clearTrial(rule.id);
 assert.equal(other.trialCount(rule.id),0);
});

test('provkörning skapar inga årsmappar',async()=>{
 const f=fixture({yearFolders:true});
 f.e.config.rules=[C.validateRule({...base(),target:'archive',yearFolders:true,trialUntil:Date.UTC(2026,9,20)})];
 const r=await f.e.sweepRule(f.e.config.rules[0],{force:true});
 assert.equal(r.trial,true);
 assert.equal(f.api.created.length,0,'ett test lämnar inga spår i mappträdet');
 assert.equal(f.api.calls.length,0);
});

test('diagnosfel samlas även utan detaljlogg och utan rå exception-text',async()=>{
 const f=fixture();f.e.hooks.debug=()=>{};
 f.api.messages.query=async()=>{throw Error('SECRET@example.invalid');};
 await f.e.diagnose(C.validateRule(base()));
 assert.ok(f.logs.some(x=>x.event==='error'&&x.data.detail==='diagnos_query_failed'));
 assert.doesNotMatch(JSON.stringify(f.logs),/SECRET/);
});
test('svepets överhoppade felmappar registreras utan detaljlogg',async()=>{
 const f=fixture();f.e.hooks.debug=()=>{};
 f.api.messages.query=async()=>{throw Error('SECRET@example.invalid');};
 const result=await f.e.sweepRule(C.validateRule(base()));assert.ok(result.skippedFolders>0);assert.equal(f.e.fault,'');
 assert.ok(f.logs.some(x=>x.event==='error'&&x.data.detail.includes('phase=folder_query')));
 assert.doesNotMatch(JSON.stringify(f.logs),/SECRET/);
});

function beforeFixture(extra={}){
 const f=fixture({moveMode:'direct',...extra});Object.assign(f.e.config.rules[0],{unreadAction:'window',openTiming:'before',readFilter:'unread'});f.messages.get(1).read=false;
 f.before={closed:false,calls:0};f.e.hooks.beforeMove=async()=>{f.before.calls++;return f.before.closed;};return f;
}
test('före flytt: väntar på fönsterstängning och två sekunders osynlighet',async()=>{
 const f=beforeFixture();await f.e.enqueue(f.messages.get(1));await f.e.tick();assert.equal(f.api.calls.length,0);assert.equal(f.before.calls,1);
 f.messages.get(1).read=true;await f.e.readChanged(f.messages.get(1),{read:true},{read:false});await f.e.tick();assert.equal(f.api.calls.length,0);assert.equal(f.e.pending.size,1);
 f.before.closed=true;await f.e.tick();assert.equal(f.api.calls.length,0);f.advance();await f.e.tick();
 assert.equal(f.api.calls.length,1);assert.equal(f.notifications.length,0,'öppnas inte igen efter flytten');
});
test('före flytt: annan visning måste också lämnas, även i direktläge',async()=>{
 const f=beforeFixture();await f.e.enqueue(f.messages.get(1));await f.e.tick();f.before.closed=true;f.shown.add(1);
 f.advance();await f.e.tick();assert.equal(f.api.calls.length,0);f.shown.clear();await f.e.tick();f.advance();await f.e.tick();assert.equal(f.api.calls.length,1);
});
test('före flytt: okänd/hängande visning räknas inte som osynlig',async()=>{
 const f=beforeFixture();f.e.hooks.displayTimeout=5;await f.e.enqueue(f.messages.get(1));await f.e.tick();f.before.closed=true;
 f.api.messageDisplay.getDisplayedMessages=async()=>new Promise(()=>{});await f.e.tick();assert.equal(f.api.calls.length,0);assert(f.e.displayFailures>=1||f.e.fault);
});
test('före flytt: paus, provläge och regelns provkörning öppnar/flyttar ingenting',async()=>{
 for(const mode of ['paused','dryRun','trial']){
  const f=beforeFixture();await f.e.enqueue(f.messages.get(1));
  if(mode==='paused')f.e.config.paused=true;if(mode==='dryRun')f.e.config.dryRun=true;if(mode==='trial')f.e.config.rules[0].trialUntil=Date.UTC(2030,0,1);
  await f.e.tick();assert.equal(f.before.calls,0,mode);assert.equal(f.api.calls.length,0,mode);
 }
});
test('ett SortBro-fönster skyddar sitt mejl även mot en annan direktregel',async()=>{
 const f=fixture({moveMode:'direct'});f.e.hooks.windowOpen=async()=>true;await f.ready();assert.equal(f.api.calls.length,0);assert.equal(f.e.pending.size,1);
 f.e.hooks.windowOpen=async()=>false;await f.e.tick();assert.equal(f.api.calls.length,1);
});
test('före flytt: regeländring under öppningen gör aldrig ett gammalt flyttförsök',async()=>{
 const f=beforeFixture();f.e.hooks.beforeMove=async()=>{f.e.epoch++;f.e.config.rulesVersion++;return true;};await f.e.enqueue(f.messages.get(1));await f.e.tick();f.advance();await f.e.tick();assert.equal(f.api.calls.length,0);
});
test('före flytt: återstart kräver nytt visningskvitto, inte bara en sparad flagga',async()=>{
 const f=beforeFixture();await f.e.enqueue(f.messages.get(1));await f.e.tick();const records=f.e.recordList();assert.equal(records[0].openedBefore,true);
 const g=beforeFixture();g.messages.get(1).read=true;await g.e.restore(records);await g.e.tick();assert.equal(g.before.calls,1);assert.equal(g.api.calls.length,0);
});
test('efter flytt: notisen bär källa, ursprungsdatum och svepmarkering',async()=>{
 const f=fixture({moveMode:'direct'});f.messages.get(1).read=false;await f.e.catchUp('rule1');await f.e.tick();
 assert.equal(f.notifyArgs[0][4],'inbox');assert.equal(f.notifyArgs[0][5],+msg().date);assert.equal(f.notifyArgs[0][6],true);
});
test('regelfältet openTiming är bakåtkompatibelt och valideras',()=>{
 assert.equal(C.validateRule(base()).openTiming,'after');assert.equal(C.validateRule({...base(),openTiming:'before'}).openTiming,'before');
 for(const value of ['invalid',null,0])assert.throws(()=>C.validateRule({...base(),openTiming:value}),e=>e.code==='bad_rule');
});
test('före flytt: IMAP-storleken får ändras när samma meddelandes kropp laddas',async()=>{
 const f=beforeFixture();await f.e.enqueue(f.messages.get(1));await f.e.tick();
 f.messages.get(1).size=456;f.messages.get(1).read=true;f.before.closed=true;await f.e.tick();f.advance();await f.e.tick();
 assert.equal(f.api.calls.length,1);assert.equal(f.notifications.length,0);
});
test('före flytt: annat Message-ID eller datum stoppas även med öppningsflagga',async()=>{
 for(const field of ['headerMessageId','date']){
  const f=beforeFixture();await f.e.enqueue(f.messages.get(1));await f.e.tick();f.before.closed=true;
  f.messages.get(1)[field]=field==='date'?new Date('2027-01-01'):'different@x';await f.e.tick();f.advance();await f.e.tick();assert.equal(f.api.calls.length,0);
 }
});
test('före flytt: väntan skapar ingen omedelbar kick-loop',async()=>{
 const f=beforeFixture();let kicks=0;f.e.hooks.kick=()=>kicks++;await f.e.enqueue(f.messages.get(1));kicks=0;
 for(let i=0;i<5;i++)await f.e.tick();assert.equal(kicks,0);assert.equal(f.api.calls.length,0);
});
test('före flytt: extern lokal visning av samma mejl skyddar också källan',async()=>{
 const f=beforeFixture();await f.e.enqueue(f.messages.get(1));await f.e.tick();f.before.closed=true;
 f.api.messageDisplay.getDisplayedMessages=async()=>[{...f.messages.get(1),id:800,external:true,folder:undefined}];
 f.advance();await f.e.tick();f.advance();await f.e.tick();assert.equal(f.api.calls.length,0);
 f.api.messageDisplay.getDisplayedMessages=async()=>[];await f.e.tick();f.advance();await f.e.tick();assert.equal(f.api.calls.length,1);
});
test('före flytt: paus under journalskrivning stoppar även det sista flyttsteget',async()=>{
 const f=beforeFixture();await f.e.enqueue(f.messages.get(1));await f.e.tick();f.before.closed=true;await f.e.tick();f.advance();
 f.e.hooks.persist=async()=>{if([...f.e.records.values()].some(r=>r.stage==='attempted'))f.e.config.paused=true;};
 await f.e.tick();assert.equal(f.api.calls.length,0);
});
test('före flytt: full fönsterkö skjuter upp överskott utan 15 sekunders väntan per mejl',async()=>{
 const f=beforeFixture();delete f.e.hooks.ackTimeout;let ticks=0;const tick=f.e.tick.bind(f.e);f.e.tick=async()=>{ticks++;return tick();};
 for(let id=2;id<=103;id++)f.messages.set(id,{...msg(id),read:false});
 const result=await f.e.catchUp('rule1');assert.equal(f.e.pending.size,100);assert.equal(result.deferred,3);assert(ticks<=103,'högst en tick per köat mejl, ingen tömningsloop');assert.equal(f.api.calls.length,0);
});

test('läsfönsterpaus har endast godkända längder och exakt sluttid',()=>{
 const now=1700000000000;
 assert.equal(C.readerPauseDeadline('15m',now),now+900000);assert.equal(C.readerPauseDeadline('1h',now),now+3600000);
 assert.equal(C.readerPauseDeadline('manual',now),-1);assert.equal(C.readerPauseDeadline('resume',now),0);
 assert.equal(C.readerPauseState(now+1,now).paused,true);assert.equal(C.readerPauseState(now,now).paused,false);
 assert.equal(C.readerPauseState(-1,now+86400000).paused,true);
 for(const mode of [null,undefined,'15','forever',15,{},''])assert.throws(()=>C.readerPauseDeadline(mode,now));
 for(const until of [-2,NaN,Infinity,'-1',null,{},1.5])assert.throws(()=>C.readerPauseState(until,now));
});

/* Structured failures: safe metadata, persistent holds, no retry on uncertainty. */
test('move rejection records call stage and never raw exception text',async()=>{
 const f=fixture({moveReject:true});await f.ready();
 assert.equal(f.e.failure.phase,'move_call');assert.equal(f.e.failure.called,true);
 assert.equal(f.e.failure.scope,'global');assert.equal(f.e.failure.reason,'api_error');
 assert.doesNotMatch(JSON.stringify(f.e.healthState())+JSON.stringify(f.logs),/SECRET|raw|stack/);
});
for(const [operation,phase] of [['source','source_read'],['target','target_read'],['cap','target_capabilities']])test('isolates attributable '+phase+' before move',async()=>{
 const f=fixture(),get=f.api.folders.get;
 if(operation==='cap')f.api.folders.getFolderCapabilities=async id=>{if(id==='archive')throw Object.assign(Error('SECRET'),{name:'TimeoutError'});return {canDeleteMessages:true,canAddMessages:true};};
 else f.api.folders.get=async id=>{if(id===(operation==='source'?'inbox':'archive'))throw Error('SECRET');return get(id);};
 await f.ready();assert.equal(f.api.calls.length,0);assert.equal(f.e.fault,'');
 const h=[...f.e.faultHolds.values()][0];assert.equal(h.phase,phase);assert.equal(h.called,false);
 assert.equal(h.reason,operation==='cap'?'timeout':'api_error');
});
test('folder holds persist and block later enqueues without a new move attempt',async()=>{
 const f=fixture();let saved;
 f.e.hooks.persistHealth=async state=>{saved=structuredClone(state);};
 f.api.folders.getFolderCapabilities=async()=>({canDeleteMessages:false,canAddMessages:true});await f.ready();
 const g=fixture();g.e.restoreHealth(saved);assert.equal(await g.e.enqueue(msg()),false);
 assert.equal(g.e.fault,'');assert.equal(g.e.faultHolds.size,1);assert.equal(g.api.calls.length,0);
});
test('global stop persists across a new engine',async()=>{
 const f=fixture({moveReject:true});let saved;f.e.hooks.persistHealth=async x=>saved=structuredClone(x);await f.ready();
 const g=fixture();g.e.restoreHealth(saved);assert.equal(g.e.enabled(),false);assert.equal(g.e.failure.called,true);
});
test('hold persistence failure stops globally rather than continuing unprotected',async()=>{
 const f=fixture();f.e.hooks.persistHealth=async()=>{throw Error('SECRET');};
 f.api.folders.getFolderCapabilities=async()=>({canDeleteMessages:false,canAddMessages:true});await f.ready();
 assert.equal(f.e.fault,'storage_error');assert.equal(f.e.failure.phase,'journal_confirmation');assert.equal(f.api.calls.length,0);
});
test('attempt journal write failure reports precise pre-call stage',async()=>{
 const f=fixture();const persist=f.e.hooks.persist;
 f.e.hooks.persist=async()=>{if(f.e.recordList().some(r=>r.stage==='attempted'))throw Error('SECRET');return persist();};
 await f.ready();assert.equal(f.e.fault,'storage_error');assert.equal(f.e.failure.phase,'journal_attempt');assert.equal(f.e.failure.called,false);assert.equal(f.api.calls.length,0);
});
test('message recheck failure records its step and stops globally',async()=>{
 const f=fixture(),get=f.api.messages.get;let reads=0;
 f.api.messages.get=async id=>{if(++reads===2)throw Error('SECRET');return get(id);};
 await f.ready();assert.equal(f.e.failure.phase,'message_recheck');assert.equal(f.e.failure.called,false);assert.equal(f.api.calls.length,0);
});
test('reader failure is never isolated as an account failure',async()=>{
 const f=beforeFixture();f.e.hooks.beforeMove=async()=>{throw Error('SECRET');};await f.ready();
 assert.equal(f.e.failure.phase,'reader_receipt');assert.equal(f.e.failure.called,false);assert.equal(f.e.faultHolds.size,0);
});
for(const mode of ['query-error','empty-both','duplicate-target','paginated-source'])test('uncertain move remains globally locked: '+mode,async()=>{
 const f=fixture({noAck:true});
 f.api.messages.query=async q=>{
  if(mode==='query-error')throw Error('SECRET');
  if(mode==='empty-both')return {messages:[]};
  const target={...msg(),id:90,folder:{id:'archive',accountId:'a'}};
  if(q.folderId==='archive')return {messages:mode==='duplicate-target'?[target,{...target,id:91}]:[target]};
  return {messages:[],...(mode==='paginated-source'?{id:'more'}:{})};
 };
 await f.ready();await f.e.tick();assert.equal(f.e.fault,'uncertain_move');assert.equal(f.e.failure.phase,'move_receipt');assert.equal(f.e.failure.called,true);assert.equal(f.e.blocked(),1);assert.equal(f.api.calls.length,1);
});
test('restart does not query or unlock attempted moves even when both folders seem empty',async()=>{
 const f=fixture({noAck:true});await f.ready();const g=fixture();let queries=0;
 g.api.messages.query=async()=>{queries++;return {messages:[]};};await g.e.restore(f.e.recordList());
 assert.equal(queries,0);assert.equal(g.e.blocked(),1);assert.equal(g.e.failure.called,null);assert.equal(g.e.fault,'uncertain_move');
});
test('folder-query failure stays held on the next sweep instead of being retried',async()=>{
 const f=fixture(),query=f.api.messages.query;let attempts=0;
 f.api.messages.query=async q=>{if(q.folderId==='sub1'){attempts++;throw Error('SECRET');}return query(q);};
 await f.e.sweepAll();await f.e.sweepAll({force:true});assert.equal(attempts,1);assert.equal(f.e.faultHolds.get('folder:sub1').phase,'folder_query');
});
test('an isolated target also blocks other rules using that folder as source',async()=>{
 const f=fixture();await f.e.isolate({phase:'target_read',folderId:'other'});
 assert.equal(f.e.routeHeld('inbox','other'),true);assert.equal(f.e.routeHeld('other','archive'),true);assert.equal(f.e.routeHeld('inbox','archive'),false);
});
test('health validation rejects corrupt states and strips foreign keys',()=>{
 const H=require('../addon/health.js'),f=fixture(),issue=f.e.issue('move_error',{phase:'message_read',called:false});
 assert.deepEqual(H.cleanState(undefined),{global:null,holds:[]});
 assert(!JSON.stringify(H.cleanState({global:{...issue,message:'SECRET'},holds:[]})).includes('SECRET'));
 for(const bad of [{global:issue,holds:null},{global:{...issue,phase:'SECRET'},holds:[]},{global:null,holds:[{...issue,scope:'folder',folderId:'inbox',called:true}]}])assert.throws(()=>H.cleanState(bad));
 assert.equal(H.reason(Error('SECRET')),'api_error');
});
test('malformed attempted journal stops without rewriting stored work',async()=>{
 const f=fixture();await f.e.restore([{stage:'attempted',key:'broken'}]);
 assert.equal(f.e.fault,'invalid_storage');assert.equal(f.saved.length,0);assert.equal(f.e.failure.called,null);
});

test('display query timeout cannot masquerade as no open message',async()=>{
 const f=fixture();f.e.hooks.displayTimeout=1;f.api.messageDisplay.getDisplayedMessages=()=>new Promise(()=>{});
 await f.ready();assert.equal(f.e.fault,'');assert.equal(f.api.calls.length,0);assert.equal(f.e.pending.size,1);assert(f.e.displayRetryAt>0);
});
test('unknown tab list cannot masquerade as closed tabs',async()=>{
 const f=fixture();f.api.tabs.query=async()=>null;await f.ready();assert.equal(f.e.fault,'');assert.equal(f.api.calls.length,0);assert.equal(f.e.pending.size,1);
});
test('slow display check waits, then moves once Thunderbird answers again',async()=>{
 const f=fixture();f.e.hooks.displayTimeout=1;let hang=true;const real=f.api.messageDisplay.getDisplayedMessages;
 f.api.messageDisplay.getDisplayedMessages=id=>hang?new Promise(()=>{}):real(id);
 await f.ready();assert.equal(f.api.calls.length,0);assert.equal(f.e.fault,'');
 const failures=f.e.displayFailures;assert(failures>=1);
 /* Före väntetiden: ingen ny fråga, ingen flytt. */
 await f.e.tick();assert.equal(f.e.displayFailures,failures);assert.equal(f.api.calls.length,0);
 hang=false;f.advance(6000);await f.e.tick();f.advance();await f.e.tick();
 assert.equal(f.api.calls.length,1);assert.equal(f.e.stats.moved,1);assert.equal(f.e.displayFailures,0);assert.equal(f.e.fault,'');
 assert(f.debugs.concat(f.logs.map(x=>x?.data?.detail||'')).some(t=>/visningskontroll/.test(t)));
});
test('display check deferral grows, caps and never turns into a manual lock',async()=>{
 const f=fixture();f.e.hooks.displayTimeout=1;f.e.hooks.tabSkipMs=Infinity;f.e.hooks.displayMaxFailures=3;f.api.messageDisplay.getDisplayedMessages=()=>new Promise(()=>{});
 await f.e.enqueue(f.messages.get(1));
 const waits=[];
 for(let i=0;i<10;i++){await f.e.tick();if(f.e.displayRetryAt)waits.push(f.e.displayRetryAt);f.advance(10*60000);}
 assert.equal(f.e.fault,'','en långsam Thunderbird ska inte skapa en spärr');
 assert.equal(f.e.failure,null);
 assert.equal(f.e.displayFailures,3,'försöken ska stanna vid taket');
 assert.equal(f.e.displayState().waiting,true,'gränssnittet ska visa väntan');
 assert.equal(f.api.calls.length,0,'ingenting får flyttas medan svaret är okänt');
 assert(waits.length>=3&&new Set(waits).size>=2,'väntetiderna ska växa och sedan ligga kvar');
});
test('display check can be retried immediately and the move resumes when Thunderbird answers',async()=>{
 const f=fixture();f.e.hooks.displayTimeout=1;let hang=true;const real=f.api.messageDisplay.getDisplayedMessages;
 f.api.messageDisplay.getDisplayedMessages=id=>hang?new Promise(()=>{}):real(id);
 await f.ready();assert.equal(f.e.fault,'');assert(f.e.displayState().waiting);
 f.e.retryDisplay();assert.equal(f.e.displayState().waiting,false);assert.equal(f.e.displayRetryAt,0);
 hang=false;await f.e.tick();f.advance();await f.e.tick();
 assert.equal(f.api.calls.length,1);assert.equal(f.e.stats.moved,1);assert.equal(f.e.fault,'');
});
test('display fallback uses getDisplayedMessage when the list call hangs',async()=>{
 const f=fixture();
 f.api.messageDisplay.getDisplayedMessages=()=>new Promise(()=>{});
 f.api.messageDisplay.getDisplayedMessage=async id=>({id:1,folder:{id:'inbox',accountId:'a'}});
 await f.e.enqueue(f.messages.get(1));
 f.e.hooks.displayTimeout=2;
 await f.e.tick();
 assert.equal(f.e.fault,'','fallback ska undvika spärr');
 assert.equal(f.e.pending.size,1,'visat mejl ska fortfarande hållas kvar');
});
test('direct jobs still move while the display check is deferred',async()=>{
 const f=fixture({moveMode:'direct'});f.e.hooks.displayTimeout=1;f.api.messageDisplay.getDisplayedMessages=()=>new Promise(()=>{});
 await f.ready();assert.equal(f.api.calls.length,1);assert.equal(f.e.fault,'');
});
test('autoRestart clears a display stop but never an uncertain move or invalid storage',async()=>{
 const f=fixture();f.e.stop('display_error',{phase:'display_check',reason:'timeout',called:false});
 assert.equal(f.e.canAutoRestart(),true);assert.equal(await f.e.autoRestart(),true);assert.equal(f.e.fault,'');assert.equal(f.e.failure,null);
 assert(f.debugs.concat(f.logs.map(x=>x?.data?.detail||'')).some(t=>/startades om automatiskt/.test(t)));
 for(const code of ['uncertain_move','invalid_storage']){const g=fixture();g.e.stop(code,{called:null});assert.equal(g.e.canAutoRestart(),false);assert.equal(await g.e.autoRestart(),false);assert.equal(g.e.fault,code);}
 const h=fixture({moveReject:true});await h.ready();h.e.stop('internal_error',{});assert(h.e.blocked()>0);assert.equal(h.e.canAutoRestart(),false);
 const k=fixture();k.e.stop('internal_error',{});k.e.busy=true;assert.equal(await k.e.autoRestart(),false);assert.equal(k.e.fault,'internal_error');
});
test('a message already in its target folder is logged as such, not as no matching rule',async()=>{
 const f=fixture();const m={...msg(5),folder:{id:'archive',accountId:'a'}};f.messages.set(5,m);
 await f.e.enqueue(m);assert.equal(f.e.pending.size,0);
 const all=f.debugs.concat(f.logs.map(x=>x?.data?.detail||'')).join('\n');
 assert(/id=5 redan i malmappen for regel rule1/.test(all));assert(!/id=5 ingen regel matchar/.test(all));
});
test('unrelated sender is still logged as no matching rule',async()=>{
 const f=fixture();const m={...msg(7),author:'x@annan.se'};f.messages.set(7,m);await f.e.enqueue(m);
 assert(f.debugs.some(t=>/id=7 ingen regel matchar/.test(t)));
});
test('restart retains a previously recorded exact move failure rather than overwriting its phase',async()=>{
 const f=fixture({moveReject:true});await f.ready();const g=fixture();g.e.restoreHealth(f.e.healthState());await g.e.restore(f.e.recordList());
 assert.equal(g.e.failure.phase,'move_call');assert.equal(g.e.failure.called,true);assert.equal(g.e.failure.id,f.e.failure.id);assert.equal(g.e.blocked(),1);
});

/* Removing the count brake must not remove queue batching or any safety guard. */
for(const dryRun of [false,true])test(`250 matches complete across bounded batches, dryRun=${dryRun}`,async()=>{
 const f=fixture({dryRun,folderInfo:true});
 f.e.config=C.config({...f.e.config,brake:true});
 f.e.hooks.brakeLimit=()=>{throw Error('obsolete count hook called');};
 for(let i=1;i<=250;i++)f.messages.set(i,msg(i));
 let rounds=0,total=0;
 while(total<250&&rounds++<5){
  const result=await f.e.sweepAll();
  assert.equal(result.held,undefined);assert.equal(result.heldRules,undefined);
  assert.ok(result.queued>0);assert.ok(f.e.pending.size<=100);assert.ok(f.e.records.size<=100);
  total+=result.queued;
  await drain(f.e);f.advance();await drain(f.e);
  assert.equal(f.e.pending.size,0);assert.equal(f.e.fault,'');
 }
 assert.equal(total,250);assert.equal(rounds,3);
 assert.equal(dryRun?f.e.stats.simulated:f.e.stats.moved,250);
 assert.equal(f.api.calls.length,dryRun?0:250);
 assert.equal(new Set(f.api.calls.map(c=>c.ids[0])).size,f.api.calls.length,'no double moves');
 assert.equal(f.logs.some(l=>l.event==='brake'),false);
});
for(const brake of [true,false,{legacy:true}])test(`legacy config/backup brake ${JSON.stringify(brake)} is ignored without enabling Fortnox`,()=>{
 const rule={...base(),id:'d7899044-1685-40ca-8e2c-8531e4110683',name:'Fortnox',enabled:false};
 const cfg=C.config(JSON.parse(JSON.stringify({...C.defaults(),brake,paused:true,rules:[rule]})));
 assert.equal('brake' in cfg,false);assert.equal(cfg.paused,true);
 assert.equal(cfg.rules[0].enabled,false);assert.equal(cfg.rules[0].id,rule.id);
 assert.equal(C.firstMatch(cfg.rules,msg()),null);
});
test('disabled Fortnox remains disabled in sweep and incoming mail',async()=>{
 const f=fixture();f.e.config=C.config({...f.e.config,brake:true,rules:[{...base(),id:'d7899044-1685-40ca-8e2c-8531e4110683',enabled:false}]});
 for(let i=1;i<=60;i++)f.messages.set(i,msg(i));
 const result=await f.e.sweepAll();assert.equal(result.queued,0);
 assert.equal(await f.e.enqueue(msg()),false);await f.e.tick();
 assert.equal(f.api.calls.length,0);assert.equal(f.e.config.rules[0].enabled,false);
});

/* ── Självläkning (1.0.48) ─────────────────────────────────────────────── */
test('självläkning: osäker flytt där mejlet ligger kvar i källan hävs utan ny flytt',async()=>{
 const f=fixture({noAck:true});await f.ready();
 assert.equal(f.e.fault,'uncertain_move');assert.equal(f.e.blocked(),1);assert.equal(f.api.calls.length,1);
 const r=await f.e.healAttempted();
 assert.deepEqual(r,{confirmed:0,notMoved:1,unresolved:0});
 assert.equal(f.e.fault,'');assert.equal(f.e.blocked(),0);assert.equal(f.e.failure,null);
 /* Inte samma mejl igen i denna session. */
 await f.e.enqueue(f.messages.get(1));await f.e.tick();f.advance();await f.e.tick();assert.equal(f.api.calls.length,1);
 assert(f.logs.some(x=>/sparren for osaker flytt havdes automatiskt/.test(x?.data?.detail||'')));
});
test('självläkning: flytt som blev klar utan kvitto bekräftas i efterhand',async()=>{
 const f=fixture({noAck:true});await f.ready();
 const m=f.messages.get(1);f.messages.delete(1);f.messages.set(2001,{...m,id:2001,folder:{id:'archive',accountId:'a'}});
 const r=await f.e.healAttempted();
 assert.deepEqual(r,{confirmed:1,notMoved:0,unresolved:0});
 assert.equal(f.e.fault,'');assert.equal(f.e.stats.moved,1);assert.equal(f.e.blocked(),0);
 assert.equal(f.saved.at(-1).length,0,'journalen är tom efter bekräftelsen');
});
test('självläkning: kopia i både källa och mål förblir spärrad',async()=>{
 const f=fixture({noAck:true});await f.ready();
 const m=f.messages.get(1);f.messages.set(2001,{...m,id:2001,folder:{id:'archive',accountId:'a'}});
 const r=await f.e.healAttempted();
 assert.deepEqual(r,{confirmed:0,notMoved:0,unresolved:1});
 assert.equal(f.e.fault,'uncertain_move');assert.equal(f.e.blocked(),1);
});
test('självläkning: mejl som inte går att hitta eller sökfel ger ingen gissning',async()=>{
 for(const variant of ['gone','error','paged']){
  const f=fixture({noAck:true});await f.ready();
  if(variant==='gone')f.messages.delete(1);
  if(variant==='error')f.api.messages.query=async()=>{throw Error('offline');};
  if(variant==='paged')f.api.messages.query=async()=>({id:'list-1',messages:[]});
  const r=await f.e.healAttempted();
  assert.equal(r.unresolved,1,variant);assert.equal(f.e.fault,'uncertain_move',variant);assert.equal(f.e.blocked(),1,variant);
 }
});
test('självläkning: annan storlek i källan räknas inte som samma mejl',async()=>{
 const f=fixture({noAck:true});await f.ready();
 f.messages.get(1).size=999;
 assert.equal((await f.e.healAttempted()).unresolved,1);assert.equal(f.e.fault,'uncertain_move');
});
test('självläkning: utreder aldrig under pågående arbete eller med trasig lagring',async()=>{
 const f=fixture({noAck:true});await f.ready();
 f.e.busy=true;assert.equal(await f.e.healAttempted(),null);f.e.busy=false;
 f.e.sweeping=1;assert.equal(await f.e.healAttempted(),null);f.e.sweeping=0;
 f.e.inflight.set(99,{});assert.equal(await f.e.healAttempted(),null);f.e.inflight.clear();
 f.e.untrustedWork={};assert.equal(await f.e.healAttempted(),null);f.e.untrustedWork=undefined;
 f.e.fault='storage_error';assert.equal(await f.e.healAttempted(),null);
 assert.equal(f.e.blocked(),1);
});
test('självläkning: hängande kontroll släpps efter tre minuter, men aldrig en startad flytt',async()=>{
 const f=fixture();f.e.hooks.displayTimeout=1e9;let release;
 f.api.tabs.query=()=>new Promise(r=>{release=r;});
 await f.e.enqueue(f.messages.get(1));
 const hung=f.e.tick();await new Promise(r=>setImmediate(r));
 assert.equal(f.e.busy,true);
 assert.equal(f.e.releaseStuck(),false,'för tidigt');
 f.advance(181000);
 f.e.inflight.set(5,{});assert.equal(f.e.releaseStuck(),false,'startad flytt rörs inte');f.e.inflight.clear();
 const epoch=f.e.epoch;
 assert.equal(f.e.releaseStuck(),true);assert.equal(f.e.busy,false);assert(f.e.epoch>epoch);
 assert(f.logs.some(x=>/kontroll hade hangt sig/.test(x?.data?.detail||'')));
 /* En ny kontroll tar över; den gamla får inte nollställa den när den vaknar. */
 let releaseFresh;f.api.tabs.query=()=>new Promise(r=>{releaseFresh=r;});
 const fresh=f.e.tick();await new Promise(r=>setImmediate(r));assert.equal(f.e.busy,true);
 release([]);await hung;assert.equal(f.e.busy,true,'den gamla kontrollen släpper inte den nya');
 assert.equal(f.api.calls.length,0,'den gamla kontrollen flyttar ingenting');
 f.e.config.paused=true;releaseFresh([]);await fresh;assert.equal(f.e.busy,false);
});

/* 1.0.50: Thunderbird svarade inte på visningsfrågan. Medan kontrollen väntade
   startade varje kontroll nästa direkt – tusentals per sekund – och Thunderbird
   låste sig. */
test('väntande visningskontroll startar ingen ny kontroll direkt (ingen loop)',async()=>{
 const f=fixture();f.e.hooks.displayTimeout=1;let kicks=0;f.e.hooks.kick=()=>kicks++;
 await f.e.enqueue(f.messages.get(1));
 await f.e.tick();/* jobbet syns inte: hiddenSince sätts */
 f.advance(3000);
 f.api.messageDisplay.getDisplayedMessages=()=>new Promise(()=>{});
 kicks=0;
 await f.e.tick();/* visningsfrågan hänger: väntan börjar */
 assert(f.e.displayRetryAt>f.e.now(),'visningskontrollen väntar');
 for(let i=0;i<5;i++)await f.e.tick();
 assert.equal(kicks,0,'ingen kontroll får begära nästa medan visningen är okänd');
 assert.equal(f.api.calls.length,0,'inget flyttas medan svaret är okänt');
 const ticks=f.debugs.filter(t=>/^tick pending/.test(t)).length;
 assert(ticks<=2,'samma tick-rad skrivs inte om och om igen: '+ticks);
});

/* 1.0.51: ett mejl i taget. Varje flytt är klar (kvitterad) och Thunderbird har
   fått en kort paus innan nästa mejl flyttas. */
test('ett mejl i taget: en flytt per kontroll, aldrig två samtidigt, paus innan nästa',async()=>{
 const f=fixture({moveMode:'direct'});f.e.hooks.moveGapMs=1000;
 const kicks=[];f.e.hooks.kick=d=>kicks.push(d||0);
 f.messages.clear();for(const id of [21,22,23])f.messages.set(id,msg(id));
 let overlap=0;const move=f.api.messages.move;
 f.api.messages.move=async(...a)=>{if(f.e.inflight.size!==1)overlap++;return move(...a);};
 for(const id of [21,22,23])assert(await f.e.enqueue(f.messages.get(id)));
 kicks.length=0;
 await f.e.tick();
 assert.equal(f.api.calls.length,1,'första kontrollen flyttar bara ett mejl');
 assert.equal(kicks.at(-1),1000,'nästa kontroll bokas efter pausen');
 await f.e.tick();
 assert.equal(f.api.calls.length,1,'för tidig kontroll flyttar inget');
 assert(kicks.at(-1)>0&&kicks.at(-1)<=1000,'den för tidiga kontrollen skjuts upp');
 f.advance(1000);await f.e.tick();assert.equal(f.api.calls.length,2);
 f.advance(1000);await f.e.tick();assert.equal(f.api.calls.length,3);
 assert.equal(overlap,0,'aldrig två flyttar samtidigt');
 assert.equal(f.e.stats.moved,3);assert.equal(f.e.pending.size,0);assert.equal(f.e.fault,'');
});
test('ett mejl i taget: pågår en flytt startar ingen annan',async()=>{
 const f=fixture({moveMode:'direct'});f.messages.set(31,msg(31));
 await f.e.enqueue(f.messages.get(31));
 f.e.inflight.set(999,{record:{},resolve(){},confirmed:false});
 await f.e.process(f.e.pending.get(31),f.e.epoch);
 assert.equal(f.api.calls.length,0,'ingen andra flytt medan en pågår');
 assert.equal(f.e.pending.get(31)?.record.stage,'pending','mejlet väntar kvar');
 f.e.inflight.delete(999);await f.e.tick();assert.equal(f.api.calls.length,1);
});
test('ett mejl i taget, men svepet köar alla andra under tiden',async()=>{
 const f=fixture({moveMode:'direct'});f.e.hooks.moveGapMs=1000;f.e.hooks.kick=()=>{};
 f.messages.clear();for(let i=41;i<=50;i++)f.messages.set(i,msg(i));
 const r=await f.e.catchUp('rule1');
 assert.equal(r.queued,10,'alla tio köas direkt');
 await f.e.tick();
 assert.equal(f.api.calls.length,1,'men bara ett flyttas per kontroll');
 assert.equal(f.e.pending.size,9,'de andra ligger kvar i kön');
});

/* ── 1.0.55: Flytta först, visa sedan ─────────────────────────────────────── */
test('1.0.55: regelvalet readAfterMove valideras och saknas i äldre regler',()=>{
 assert.equal(C.validateRule({...base(),readAfterMove:true}).readAfterMove,true);
 assert.equal('readAfterMove' in C.validateRule(base()),false,'äldre regler får inget nytt fält');
 assert.equal('readAfterMove' in C.validateRule({...base(),readAfterMove:false}),false);
 assert.throws(()=>C.validateRule({...base(),readAfterMove:'ja'}));
});
test('1.0.55: flytta först – läsfönstret begärs efter bekräftad flytt, även för lästa mejl',async()=>{
 const f=fixture({moveMode:'direct'});f.e.config.rules[0].readAfterMove=true;
 const asked=[];f.e.hooks.readAfter=x=>{asked.push(x);};f.e.hooks.afterBusy=async()=>false;
 await f.e.enqueue(msg());await drain(f.e);
 assert.equal(f.api.calls.length,1,'mejlet flyttades först');
 assert.equal(asked.length,1,'läsfönstret begärdes efter flytten');
 assert.equal(asked[0].targetFolderId,'archive');assert.equal(asked[0].sourceFolderId,'inbox');
 assert.equal(asked[0].headerMessageId,'fake-1@example.invalid');assert.equal(asked[0].date,+msg().date);
});
test('1.0.55: nästa mejl väntar medan läsfönstret efter flytt är öppet',async()=>{
 const f=fixture({moveMode:'direct'});f.e.config.rules[0].readAfterMove=true;
 let busy=true;f.e.hooks.readAfter=()=>{};f.e.hooks.afterBusy=async()=>busy;
 await f.e.enqueue(msg());await f.e.tick();
 assert.equal(f.api.calls.length,0,'ingen flytt medan ett fönster är öppet');
 assert.equal([...f.e.pending.values()][0].waitingWindow,true);
 busy=false;await drain(f.e);
 assert.equal(f.api.calls.length,1,'flyttas när fönstret är stängt');
});
test('1.0.55: flytta först ersätter Före-fönstret och gäller inte andra regler',async()=>{
 const f=fixture({moveMode:'direct'});Object.assign(f.e.config.rules[0],{readAfterMove:true,openTiming:'before',unreadAction:'window'});
 let before=0;const asked=[];f.e.hooks.beforeMove=async()=>{before++;return false;};f.e.hooks.readAfter=x=>asked.push(x);f.e.hooks.afterBusy=async()=>false;
 f.messages.set(1,{...msg(),read:false});
 const forced=e=>({rule:e.config.rules[0],target:'archive',allowUnread:true,notify:true});
 await f.e.enqueue({...msg(),read:false},forced(f.e));await drain(f.e);
 assert.equal(before,0,'inget Före-fönster');
 const h=fixture({moveMode:'direct'});Object.assign(h.e.config.rules[0],{openTiming:'before',unreadAction:'window'});
 let hb=0;h.e.hooks.beforeMove=async()=>{hb++;return false;};h.messages.set(1,{...msg(),read:false});
 await h.e.enqueue({...msg(),read:false},forced(h.e));await drain(h.e);
 assert.ok(hb>=1,'kontroll: utan kryss används Före-fönstret');assert.equal(h.api.calls.length,0);
 assert.equal(f.api.calls.length,1);assert.equal(asked.length,1);
 const g=fixture({moveMode:'direct'});const other=[];g.e.hooks.readAfter=x=>other.push(x);
 await g.e.enqueue(msg());await drain(g.e);
 assert.equal(g.api.calls.length,1);assert.equal(other.length,0,'regler utan kryss visar inget');
});

/* 1.0.56: visningskontrollen svarade inte ("flik 9 svarade inte"). Förr öppnades
   ändå ett nytt läsfönster för nästa Före-mejl varje gång – och Thunderbird hann
   inte skapa fönstret (reader_create timeout). Nu öppnas inget under väntan. */
test('1.0.56: före-mejl öppnar inget läsfönster medan visningskontrollen väntar',async()=>{
 const f=beforeFixture();f.e.hooks.displayTimeout=1;
 await f.e.enqueue(f.messages.get(1));await f.e.tick();assert.equal(f.before.calls,1);
 f.before.closed=true;
 f.api.messageDisplay.getDisplayedMessages=()=>new Promise(()=>{});
 await f.e.tick();/* displayed(true) hänger: väntan börjar */
 assert(f.e.displayRetryAt>f.e.now(),'visningskontrollen väntar');
 const calls=f.before.calls,retryAt=f.e.displayRetryAt;
 for(let i=0;i<3;i++)await f.e.tick();
 assert.equal(f.before.calls,calls,'inget nytt läsfönster under väntan');
 assert.equal(f.e.displayRetryAt,retryAt,'väntan börjar inte om vid varje kontroll');
 assert.equal(f.api.calls.length,0);assert.equal(f.e.fault,'');
 /* Thunderbird svarar igen: mejlet flyttas som vanligt. */
 f.api.messageDisplay.getDisplayedMessages=async()=>({messages:[]});
 f.advance(Math.max(0,retryAt-f.e.now())+1);await f.e.tick();f.advance(3000);await f.e.tick();
 assert.equal(f.api.calls.length,1,'flyttas när visningen går att kontrollera');
});

/* 1.0.57: visningskontrollen svarade inte på hela natten och alla regler stod
   still. Efter 15 minuter fortsätter andra regler; regeln som väntar på svaret
   tas igen så fort Thunderbird svarar. */
test('1.0.57/1.0.59: efter 3 minuter utan visningssvar fortsätter andra regler, den väntande tas när svaret kommer',async()=>{
 const f=beforeFixture();f.e.hooks.displayTimeout=1;f.e.hooks.tabSkipMs=Infinity;f.e.config.ruleWaitMinutes=3;
 const r2={...base(),id:'rule2',name:'Order',target:'other',conditions:[{field:'subject',op:'contains',value:'Order'}],match:'all',unreadAction:'window',openTiming:'before',readFilter:'unread'};
 f.e.config.rules.push(r2);
 f.messages.set(2,{...msg(2),subject:'Order 5',read:false});
 const calls={rule1:0,rule2:0},closed=new Set();
 f.e.hooks.beforeMove=async(m,record)=>{calls[record.ruleId]++;return closed.has(record.ruleId);};
 await f.e.enqueue(f.messages.get(1));await f.e.enqueue(f.messages.get(2));assert.equal(f.e.pending.size,2);
 await f.e.tick();
 closed.add('rule1');
 const hang=()=>new Promise(()=>{});f.api.messageDisplay.getDisplayedMessages=hang;
 await f.e.tick();
 assert(f.e.displayRetryAt>f.e.now(),'visningskontrollen väntar');
 assert.deepEqual(f.e.displayState().rules,['rule1'],'regeln vars mejl väntar på svaret står kvar');
 const r2Before=calls.rule2;
 for(let i=0;i<5;i++){f.advance(30000);await f.e.tick();await f.e.tick();}
 assert.equal(calls.rule2,r2Before,'de första 3 minuterna väntar alla');
 assert.equal(f.e.displayState().othersFree,false);
 f.advance(40000);await f.e.tick();await f.e.tick();
 assert.equal(f.e.displayState().othersFree,true,'efter 3 minuter får andra regler fortsätta');
 assert(calls.rule2>r2Before,'nästa regel tas');
 assert.deepEqual(f.e.ruleState().parked.map(p=>[p.id,p.reason]),[['rule1','display']],'1.0.58: orsaken sparas');
 assert.equal(f.e.ruleState().active,'rule2');
 assert(f.logs.concat(f.debugs).some(x=>/andra regler fortsatter/.test(JSON.stringify(x))),'det loggas');
 assert.equal(f.api.calls.length,0,'inget flyttas utan säkert visningssvar');
 assert.equal(f.e.fault,'');
 /* Thunderbird svarar igen: den väntande regeln flyttas. */
 f.api.messageDisplay.getDisplayedMessages=async()=>[];
 f.advance(6*60000);await f.e.tick();
 assert.equal(f.e.displayState().rules.length,0,'väntan nollställs');
 assert.equal(f.e.ruleState().active,'rule1','1.0.58: turen går tillbaka till regeln som väntade');
 await f.e.tick();f.advance(3000);await f.e.tick();
 assert.equal(f.api.calls.length,1,'den väntande regelns mejl flyttas');
 assert.equal(f.api.calls[0].target,'archive');
});
test('1.0.57: mejlflik som inte svarar på visade mejl besvaras säkert via markerade mejl',async()=>{
 const f=beforeFixture();f.e.hooks.displayTimeout=1;
 await f.e.enqueue(f.messages.get(1));await f.e.tick();f.before.closed=true;
 f.api.messageDisplay.getDisplayedMessages=id=>id===4?new Promise(()=>{}):Promise.resolve([]);
 /* Flera sidor markerade: okänt svar, inget flyttas. */
 f.api.mailTabs={getSelectedMessages:async()=>({id:'mer',messages:[]})};
 await f.e.tick();f.advance(3000);await f.e.tick();
 assert.equal(f.api.calls.length,0,'ofullständig lista räknas som okänt');
 assert(f.e.displayRetryAt>0);
 /* Markerat mejl är detsamma: det visas, inget flyttas. */
 f.e.retryDisplay();f.api.mailTabs.getSelectedMessages=async()=>({id:null,messages:[{id:1}]});
 await f.e.tick();f.advance(3000);await f.e.tick();
 assert.equal(f.api.calls.length,0,'markerat mejl räknas som visat');
 /* Inget markerat: säkert svar, mejlet flyttas. */
 f.api.mailTabs.getSelectedMessages=async()=>({id:null,messages:[]});
 await f.e.tick();f.advance(3000);await f.e.tick();await f.e.tick();
 assert.equal(f.api.calls.length,1,'flyttas när flikens markering är känd');
});

/* 1.0.58: en regel i taget. Regeln som har turen behåller den tills den inte
   har fler mejl. Står den still i 15 minuter får den vänta (orsaken sparas)
   och nästa regel tas; turen går tillbaka när orsaken är borta. */
const orderRule=()=>({...base(),id:'rule2',name:'Order',target:'other',conditions:[{field:'subject',op:'contains',value:'Order'}],match:'all'});
test('1.0.58: kön körs en regel i taget, i köordning',async()=>{
 const f=fixture({moveMode:'direct'});f.e.config.rules.push(C.validateRule(orderRule()));
 f.messages.set(2,{...msg(2),subject:'Order 5'});f.messages.set(3,msg(3));
 for(const id of [1,2,3])await f.e.enqueue(f.messages.get(id));
 assert.equal(f.e.pending.size,3);
 await drain(f.e);
 assert.deepEqual(f.api.calls.map(c=>c.ids[0]),[1,3,2],'regel 1 klar innan regel 2 börjar');
 assert.equal(f.e.ruleState().parked.length,0);
});
test('1.0.58: jobb från en regel utan tur ger ingen tät slinga',async()=>{
 const f=beforeFixture();f.e.config.rules.push(C.validateRule(orderRule()));
 f.messages.set(2,{...msg(2),subject:'Order 5'});
 let kicks=0;f.e.hooks.kick=()=>kicks++;
 await f.e.enqueue(f.messages.get(1));await f.e.enqueue(f.messages.get(2));
 kicks=0;for(let i=0;i<5;i++)await f.e.tick();
 assert.equal(kicks,0,'regel 2 väntar på sin tur utan att begära nya kontroller');
 assert.equal(f.e.ruleState().active,'rule1');assert.equal(f.api.calls.length,0);
});
test('1.0.58/1.0.59: regel som står still i 3 min får vänta med orsak, nästa regel tas, turen går tillbaka',async()=>{
 const f=beforeFixture();f.e.config.ruleWaitMinutes=3;f.e.config.rules.push(C.validateRule(orderRule()));
 f.messages.set(2,{...msg(2),subject:'Order 5'});
 await f.e.enqueue(f.messages.get(1));await f.e.enqueue(f.messages.get(2));
 const start=f.e.now();
 await f.e.tick();assert.equal(f.e.ruleState().active,'rule1');assert.equal(f.api.calls.length,0,'läsfönstret är öppet');
 f.advance(2*60000+50000);await f.e.tick();assert.equal(f.api.calls.length,0);assert.equal(f.e.ruleState().parked.length,0,'inte före 3 minuter');
 f.advance(10000);await f.e.tick();
 const st=f.e.ruleState();
 assert.deepEqual(st.parked.map(p=>[p.id,p.reason]),[['rule1','window']],'orsaken sparas');
 assert.equal(st.parked[0].since,start,'sedan när regeln stod still');
 assert(f.logs.some(l=>/har statt still i 3 min \(orsak window\)/.test(JSON.stringify(l))),'loggas');
 await f.e.tick();
 assert.deepEqual(f.api.calls.map(c=>c.ids[0]),[2],'nästa regel flyttas');
 assert.equal(f.e.ruleState().parked.length,1,'regel 1 väntar fortfarande, hela natten om det behövs');
 f.advance(8*3600000);await f.e.tick();assert.equal(f.e.ruleState().parked[0].reason,'window');
 /* Läsfönstret stängs: turen går tillbaka och mejlet flyttas. */
 f.before.closed=true;await f.e.tick();f.advance(3000);await f.e.tick();await f.e.tick();
 assert.deepEqual(f.api.calls.map(c=>c.ids[0]),[2,1]);
 assert.equal(f.e.ruleState().parked.length,0);
 assert(f.logs.some(l=>/tillbaka till regel rule1/.test(JSON.stringify(l))));
});

test('1.0.60: väntetiden är 1 minut som standard och går att ställa in',()=>{
 const f=fixture();assert.equal(f.e.ruleParkMs(),60000);assert.equal(f.e.displayParkMs(),60000);
 assert.equal(C.defaults().ruleWaitMinutes,1);
 f.e.config.ruleWaitMinutes=10;assert.equal(f.e.ruleParkMs(),10*60000);
 for(const v of [1,3,5,10,30])assert.equal(C.config({...C.defaults(),ruleWaitMinutes:v}).ruleWaitMinutes,v);
 for(const v of [0,2,15,60,'3',null])assert.throws(()=>C.config({...C.defaults(),ruleWaitMinutes:v}),'ogiltigt värde '+v);
 const old={...C.defaults()};delete old.ruleWaitMinutes;assert.equal(C.config(old).ruleWaitMinutes,1,'äldre inställningar får 1 minut');
});
test('1.0.60: flik som inte svarar beskrivs med typ, mapp och fönster, och glöms när den svarar',async()=>{
 const f=beforeFixture();f.e.hooks.displayTimeout=1;
 f.api.tabs.query=async()=>[{id:4,type:'mail',windowId:1,index:0},{id:70,type:'mail',windowId:1,index:2}];
 f.api.mailTabs={get:async id=>({id,displayedFolder:{name:id===70?'Inkorgen':'Arkiv'}})};
 f.api.windows={get:async id=>({id,type:'normal'})};
 await f.e.enqueue(f.messages.get(1));await f.e.tick();f.before.closed=true;
 f.api.messageDisplay.getDisplayedMessages=id=>id===70?new Promise(()=>{}):Promise.resolve([]);
 await f.e.tick();
 const tabs=f.e.displayState().tabs;
 assert.equal(tabs.length,1);
 assert.deepEqual({id:tabs[0].id,type:tabs[0].type,folder:tabs[0].folder,windowType:tabs[0].windowType,count:tabs[0].count,closable:tabs[0].closable},{id:70,type:'mail',folder:'Inkorgen',windowType:'normal',count:1,closable:true});
 assert(tabs[0].since>0);
 assert(f.debugs.some(t=>/flik 70 \(mejlflik, mapp Inkorgen, huvudfonster\) svarade inte/.test(t)),'loggen säger vilken flik');
 /* Fliken svarar igen: den glöms. */
 f.api.messageDisplay.getDisplayedMessages=async()=>[];
 f.advance(10*60000);await f.e.tick();
 assert.equal(f.e.displayState().tabs.length,0);
});
test('1.0.60: huvudfönstrets första mejlflik går inte att stänga, andra flikar går',()=>{
 const f=fixture();
 assert.equal(f.e.tabClosable({type:'mail',index:0}),false);
 assert.equal(f.e.tabClosable({type:'mail',index:3}),true);
 assert.equal(f.e.tabClosable({type:'messageDisplay',index:0}),true);
 assert.equal(f.e.tabClosable({type:'content',index:2}),false);
});

/* 1.0.62: när du stänger läsfönstret flyttas just det mejlet direkt – inte
   efter att resten av kön har visats. */
test('1.0.62: stängt läsfönster: mejlet tas först i kön och flyttas efter två sekunder',async()=>{
 const f=beforeFixture();f.messages.set(2,{...msg(2),read:false});
 const closed=new Set();f.e.hooks.beforeMove=async(m,record)=>closed.has(record.key);
 await f.e.enqueue(f.messages.get(2));await f.e.enqueue(f.messages.get(1));
 await f.e.tick();assert.equal(f.api.calls.length,0);
 const key1=[...f.e.pending.values()].find(j=>j.id===1).record.key;
 closed.add(key1);
 assert.equal(f.e.readerClosed(key1),true);
 assert.equal([...f.e.pending.keys()][0],1,'mejlet du stängde ligger först');
 f.advance(2100);await f.e.tick();
 assert.deepEqual(f.api.calls.map(c=>c.ids[0]),[1],'flyttas direkt, före resten');
 assert.equal(f.e.pending.has(2),true,'nästa mejl väntar på sitt fönster');
});
test('1.0.62: stängt läsfönster i en regel som väntade ger regeln turen direkt',async()=>{
 const f=beforeFixture();f.e.config.rules.push(C.validateRule({...base(),id:'rule2',name:'Order',target:'other',conditions:[{field:'subject',op:'contains',value:'Order'}],match:'all',unreadAction:'window',openTiming:'before',readFilter:'unread'}));
 f.messages.set(2,{...msg(2),subject:'Order 5',read:false});
 const closed=new Set();f.e.hooks.beforeMove=async(m,record)=>closed.has(record.key);
 await f.e.enqueue(f.messages.get(1));await f.e.enqueue(f.messages.get(2));
 await f.e.tick();f.advance(61000);await f.e.tick();
 assert.deepEqual(f.e.ruleState().parked.map(p=>p.id),['rule1'],'regel 1 väntar');
 const key1=[...f.e.pending.values()].find(j=>j.id===1).record.key;closed.add(key1);
 f.e.readerClosed(key1);
 assert.equal(f.e.ruleState().active,'rule1');assert.equal(f.e.ruleState().parked.length,0);
 f.advance(2100);await f.e.tick();
 assert.deepEqual(f.api.calls.map(c=>c.ids[0]),[1]);
});
test('1.0.62: okänt eller redan flyttat mejl ändrar inget',()=>{
 const f=beforeFixture();assert.equal(f.e.readerClosed('finns-inte'),false);
});

/* 1.0.64: viloperiod vardagar 20:00–08:30 och hela helgen. */
test('1.0.64: viloperiodens tider: kvällar, nätter och hela helgen till måndag 08:30',()=>{
 const at=(y,mo,d,h,mi)=>new Date(y,mo-1,d,h,mi).getTime(),cfg=C.defaults();
 const st=t=>C.restState(cfg,t);
 assert.equal(st(at(2026,12,10,19,59)).resting,false,'torsdag 19:59 arbetar');
 assert.equal(st(at(2026,12,10,20,0)).resting,true,'torsdag 20:00 vilar');
 assert.equal(st(at(2026,12,10,20,0)).until,at(2026,12,11,8,30),'till fredag 08:30');
 assert.equal(st(at(2026,12,11,8,30)).resting,false,'fredag 08:30 arbetar');
 assert.equal(st(at(2026,12,11,20,30)).until,at(2026,12,14,8,30),'fredag kväll vilar till måndag 08:30');
 assert.equal(st(at(2026,12,12,12,0)).resting,true,'lördag vilar');
 assert.equal(st(at(2026,12,13,23,0)).until,at(2026,12,14,8,30),'söndag kväll till måndag');
 assert.equal(st(at(2026,12,14,8,29)).resting,true);assert.equal(st(at(2026,12,14,8,30)).resting,false);
 assert.equal(C.restState({...cfg,restWeekend:false},at(2026,12,12,12,0)).resting,false,'utan helgvila arbetar lördag dagtid');
 assert.equal(C.restState({...cfg,restOn:false},at(2026,12,10,23,0)).resting,false,'avstängd viloperiod');
});
test('1.0.64: viloperiodens inställningar valideras och äldre konfigurationer får standard',()=>{
 const old={...C.defaults()};for(const k of ['restOn','restFrom','restTo','restWeekend'])delete old[k];
 const c=C.config(old);assert.equal(c.restOn,true);assert.equal(c.restFrom,'20:00');assert.equal(c.restTo,'08:30');assert.equal(c.restWeekend,true);
 for(const bad of [{restFrom:'8:30'},{restTo:'24:00'},{restOn:1},{restWeekend:'ja'}])assert.throws(()=>C.config({...C.defaults(),...bad}));
});
test('1.0.64: under viloperioden flyttas inget, efteråt fortsätter allt',async()=>{
 const f=fixture({moveMode:'direct'});let resting=true;f.e.hooks.restState=()=>({resting,until:0});
 await f.e.enqueue(f.messages.get(1));await f.e.tick();await f.e.tick();
 assert.equal(f.api.calls.length,0,'vilar');assert(f.logs.some(l=>/viloperiod: alla regler vilar/.test(JSON.stringify(l))));
 resting=false;await f.e.tick();
 assert.equal(f.api.calls.length,1,'flyttar efter vilan');assert(f.logs.some(l=>/viloperiod slut/.test(JSON.stringify(l))));
});
test('1.0.64: under viloperioden flyttas ändå mejlet vars läsfönster du själv stängde',async()=>{
 const f=beforeFixture();f.messages.set(2,{...msg(2),read:false});f.e.hooks.restState=()=>({resting:true,until:0});
 const closed=new Set();f.e.hooks.beforeMove=async(m,record)=>closed.has(record.key);
 await f.e.enqueue(f.messages.get(1));await f.e.enqueue(f.messages.get(2));
 const job2=[...f.e.pending.values()].find(j=>j.id===2),key=job2.record.key;job2.record.openedBefore=true;/* fönstret har visats */closed.add(key);f.e.readerClosed(key);
 f.advance(2100);await f.e.tick();
 assert.deepEqual(f.api.calls.map(c=>c.ids[0]),[2]);assert.equal(f.e.pending.has(1),true,'resten vilar');
});
test('1.0.64: flik som inte svarat på 1 min hoppas över – övriga mejl flyttas, kända mejl i fliken skyddas',async()=>{
 const f=fixture();f.e.hooks.displayTimeout=1;f.messages.set(2,msg(2));
 const real=f.api.messageDisplay.getDisplayedMessages;f.api.tabs.query=async()=>[{id:6,type:'messageDisplay',windowId:1},{id:1,type:'mail',windowId:1}];
 f.api.messageDisplay.getDisplayedMessages=id=>id===6?new Promise(()=>{}):real(id);delete f.api.messageDisplay.getDisplayedMessage;
 f.e.noteDisplayed(6,[{id:1}]);
 await f.e.enqueue(f.messages.get(1));await f.e.enqueue(f.messages.get(2));
 await f.e.tick();assert.equal(f.api.calls.length,0,'första minuten väntar allt');
 assert.equal(f.e.displayState().tabs[0].skipped,false);
 f.advance(61000);await f.e.tick();f.advance(3000);await f.e.tick();f.advance(3000);await f.e.tick();
 assert.deepEqual(f.api.calls.map(c=>c.ids[0]),[2],'mejl 2 flyttas trots att flik 6 inte svarar');
 assert.equal(f.e.pending.has(1),true,'mejl 1 visas i flik 6 och flyttas inte');
 assert.equal(f.e.displayState().tabs[0].skipped,true,'fliken visas som överhoppad');
 assert(f.logs.some(l=>/flik 6 .*hoppas over, ovriga mejl flyttas \(1 kant mejl i fliken skyddas\)/.test(JSON.stringify(l))));
 assert.equal(f.e.fault,'');
});
test('1.0.64: överhoppad flik som svarar igen räknas som vanligt',async()=>{
 const f=fixture();f.e.hooks.displayTimeout=1;let hang=true;
 const real=f.api.messageDisplay.getDisplayedMessages;f.api.tabs.query=async()=>[{id:6,type:'messageDisplay',windowId:1}];
 f.api.messageDisplay.getDisplayedMessages=id=>hang?new Promise(()=>{}):real(id);delete f.api.messageDisplay.getDisplayedMessage;
 await assert.rejects(f.e.readDisplayed());f.advance(61000);
 assert.equal((await f.e.readDisplayed()).size,0);assert.equal(f.e.displayStuckTabs.get(6).skipped,true);
 hang=false;f.advance(61000);await f.e.readDisplayed();
 assert.equal(f.e.displayStuckTabs.has(6),false,'fliken svarar igen');
});
test('1.0.64: skipJob lägger mejlet sist i kön',async()=>{
 const f=fixture();f.messages.set(2,msg(2));await f.e.enqueue(f.messages.get(1));await f.e.enqueue(f.messages.get(2));
 const key=[...f.e.pending.values()][0].record.key;assert.equal(f.e.skipJob(key),true);
 assert.deepEqual([...f.e.pending.keys()],[2,1]);assert.equal(f.e.skipJob('nej'),false);
});

/* 1.0.65: mappcachen gäller per regel. Förr hoppade alla regler efter den första
   över Inkorgen (cachade), så Fortnox-mejlen hittades aldrig av svepet. */
test('1.0.65: en regel som läst Inkorgen får inte göra att nästa regel hoppar över den',async()=>{
 const f=fixture({folderInfo:true,moveMode:'direct'});
 f.messages.clear();
 f.messages.set(7,{...msg(7),author:'Fortnox Status <noreply@fortnox.se>',subject:'Planerat underhåll'});
 const google={...base(),id:'google',name:'Mejl från google.com',conditions:[{field:'domain',op:'equals',value:'google.com'}]};
 const fortnox={...base(),id:'fortnox',name:'Mejl från fortnox.se',target:'third',conditions:[{field:'domain',op:'equals',value:'fortnox.se'}]};
 f.e.config.rules=[C.validateRule(google)];
 const g=await f.e.catchUp('google');assert.equal(g.matched,0);assert(g.searchedFolders>=1,'google läser Inkorgen');
 f.e.config.rules=[C.validateRule(google),C.validateRule(fortnox)];
 const r=await f.e.catchUp('fortnox');
 assert.equal(r.cachedFolders,0,'Inkorgen är inte cachad för fortnox-regeln');
 assert.equal(r.matched,1);assert.equal(r.queued,1,'Fortnox-mejlet köas');
 const again=await f.e.catchUp('google');assert(again.cachedFolders>=1,'cachen gäller fortfarande per regel');
});
test('1.0.65: sweepAll hittar mejl för alla regler i samma mapp',async()=>{
 const f=fixture({folderInfo:true,moveMode:'direct'});f.messages.clear();
 f.messages.set(7,{...msg(7),author:'Fortnox Status <noreply@fortnox.se>',subject:'Underhåll'});
 f.e.config.rules=[C.validateRule({...base(),id:'google',conditions:[{field:'domain',op:'equals',value:'google.com'}]}),C.validateRule({...base(),id:'fortnox',target:'third',conditions:[{field:'domain',op:'equals',value:'fortnox.se'}]})];
 const r=await f.e.sweepAll();assert.equal(r.queued,1,'Fortnox-mejlet hittas fast google-regeln läste Inkorgen först');
});

test('1.0.66: en cachepost gäller högst tre timmar',async()=>{
 const f=fixture({folderInfo:true});
 f.messages.set(9,{...msg(9),subject:'Hej',author:'x@other.invalid',folder:{id:'brt',accountId:'a'}});
 await f.e.catchUp('rule1');
 assert((await f.e.catchUp('rule1')).cachedFolders>=1,'oförändrad mapp hoppas över');
 f.advance(3*3600000);
 assert.equal((await f.e.catchUp('rule1')).cachedFolders,0,'efter tre timmar läses mappen om');
});

test('1.0.67: konflikt med olika fält berättar vilka villkor som krockar',()=>{
 const wp=mkRule('wp',{target:'wp',conditions:[cmp('subject','contains','wordpress')]});
 const fx=mkRule('fx',{target:'fx',conditions:[cmp('domain','equals','fortnox.se')]});
 const [c]=C.conflicts([wp,fx]);
 assert.deepEqual(c.fields,[],'inga gemensamma fält');
 assert.equal(c.example.a[0].value,'wordpress');assert.equal(c.example.b[0].value,'fortnox.se');
 const any=mkRule('any',{target:'x',match:'any',conditions:[cmp('domain','equals','yahoo.com'),cmp('subject','contains','faktura')]});
 const [d]=C.conflicts([any,fx]);assert.deepEqual(d.example.a.map(x=>x.value),['faktura'],'bara villkoret som kan sammanfalla visas');
});

test('1.0.68: Från-adress och domän som inte hör ihop krockar inte (Wordpress mot Fortnox)',()=>{
 const wp=mkRule('wp',{target:'wp',match:'any',conditions:[cmp('sender','equals','wordpress@limoeurope.com'),cmp('sender','equals','wordpress@limoeurope.se')]});
 const fx=mkRule('fx',{target:'fx',conditions:[cmp('domain','equals','fortnox.se')]});
 assert.equal(C.conflicts([wp,fx]).length,0,'en limoeurope-adress har aldrig domänen fortnox.se');
 const lim=mkRule('lim',{target:'lim',conditions:[cmp('domain','equals','limoeurope.se')]});
 assert.equal(C.conflicts([wp,lim]).length,1,'samma domän kan krocka');
 const part=mkRule('part',{target:'p',conditions:[cmp('sender','contains','wordpress')]});
 assert.equal(C.conflicts([part,fx]).length,1,'"innehåller wordpress" kan finnas i en fortnox-adress');
 const endsWrong=mkRule('ew',{target:'e',conditions:[cmp('sender','ends','@limoeurope.se')]});
 assert.equal(C.conflicts([endsWrong,fx]).length,0);
 assert.equal(C.conflicts([endsWrong,lim]).length,1);
});

/* 1.0.73: en spärrad väg får inte svälja matchade mejl tyst. */
test('1.0.73: svepet räknar och loggar mejl som stoppas av en spärr',async()=>{
 const setup=()=>{
  const f=fixture({folderInfo:true,moveMode:'direct'});f.messages.clear();
  f.messages.set(7,{...msg(7),author:'Fortnox <noreply@fortnox.se>',subject:'Faktura'});
  const rule=C.validateRule({...base(),id:'fortnox',name:'Mejl från fortnox.se',target:'third',conditions:[{field:'domain',op:'equals',value:'fortnox.se'}]});
  f.e.config.rules=[rule];const lines=[];const prev=f.e.hooks.debug;f.e.hooks.debug=t=>{lines.push(t);prev?.(t);};
  return {f,rule,lines};
 };
 {const {f,rule}=setup();
  f.e.faultHolds.set('folder:third',{});
  const r=await f.e.sweepRuleChecked(rule,{force:true});assert.equal(r.isolated,true,'spärrad målmapp: regeln hoppas över som förut');}
 {const {f,rule}=setup();
  const ok=await f.e.sweepRuleChecked(rule,{force:true});assert.equal(ok.queued,1);assert.equal(ok.holdBlocked,0);assert.equal(ok.rejected,0);}
 {const {f,rule,lines}=setup();
  /* Spärren slår till först när mejlet ska köas (t.ex. målkontot spärrat mitt i svepet). */
  f.e.faultHolds.set('folder:third',{});
  let queried=false;const q=f.api.messages.query;f.api.messages.query=async(...a)=>{queried=true;return q(...a);};
  const real=f.e.routeHeld.bind(f.e);f.e.routeHeld=(s,t,a)=>queried?real(s,t,a):false;
  const held=await f.e.sweepRuleChecked(rule,{force:true});
  assert.equal(held.queued,0);assert.equal(held.holdBlocked,1,'mejlet räknas som spärrat');
  assert(lines.some(t=>/sparrade=1 avvisade=0/.test(t)),'svepraden visar spärren: '+lines.find(t=>/^svep regel/.test(t)));
  assert(lines.some(t=>/1 mejl och \d+ mappar vantar pa en sparr \(folder:third\)/.test(t)),'och vilken spärr det gäller');}
});
/* 1.0.74: ett öppet mejl stängs, flyttas och öppnas igen i målmappen. */
test('1.0.74: öppet mejl släpps, flyttas och öppnas igen',async()=>{
 const f=fixture();f.shown.add(1);const released=[],reopened=[];
 f.e.hooks.releaseShown=async m=>{released.push(m.id);f.shown.delete(m.id);return {ok:true,location:'tab',what:'meddelandeflik'};};
 f.e.hooks.reopenShown=a=>{reopened.push(a);};
 await f.ready();await drain(f.e);
 assert.deepEqual(released,[1]);assert.equal(f.api.calls.length,1,'flyttas trots att det visades');
 assert.equal(reopened.length,1);assert.equal(reopened[0].location,'tab');assert.equal(reopened[0].targetFolderId,f.api.calls[0].target);
 assert.equal(reopened[0].headerMessageId,f.messages.get(1001).headerMessageId);
 assert(f.debugs.some(t=>/oppnas igen efter flytten/.test(t))||f.logs.some(l=>/oppnas igen efter flytten/.test(l.data?.detail||'')));
});
test('1.0.74: fliken går inte att släppa - mejlet väntar som förut',async()=>{
 const f=fixture();f.shown.add(1);let reopened=0;
 f.e.hooks.releaseShown=async()=>null;f.e.hooks.reopenShown=()=>{reopened++;};
 await f.ready();await drain(f.e);
 assert.equal(f.api.calls.length,0);assert.equal(reopened,0);assert.equal(f.e.pending.size,1);
});
test('1.0.74: avslagen inställning rör aldrig fliken',async()=>{
 const f=fixture();f.e.config.reopenShown=false;f.shown.add(1);let asked=0;
 f.e.hooks.releaseShown=async()=>{asked++;return {ok:true,location:'tab'};};
 await f.ready();await drain(f.e);
 assert.equal(asked,0);assert.equal(f.api.calls.length,0);assert.equal(f.e.pending.size,1);
});
test('1.0.74: ett mejl som inte visas öppnas inte igen',async()=>{
 const f=fixture();let reopened=0,asked=0;
 f.e.hooks.releaseShown=async()=>{asked++;return {ok:true};};f.e.hooks.reopenShown=()=>{reopened++;};
 await f.ready();await drain(f.e);
 assert.equal(f.api.calls.length,1);assert.equal(asked,0);assert.equal(reopened,0);
});
test('1.0.74: inställningen är på som standard och äldre konfigurationer får den',()=>{
 assert.equal(C.defaults().reopenShown,true);const old=C.defaults();delete old.reopenShown;
 assert.equal(C.config(old).reopenShown,true);assert.equal(C.config({...C.defaults(),reopenShown:false}).reopenShown,false);
 assert.throws(()=>C.config({...C.defaults(),reopenShown:'ja'}));
});
test('1.0.74: SortBros eget läsfönster och olästa mejl släpps aldrig',async()=>{
 const f=fixture();f.shown.add(1);let asked=0;
 f.e.hooks.releaseShown=async()=>{asked++;return {ok:true,location:'tab'};};f.e.hooks.windowOpen=async()=>true;
 await f.ready();await drain(f.e);assert.equal(asked,0,'läsfönstret skyddas');assert.equal(f.api.calls.length,0);
 const g=fixture();g.shown.add(1);let asked2=0;
 g.e.hooks.releaseShown=async()=>{asked2++;return {ok:true,location:'tab'};};
 await g.e.enqueue(g.messages.get(1));g.messages.get(1).read=false;await g.e.tick();g.advance();await g.e.tick();await drain(g.e);
 assert.equal(asked2,0,'oläst mejl i läsläget stängs aldrig');assert.equal(g.api.calls.length,0);
});
/* 1.0.75: en mapp som inte hann svara spärras inte, och gamla spärrar läks. */
test('1.0.75: tidsgräns i mappsökningen hoppar över mappen utan spärr och provas nästa svep',async()=>{
 const f=fixture(),query=f.api.messages.query;let attempts=0;f.e.hooks.queryTimeout=5;
 f.api.messages.query=async q=>{if(q.folderId==='sub1'){attempts++;return new Promise(()=>{});}return query(q);};
 const r=await f.e.sweepAll({force:true});await f.e.sweepAll({force:true});
 assert.equal(attempts,2,'provas igen nästa svep');assert.equal(f.e.faultHolds.size,0,'ingen spärr');assert.equal(f.e.fault,'');
 assert(f.debugs.some(t=>/sub1 svarade inte i tid \(\d+ s\) - hoppas over/.test(t)));
});
const hold=(folderId,extra={})=>({id:'incident-1-1',at:1,scope:'folder',phase:'folder_query',reason:'timeout',called:false,accountId:'a',folderId,source:folderId,target:'archive',ruleId:'r1',code:'move_error',...extra});
test('1.0.75: en spärrad mapp som svarar igen hävs automatiskt',async()=>{
 const f=fixture();f.e.restoreHealth({global:null,holds:[hold('sub1'),{...hold(''),id:'incident-1-2',scope:'account',phase:'accounts_validate',accountId:'b',folderId:''}]});
 f.api.accounts.get=async id=>id==='b'?{id:'b'}:null;
 let saved=0;f.e.hooks.persistHealth=async()=>{saved++;};let kicked=0;f.e.hooks.kick=()=>{kicked++;};
 assert.equal(await f.e.healHolds(),2);assert.equal(f.e.faultHolds.size,0);assert.equal(saved,1,'sparas');assert.equal(kicked,1,'kön fortsätter');
 assert(f.logs.some(l=>/sparr havd automatiskt: folder sub1 svarar igen \(var folder_query\/timeout\)/.test(l.data?.detail||'')));
});
test('1.0.75: en spärrad mapp som fortfarande inte svarar ligger kvar och provas med växande paus',async()=>{
 const f=fixture();f.e.restoreHealth({global:null,holds:[hold('sub1')]});
 const query=f.api.messages.query;let probes=0;f.api.messages.query=async q=>{if(q.folderId==='sub1'){probes++;throw Error('fortfarande trasig');}return query(q);};
 assert.equal(await f.e.healHolds(),0);assert.equal(f.e.faultHolds.size,1);assert.equal(probes,1);
 await f.e.healHolds();assert.equal(probes,1,'ingen tät slinga');
 f.advance(2*60000);await f.e.healHolds();assert.equal(probes,2,'nytt försök efter 2 min');
 f.advance(2*60000);await f.e.healHolds();assert.equal(probes,2,'nästa paus är 10 min');
 f.advance(8*60000);await f.e.healHolds();assert.equal(probes,3);
 f.e.fault='storage_error';f.advance(3600000);await f.e.healHolds();assert.equal(probes,3,'ingen läkning under ett globalt fel');
});
test('1.0.75: oanvändbar eller skrivskyddad mapp hävs aldrig',async()=>{
 const f=fixture();f.e.restoreHealth({global:null,holds:[hold('sub1')]});
 f.api.folders.getFolderCapabilities=async()=>({canAddMessages:true,canDeleteMessages:false});
 assert.equal(await f.e.healHolds(),0);assert.equal(f.e.faultHolds.size,1);
 const g=fixture();g.e.restoreHealth({global:null,holds:[hold('sub1')]});g.api.folders.get=async()=>{throw Error('borta');};
 assert.equal(await g.e.healHolds(),0);assert.equal(g.e.faultHolds.size,1);
});
test('1.0.75: efter hävd spärr flyttas mejl till mappen igen',async()=>{
 const f=fixture();f.e.restoreHealth({global:null,holds:[hold(f.e.config.rules[0].target)]});
 await f.e.enqueue(f.messages.get(1));await f.e.tick();f.advance();await f.e.tick();assert.equal(f.api.calls.length,0,'spärrad');
 assert.equal(await f.e.healHolds(),1);
 await f.e.enqueue(f.messages.get(1));await f.e.tick();f.advance();await f.e.tick();await drain(f.e);assert.equal(f.api.calls.length,1,'flyttas efter läkning');
});
test('1.0.76: hävd spärr glömmer mappbilden och ber om ett svep',async()=>{
 const f=fixture();f.e.restoreHealth({global:null,holds:[hold('sub1')]});
 f.e.folderCache.set('inbox',{byRule:new Map([['r1',{scanned:true}]])});let asked=0;f.e.hooks.healed=n=>{asked=n;};
 assert.equal(await f.e.healHolds(),1);assert.equal(asked,1);assert.equal(f.e.folderCache.size,0,'inkorgen läses om');
});
test('1.0.77: användaren låser upp en mapp, eller alla',async()=>{
 const f=fixture();f.e.restoreHealth({global:null,holds:[hold('sub1'),{...hold('brt'),id:'incident-1-2'},{...hold('third'),id:'incident-1-3'}]});
 f.e.folderCache.set('inbox',{byRule:new Map()});
 assert.equal(await f.e.unlockHolds(['folder:sub1']),1);assert.deepEqual([...f.e.faultHolds.keys()],['folder:brt','folder:third']);
 assert.equal(f.e.folderCache.size,0,'mappbilden glöms');
 assert(f.logs.some(l=>/sparr upplast av anvandaren: folder sub1/.test(l.data?.detail||'')));
 await assert.rejects(f.e.unlockHolds(['folder:okand']),'okänd spärr avvisas');await assert.rejects(f.e.unlockHolds([]));
 assert.equal(await f.e.unlockHolds('all'),2);assert.equal(f.e.faultHolds.size,0);
 await assert.rejects(f.e.unlockHolds('all'),'inget att låsa upp');
});
test('1.0.77: upplåsning rör aldrig ett globalt stopp eller en osäker flytt',async()=>{
 const f=fixture();f.e.restoreHealth({global:{...hold(''),scope:'global',folderId:'',called:null,code:'uncertain_move',phase:'move_call',reason:'not_confirmed'},holds:[hold('sub1')]});
 await f.e.unlockHolds('all');assert.equal(f.e.faultHolds.size,0);assert.equal(f.e.failure.code,'uncertain_move');assert.equal(f.e.fault,'uncertain_move');
});

/* 1.0.81 */
test('1.0.81: väntraden skrivs högst var 5:e minut, med hur länge det pågått',()=>{
 const f=fixture();
 assert.equal(f.e.quietDebug('k','visas fortfarande'),true);
 for(let i=0;i<70;i++){f.advance(4000);f.e.quietDebug('k','visas fortfarande');}
 assert.equal(f.debugs.filter(t=>/visas fortfarande/.test(t)).length,1,'en rad under knappt 5 min');
 f.advance(30000);f.e.quietDebug('k','visas fortfarande');
 const lines=f.debugs.filter(t=>/visas fortfarande/.test(t));
 assert.equal(lines.length,2);assert.match(lines[1],/fortfarande, sedan 5 min/);
});
test('1.0.81: en mapp som inte hann svara får dubbel tid nästa svep',async()=>{
 const f=fixture(),query=f.api.messages.query;let attempts=0;f.e.hooks.queryTimeout=5;f.e.hooks.slowQueryTimeout=200;
 f.api.messages.query=async q=>{if(q.folderId==='sub1'){attempts++;if(attempts===1)return new Promise(()=>{});await new Promise(r=>setTimeout(r,30));}return query(q);};
 assert.equal(f.e.queryTimeoutFor('sub1'),5);
 await f.e.sweepAll({force:true});
 assert.equal(f.e.queryTimeoutFor('sub1'),200,'långsam mapp får längre tid');assert.equal(f.e.queryTimeoutFor('inbox'),5,'andra mappar som förut');
 assert(f.debugs.some(t=>/sub1 svarade inte i tid .*200/.test(t)||/sub1 svarade inte i tid/.test(t)));
 const before=f.debugs.filter(t=>/sub1 svarade inte i tid/.test(t)).length;
 await f.e.sweepAll({force:true});
 assert.equal(attempts,2);assert.equal(f.debugs.filter(t=>/sub1 svarade inte i tid/.test(t)).length,before,'andra gången hinner mappen svara');
 assert.equal(f.e.faultHolds.size,0);assert.equal(f.e.fault,'');
});
test('1.0.81: pausen mellan mappar blir längre när Thunderbird är långsam',()=>{
 const f=fixture();delete f.e.hooks.ackTimeout;delete f.e.hooks.folderGapMs;
 const base=f.e.folderGap();
 assert.equal(f.e.sweepGap(500),base);assert.equal(f.e.sweepGap(3500),Math.max(base,3500));assert.equal(f.e.sweepGap(60000),Math.max(base,5000),'högst 5 s');
});
test('1.0.81: Avbryt svep stoppar svepet men inte bevakningen',async()=>{
 const f=fixture(),query=f.api.messages.query;
 assert.equal(f.e.cancelSweep(),false,'inget svep pågår');
 let seen=null;
 f.api.messages.query=async q=>{if(q.folderId==='inbox'){seen=f.e.sweepProgress&&{...f.e.sweepProgress};f.e.cancelSweep();}return query(q);};
 const r=await f.e.sweepAll({force:true});
 assert.equal(r.cancelled,true);assert.equal(f.e.fault,'');assert.equal(f.e.enabled(),true);
 assert(seen&&seen.folders>0&&seen.rules>=1,'förloppet syns under svepet');
 assert.equal(f.e.sweepProgress,null,'förloppet rensas efteråt');assert.equal(f.e.sweepCancel,false);
 assert(f.debugs.some(t=>/svep avbrutet av anvandaren/.test(t)));
 f.api.messages.query=query;const r2=await f.e.sweepAll({force:true});assert.notEqual(r2.cancelled,true,'nästa svep går som vanligt');
});
test('1.0.81: mejl som väntat länge för att de är öppna listas med flik',()=>{
 const f=fixture();const now=f.e.now();
 f.e.config.rules[0].name='Fortnox';
 f.e.pending.set(5,{id:5,record:{ruleId:f.e.config.rules[0].id},shownSince:now-15*3600000});
 f.e.pending.set(6,{id:6,record:{ruleId:'x'},shownSince:now-60000});
 f.e.tabKnown.set(4,[{id:5}]);
 const s=f.e.shownState();
 assert.equal(s.length,1,'bara de som väntat minst 10 min');
 assert.equal(s[0].id,5);assert.equal(s[0].tabId,4);assert.equal(s[0].ruleName,'Fortnox');
});
test('1.0.81: röda dagar och semester',()=>{
 const day=k=>{const [y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d,12);};
 for(const [d,name] of [['2026-01-01','Nyårsdagen'],['2026-01-06','Trettondedag jul'],['2026-04-03','Långfredagen'],['2026-04-06','Annandag påsk'],['2026-05-01','Första maj'],['2026-05-14','Kristi himmelsfärdsdag'],['2026-06-06','Nationaldagen'],['2026-06-19','Midsommarafton'],['2026-10-31','Alla helgons dag'],['2026-12-24','Julafton'],['2026-12-31','Nyårsafton'],['2027-03-26','Långfredagen'],['2027-06-25','Midsommarafton']])assert.equal(C.holidaySE(day(d)),name,d);
 for(const d of ['2026-12-23','2026-06-18','2026-04-07'])assert.equal(C.holidaySE(day(d)),'',d);
 const cfg={...C.REST_DEFAULT,restOn:true};
 const jul=C.restState(cfg,new Date(2026,11,24,12).getTime());assert.equal(jul.resting,true);assert.equal(jul.reason,'holiday');
 assert.equal(C.restState({...cfg,restHolidays:false},new Date(2026,11,24,12).getTime()).resting,false,'julafton 2026 är en torsdag');
 const vac={...C.REST_DEFAULT,restOn:false,vacationFrom:'2026-07-06',vacationTo:'2026-07-31'};
 const v=C.restState(vac,new Date(2026,6,15,12).getTime());assert.equal(v.resting,true);assert.equal(v.reason,'vacation');
 assert(v.until>=new Date(2026,7,1).getTime(),'vilar till dagen efter sista semesterdagen');
 assert.equal(C.restState(vac,new Date(2026,7,3,12).getTime()).resting,false);
 assert.equal(C.validRest(vac),true);
 assert.equal(C.validRest({...vac,vacationTo:'2026-07-01'}),false,'fel ordning');
 assert.equal(C.validRest({...vac,vacationTo:'2028-07-01'}),false,'högst ett år');
 assert.equal(C.validRest({...vac,vacationFrom:'',vacationTo:''}),true);
});
