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
test('releasen samlar alla tio filer med kontrollsummor och signatur',()=>{
 const sh=fs.readFileSync(path.join(ROOT,'tools','release_files.sh'),'utf8');
 for(const f of ['SortBro-Thunderbird.xpi','SortBro-Thunderbird.xpi.sha256','SortBro-Thunderbird.xpi.sig','updates.json','Uppdatera-SortBro.bat','SortBro-Uppdatera-Tyst.vbs','Schemalagg-SortBro-00.bat','LAS-MIG.md'])assert(sh.includes(f),f);
 assert.match(sh,/SHA256SUMS\.txt/);assert.match(sh,/-eq 10/);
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

/* 1.0.71: signerade uppdateringar. Uppdateringsskriptet har den publika nyckeln
   inbyggd (modulus/exponent som i .NET) och installerar inget som inte stämmer. */
test('1.0.71: XPI:n är signerad och skriptets inbyggda nyckel verifierar signaturen',()=>{
 const crypto=require('node:crypto');
 const bat=fs.readFileSync(path.join(ROOT,'Uppdatera-SortBro.bat'),'utf8');
 const m=bat.match(/<Modulus>([A-Za-z0-9+/=]+)<\/Modulus><Exponent>([A-Za-z0-9+/=]+)<\/Exponent>/);
 assert(m,'nyckeln finns i skriptet');
 const b64u=s=>Buffer.from(s,'base64').toString('base64url');
 const key=crypto.createPublicKey({key:{kty:'RSA',n:b64u(m[1]),e:b64u(m[2])},format:'jwk'});
 assert.equal(key.asymmetricKeyDetails.modulusLength,3072);
 const pem=fs.readFileSync(path.join(ROOT,'tools','signing','sortbro-release.pub.pem'),'utf8');
 assert.equal(key.export({type:'spki',format:'pem'}).trim(),pem.trim(),'samma nyckel som i tools/signing');
 const xpi=fs.readFileSync(path.join(ROOT,'SortBro-Thunderbird.xpi'));
 /* 1.0.79: GitHub signerar. Lokalt utan nyckel står en platshållare här;
    i arbetsflödet är den redan ersatt och måste verifieras på riktigt. */
 if(fs.readFileSync(path.join(ROOT,'SortBro-Thunderbird.xpi.sig'),'ascii').trim()==='SIGNERAS-AV-GITHUB'){
  assert.notEqual(process.env.GITHUB_ACTIONS,'true','arbetsflödet publicerar aldrig en osignerad fil');return;
 }
 const sig=Buffer.from(fs.readFileSync(path.join(ROOT,'SortBro-Thunderbird.xpi.sig'),'ascii').trim(),'base64');
 assert(crypto.verify('sha256',xpi,{key,padding:crypto.constants.RSA_PKCS1_PADDING},sig),'signaturen stämmer');
 const bad=Buffer.from(xpi);bad[bad.length-1]^=1;
 assert(!crypto.verify('sha256',bad,{key,padding:crypto.constants.RSA_PKCS1_PADDING},sig),'en ändrad fil underkänns');
});
test('1.0.71: skriptet byter aldrig fil när signaturen inte stämmer',()=>{
 const bat=fs.readFileSync(path.join(ROOT,'Uppdatera-SortBro.bat'),'utf8');
 assert.match(bat,/'%LINK%' \+ '\.sig'/,'signaturen hämtas bredvid XPI:n');
 assert.match(bat,/HashAlgorithmName\]::SHA256,\[Security\.Cryptography\.RSASignaturePadding\]::Pkcs1/);
 assert.match(bat,/catch\{ \$ok=\$false \}; if\(-not \$ok\)\{ Write-Output 'SIGN'; exit 4 \}/,'saknad eller felaktig signatur ger SIGN');
 const sign=bat.indexOf('if "%DL%"=="SIGN" goto signfel'),swap=bat.indexOf('6. kopia forst, sedan byte');
 assert(sign>0&&sign<swap,'signaturkontrollen kommer före bytet');
 const label=bat.slice(bat.indexOf(':signfel'));assert.match(label.slice(0,700),/goto slut_fel/);
 assert.doesNotMatch(label.slice(0,700),/Copy-Item|Move-Item/);
 const ignore=fs.readFileSync(path.join(ROOT,'.gitignore'),'utf8');assert.match(ignore,/^\.signing\/$/m,'privata nyckeln är gitignorerad');
 for(const f of fs.readdirSync(path.join(ROOT,'tools','signing')))assert.doesNotMatch(fs.readFileSync(path.join(ROOT,'tools','signing',f),'utf8'),/PRIVATE KEY/,'ingen privat nyckel i repot');
});

/* 1.0.79: signeringen sker i GitHub med hemligheten SORTBRO_SIGNING_KEY. */
test('1.0.79: arbetsflödet signerar före testerna och lämnar aldrig nyckeln kvar',()=>{
 const wf=fs.readFileSync(path.join(ROOT,'.github','workflows','release-assets.yml'),'utf8');
 const sign=wf.indexOf('name: Signera XPI:n'),tests=wf.indexOf('name: Kör tester före publicering');
 assert(sign>0&&sign<tests,'signeringen kommer före testerna');
 const step=wf.slice(sign,tests);
 assert.match(step,/secrets\.SORTBRO_SIGNING_KEY/);
 assert.match(step,/::error::hemligheten SORTBRO_SIGNING_KEY saknas och filen är inte signerad/,'saknad hemlighet plus platshållare stoppar releasen');
 assert.match(step,/= SIGNERAS-AV-GITHUB \]; then/,'platshållaren godtas aldrig');
 assert.match(step,/openssl pkey -in "\$key" -pubout/,'nyckeln måste höra till den publika nyckeln');
 assert.match(step,/rm -f "\$key"/,'nyckelfilen tas bort');
 assert.match(step,/openssl dgst -sha256 -verify tools\/signing\/sortbro-release\.pub\.pem/,'signaturen verifieras');
 assert.doesNotMatch(step,/echo "\$SORTBRO_SIGNING_KEY"|cat "\$key"/,'nyckeln skrivs aldrig ut');
 const ship=fs.readFileSync(path.join(ROOT,'tools','ship.sh'),'utf8');
 assert.match(ship,/echo SIGNERAS-AV-GITHUB > SortBro-Thunderbird\.xpi\.sig/);
});
