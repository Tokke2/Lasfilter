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
 assert.match(out,/SHA256SUMS\.txt/);assert.match(out,/ko-fi\.com\/tokke2/);
 assert(out.length<1500,'releasetexten ska vara kort: '+out.length);
 assert(out.split('\n').filter(l=>/^[-*] /.test(l)).length<=5,'högst fem punkter');
 assert.doesNotMatch(out,/\|---\|/,'ingen filtabell');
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

test('uppdatering rör aldrig appens sparade uppgifter',()=>{
 for(const f of fs.readdirSync(path.join(ROOT,'addon')).filter(f=>f.endsWith('.js'))){
  const text=fs.readFileSync(path.join(ROOT,'addon',f),'utf8');
  assert.doesNotMatch(text,/storage\.local\.(clear|remove)\s*\(/,f+' får inte radera lagringen');
 }
 const bat=fs.readFileSync(path.join(ROOT,'Uppdatera-SortBro.bat'),'utf8');
 assert.doesNotMatch(bat,/browser-extension-data|storage[\\/]default|storage-sync/i,'skriptet rör inte tilläggets lagring');
 for(const line of bat.split(/\r?\n/).filter(l=>/prefs\.js/i.test(l)))assert.doesNotMatch(line,/Set-Content|Add-Content|Out-File|Remove-Item|Move-Item|Copy-Item|>\s*"(?!%WORK%)/,'prefs.js får bara läsas');
 /* Remove-Item får bara ta bort den tillfälliga XPI-filen eller gamla XPI-kopior i Lasfilter\Backup. */
 for(const m of bat.matchAll(/Remove-Item[^;"]*/g)){
  const before=bat.slice(Math.max(0,m.index-120),m.index);
  assert(/^Remove-Item -LiteralPath \$(tmp|f) /.test(m[0])||/\$bak -Filter 'SortBro-\*\.xpi'[^;]*\| $/.test(before),'Remove-Item bara för egna XPI-filer: '+m[0]);
 }
 const bg=fs.readFileSync(path.join(ROOT,'addon','background.js'),'utf8');
 assert.match(bg,/snapshotBeforeUpdate/);assert.match(bg,/storage_protected/);
 assert.match(bg,/if\(App\.storageProtected\)return \{written:false,reason:'protected'\}/);
});
test('ikonerna byggs från en källa och är skarpa',()=>{
 const master=fs.readFileSync(path.join(ROOT,'branding','SortBro-logo.svg'),'utf8');
 assert.equal(fs.readFileSync(path.join(ROOT,'addon','icon.svg'),'utf8'),master,'addon/icon.svg ska vara identisk med mastern');
 for(const f of ['SortBro-logo.svg','SortBro-logo-small.svg','SortBro-logo-horizontal.svg','SortBro-logo-horizontal-print.svg']){
  const t=fs.readFileSync(path.join(ROOT,'branding',f),'utf8');
  assert.doesNotMatch(t,/<filter|feDropShadow|feGaussianBlur|<image/,f+' ska vara skarp vektor');
 }
 assert.doesNotMatch(fs.readFileSync(path.join(ROOT,'branding','SortBro-logo-horizontal-print.svg'),'utf8'),/<text/,'tryckfilen har konturerad text');
});
