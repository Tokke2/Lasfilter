#!/usr/bin/env python3
"""Kontrollerar att release-filerna hör ihop innan de publiceras.

Körs av .github/workflows/release-assets.yml och av tools/ship.sh.
Ett tyst fel här betyder att Thunderbird aldrig uppdaterar, så varje
kontroll är hård: den avbryter med felkod 1 i stället för att varna.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ADDON_ID = 'lasfilter@lokala-verktyg.invalid'

errors = []


def check(ok, message):
    if not ok:
        errors.append(message)
    print(('OK   ' if ok else 'FEL  ') + message)


manifest = json.loads((ROOT / 'addon' / 'manifest.json').read_text(encoding='utf-8'))
updates = json.loads((ROOT / 'updates.json').read_text(encoding='utf-8'))
version = manifest['version']
gecko = (manifest.get('browser_specific_settings') or manifest.get('applications') or {}).get('gecko') or {}
entry = (updates.get('addons') or {}).get(ADDON_ID) or {}
items = entry.get('updates') or []
item = items[0] if items else {}

xpi = ROOT / 'SortBro-Thunderbird.xpi'
digest = hashlib.sha256(xpi.read_bytes()).hexdigest()
sidecar = (ROOT / 'SortBro-Thunderbird.xpi.sha256').read_text(encoding='utf-8').split()

check(re.fullmatch(r'\d+\.\d+\.\d+', version) is not None,
      f'versionen {version} har tre delar')
check(gecko.get('id') == ADDON_ID, 'tilläggs-id:t är oförändrat')
check(bool(re.fullmatch(r'https://github\.com/Tokke2/Lasfilter/releases/latest/download/updates\.json',
                        gecko.get('update_url', ''))),
      'uppdateringsadressen följer senaste release')
check(item.get('version') == version,
      f'updates.json säger {item.get("version")}, manifestet {version}')
check(item.get('update_hash') == 'sha256:' + digest,
      'update_hash stämmer med XPI-filen')
check(bool(re.fullmatch(r'https://github\.com/Tokke2/Lasfilter/releases/latest/download/SortBro-Thunderbird\.xpi',
                        item.get('update_link', ''))),
      'nedladdningslänken går via senaste release')
check(sidecar and sidecar[0] == digest,
      'kontrollsumman bredvid filen stämmer med XPI-filen')

# 1.0.71: signaturen måste stämma med den publika nyckeln som är inbyggd i
# Uppdatera-SortBro.bat – annars vägrar skriptet installera.
import base64, subprocess, tempfile
pub = ROOT / 'tools' / 'signing' / 'sortbro-release.pub.pem'
sigfile = ROOT / 'SortBro-Thunderbird.xpi.sig'
sig_ok = False
import os
placeholder = sigfile.exists() and sigfile.read_text(encoding='ascii').strip() == 'SIGNERAS-AV-GITHUB'
if placeholder and os.environ.get('GITHUB_ACTIONS') != 'true':
    # 1.0.79: lokalt utan nyckel – GitHub signerar. I arbetsflödet godtas aldrig platshållaren.
    sig_ok = True
elif placeholder:
    sig_ok = False
elif sigfile.exists() and pub.exists():
    with tempfile.NamedTemporaryFile(suffix='.sig') as t:
        t.write(base64.b64decode(sigfile.read_text(encoding='ascii').strip())); t.flush()
        sig_ok = subprocess.run(['openssl', 'dgst', '-sha256', '-verify', str(pub), '-signature', t.name, str(xpi)],
                                capture_output=True).returncode == 0
check(sig_ok, 'signaturen stämmer med XPI-filen och SortBros publika nyckel')
bat = (ROOT / 'Uppdatera-SortBro.bat').read_text(encoding='utf-8')
mod = re.search(r'<Modulus>([A-Za-z0-9+/=]+)</Modulus>', bat)
pem_mod = ''
if pub.exists():
    txt = subprocess.run(['openssl', 'pkey', '-pubin', '-in', str(pub), '-noout', '-text'], capture_output=True, text=True).stdout
    m = re.search(r'Modulus:\s*([\s0-9a-f:]+)Exponent', txt)
    if m:
        b = bytes.fromhex(re.sub(r'[\s:]', '', m.group(1))).lstrip(b'\x00')
        pem_mod = base64.b64encode(b).decode()
check(bool(mod) and mod.group(1) == pem_mod, 'uppdateringsskriptets inbyggda nyckel är samma som den publika nyckeln')

# ── Säkerhet ────────────────────────────────────────────────────────────
# Tillägget får aldrig tyst få nya rättigheter, ladda kod utifrån eller
# skeppa testfiler. Ändras listan med avsikt ska den ändras här också.
import zipfile
ALLOWED_PERMISSIONS = {'accountsRead', 'accountsFolders', 'messagesRead', 'messagesMove',
                       'messagesUpdate', 'menus', 'storage', 'downloads'}
perms = set(manifest.get('permissions') or [])
check(perms <= ALLOWED_PERMISSIONS,
      'inga nya rättigheter i manifestet' + (f' (nya: {sorted(perms - ALLOWED_PERMISSIONS)})' if perms - ALLOWED_PERMISSIONS else ''))
check(not any(p.startswith(('http', '<all_urls>', '*://')) for p in perms), 'inga webbadressrättigheter')
csp = manifest.get('content_security_policy', '')
for part in ("script-src 'self'", "object-src 'none'", "connect-src 'none'"):
    check(part in csp, f'innehållspolicyn har {part}')
check('unsafe-eval' not in csp and 'unsafe-inline' not in csp, 'innehållspolicyn tillåter varken eval eller inline-skript')
with zipfile.ZipFile(xpi) as z:
    names = z.namelist()
check('manifest.json' in names, 'XPI:n har manifest.json i roten')
check(all(n in names for n in (manifest.get('background') or {}).get('scripts', [])), 'alla bakgrundsskript finns i XPI:n')
bad = [n for n in names if n.startswith(('/', '..')) or '/../' in n or n.split('/')[0] in ('tester', 'node_modules', 'tools', '.git', '.github')
       or n.endswith(('.test.cjs', '.map', '.bat', '.vbs', '.sh', '.py'))]
check(not bad, 'XPI:n innehåller inga test-, skript- eller sökvägsfiler' + (f' ({bad[:5]})' if bad else ''))
remote = []
for n in names:
    if n.endswith(('.html', '.js')):
        text = zipfile.ZipFile(xpi).read(n).decode('utf-8', 'replace')
        if re.search(r'<script[^>]+src=["\']https?:', text) or re.search(r'\beval\s*\(|new\s+Function\s*\(', text):
            remote.append(n)
check(not remote, 'ingen fjärrkod, eval eller new Function i tillägget' + (f' ({remote})' if remote else ''))
check(item.get('update_link', '').startswith('https://'), 'uppdateringen hämtas över https')

if errors:
    print(f'\n{len(errors)} fel – inget publiceras.')
    sys.exit(1)
print(f'\nAllt stämmer: version {version}, sha256 {digest}')
