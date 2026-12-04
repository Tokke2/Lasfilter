/* Release- och säkerhetskontroller (1.0.48).
   Kör: node --test tester/release_safety.test.cjs */
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const ROOT=path.join(__dirname,'..');
const manifest=JSON.parse(fs.readFileSync(path.join(ROOT,'addon','manifest.json'),'utf8'));
const has=cmd=>{try{execFileSync('sh',['-c','command -v '+cmd],{stdio:'ignore'});return true;}catch{return false;}};

test('innehållspolicyn är låst: inga plugin-objekt, ingen nätverkstrafik, ingen eval',()=>{
 const csp=manifest.content_security_policy;
 for(const part of ["script-src 'self'","object-src 'none'","connect-src 'none'","base-uri 'none'","form-action 'none'"])assert(csp.includes(part),part);
 assert.doesNotMatch(csp,/unsafe-(eval|inline)/);
});
test('manifestet ber inte om webbadresser eller nya rättigheter',()=>{
 const allowed=new Set(['accountsRead','accountsFolders','messagesRead','messagesMove','messagesUpdate','menus','storage','downloads']);
 for(const p of manifest.permissions)assert(allowed.has(p),'oväntad rättighet: '+p);
 assert.match(manifest.browser_specific_settings.gecko.update_url,/^https:\/\/github\.com\/Tokke2\/Lasfilter\/releases\/latest\/download\/updates\.json$/);
});
test('tilläggets kod laddar inget utifrån och använder varken eval eller new Function',()=>{
 for(const f of fs.readdirSync(path.join(ROOT,'addon')).filter(f=>/\.(js|html)$/.test(f))){
  const text=fs.readFileSync(path.join(ROOT,'addon',f),'utf8');
  assert.doesNotMatch(text,/<script[^>]+src=["']https?:/,f);
  assert.doesNotMatch(text,/\beval\s*\(|new\s+Function\s*\(/,f);
 }
});
test('releasetexten har nyheter för den aktuella versionen, installation och full XPI-hash',{skip:!has('python3')},()=>{
 const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'sortbro-notes-'));
 fs.writeFileSync(path.join(dir,'SortBro-Thunderbird.xpi'),'xpi');
 fs.writeFileSync(path.join(dir,'updates.json'),'{}');
 const out=execFileSync('python3',[path.join(ROOT,'tools','release_notes.py'),dir],{encoding:'utf8'});
 assert.match(out,new RegExp('## SortBro '+manifest.version.replace(/\./g,'\\.')));
 assert.match(out,/Installera eller uppdatera/);
 assert.match(out,/[0-9a-f]{64}  SortBro-Thunderbird\.xpi/);
 assert.match(out,/\| `updates\.json` \|/);
 const bridge=execFileSync('python3',[path.join(ROOT,'tools','release_notes.py'),dir,'--bridge'],{encoding:'utf8'});
 assert.match(bridge,/Brygga för SortBro 1\.0\.0/);assert.match(bridge,/releases\/latest/);
});
test('arbetsflödet låser verktyg till commit-SHA och städar aldrig bort taggar eller bryggan',()=>{
 const wf=fs.readFileSync(path.join(ROOT,'.github','workflows','release-assets.yml'),'utf8');
 for(const m of wf.matchAll(/uses:\s*(\S+)/g))assert.match(m[1],/@[0-9a-f]{40}$/,m[1]);
 assert.match(wf,/^permissions:\n  contents: read/m);
 assert.doesNotMatch(wf,/--cleanup-tag|git push --delete|refs\/tags.*-X DELETE/);
 assert.match(wf,/grep -vx "\$BRIDGE_TAG"/);
 assert.match(wf,/tools\/release_files\.sh/);assert.match(wf,/tools\/release_notes\.py/);
});
test('releasen samlar alla nio filer med kontrollsummor',()=>{
 const sh=fs.readFileSync(path.join(ROOT,'tools','release_files.sh'),'utf8');
 for(const f of ['SortBro-Thunderbird.xpi','SortBro-Thunderbird.xpi.sha256','updates.json','Uppdatera-SortBro.bat','SortBro-Uppdatera-Tyst.vbs','Schemalagg-SortBro-00.bat','LAS-MIG.md'])assert(sh.includes(f),f);
 assert.match(sh,/SHA256SUMS\.txt/);assert.match(sh,/-eq 9/);
});
