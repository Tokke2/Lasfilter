#!/usr/bin/env bash
# Släpper en ny version av SortBro: höjer patchversionen, bygger XPI:n,
# uppdaterar updates.json, kör alla tester och publicerar.
#
#   tools/ship.sh            # höj versionen och publicera
#   tools/ship.sh --check    # bygg och testa, men publicera inte
#
# Varför versionssteg: Thunderbird jämför versionsnummer, inte filinnehåll.
# Utan ett högre nummer uppdateras ingenting, hur många filer som än byts.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"

# Standardgrenen kan överstyras när en Arena-session har fått en egen gren:
#   SHIP_BRANCH=$(git rev-parse --abbrev-ref HEAD) tools/ship.sh
BRANCH=${SHIP_BRANCH:-arena/4044d6f0-lasfilter}
CHECK_ONLY=0
[ "${1:-}" = "--check" ] && CHECK_ONLY=1

say(){ printf '\n\033[1m%s\033[0m\n' "$*"; }
die(){ printf '\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

say "1/7 · kontrollerar läget"
[ "$(git rev-parse --abbrev-ref HEAD)" = "$BRANCH" ] || die "fel gren: $(git rev-parse --abbrev-ref HEAD)"
git fetch -q origin
if git rev-parse -q --verify "refs/remotes/origin/$BRANCH" >/dev/null; then
 git merge-base --is-ancestor origin/$BRANCH HEAD || die "lokala grenen ligger efter origin – kör git reset --hard origin/$BRANCH"
fi
if [ -n "$(git status --porcelain)" ] && [ -z "${SHIP_DIRTY_OK:-}" ]; then
 die "arbetsträdet är inte rent – committa eller städa först"
fi

say "2/7 · höjer versionen"
OLD=$(python3 -c "import json;print(json.load(open('addon/manifest.json'))['version'])")
NEW=$(python3 - "$OLD" <<'PY'
import sys
a,b,c = (int(x) for x in sys.argv[1].split('.'))
print(f"{a}.{b}.{c+1}")
PY
)
python3 - "$OLD" "$NEW" <<'PY'
import json, re, sys
old, new = sys.argv[1], sys.argv[2]

p = 'addon/manifest.json'
s = open(p, encoding='utf-8').read()
s = s.replace(f'"version": "{old}"', f'"version": "{new}"', 1)
open(p, 'w', encoding='utf-8').write(s)

# Reservtexten i gränssnittet hålls i takt; i det riktiga tillägget läses
# versionen ur manifestet, men texten används i förhandsvisningen.
p = 'addon/ui.js'
s = open(p, encoding='utf-8').read()
s = s.replace(f'v{old}', f'v{new}')
open(p, 'w', encoding='utf-8').write(s)

# Samma reservtext finns i ui.html: sidfoten skrivs om av koden, men faller
# tillbaka på den här raden om skriptet inte hunnit köra.
p = 'addon/ui.html'
s = open(p, encoding='utf-8').read()
s = s.replace(f'v{old}', f'v{new}')
open(p, 'w', encoding='utf-8').write(s)

p = 'updates.json'
d = json.load(open(p, encoding='utf-8'))
d['addons']['lasfilter@lokala-verktyg.invalid']['updates'][0]['version'] = new
open(p, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, indent=2) + '\n')
print(f'{old} -> {new}')
PY

say "3/7 · bygger XPI:n"
rm -f /tmp/sortbro-build.xpi
(cd addon && zip -r -X -q /tmp/sortbro-build.xpi . -x '.*' -x '*/.*')
cp /tmp/sortbro-build.xpi SortBro-Thunderbird.xpi
HASH=$(sha256sum SortBro-Thunderbird.xpi | cut -d' ' -f1)
echo "$HASH  SortBro-Thunderbird.xpi" > SortBro-Thunderbird.xpi.sha256
python3 - "$HASH" <<'PY'
import json, sys
h = sys.argv[1]
p = 'updates.json'
d = json.load(open(p, encoding='utf-8'))
d['addons']['lasfilter@lokala-verktyg.invalid']['updates'][0]['update_hash'] = 'sha256:' + h
open(p, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, indent=2) + '\n')
print('sha256', h)
PY

# 1.0.71: signatur. Uppdatera-SortBro.bat har den publika nyckeln inbyggd och
# installerar inget som inte är signerat med den.
# 1.0.79: den privata nyckeln är en hemlighet i GitHub (SORTBRO_SIGNING_KEY) och
# arbetsflödet signerar. Finns en lokal kopia i .signing/ signeras här också
# (samma signatur – RSA PKCS#1 v1.5 är deterministisk); annars skrivs en
# platshållare som arbetsflödet MÅSTE ersätta, annars publiceras inget.
KEY=.signing/sortbro-release.key
PUB=tools/signing/sortbro-release.pub.pem
if [ -f "$KEY" ]; then
 [ "$(openssl pkey -in "$KEY" -pubout 2>/dev/null)" = "$(cat "$PUB")" ] || die "signeringsnyckeln hör inte till $PUB"
 openssl dgst -sha256 -sign "$KEY" -out /tmp/sortbro.sig SortBro-Thunderbird.xpi
 base64 -w0 /tmp/sortbro.sig > SortBro-Thunderbird.xpi.sig; echo >> SortBro-Thunderbird.xpi.sig
 openssl dgst -sha256 -verify "$PUB" -signature /tmp/sortbro.sig SortBro-Thunderbird.xpi >/dev/null || die "signaturen gick inte att verifiera"
 echo "signerad lokalt med $(basename "$PUB")"
else
 echo SIGNERAS-AV-GITHUB > SortBro-Thunderbird.xpi.sig
 echo "ingen lokal nyckel – GitHub signerar (hemligheten SORTBRO_SIGNING_KEY)"
fi

say "4/7 · kontrollerar paketet"
rm -rf /tmp/sortbro-check && mkdir /tmp/sortbro-check
unzip -q SortBro-Thunderbird.xpi -d /tmp/sortbro-check
diff -r addon /tmp/sortbro-check >/dev/null || die "XPI:n stämmer inte med addon/"
echo "zip == addon"

say "4b/7 · bygger release-zippen"
ZIP=$(tools/package_zip.sh)
echo "$ZIP  ($(du -h "$ZIP" | cut -f1))"

say "5/7 · kör testerna"
[ -d tester/node_modules ] || (cd tester && npm install --silent)
node --test tester/*.test.cjs
node tester/dom_check.cjs

say "6/7 · kontrollerar att version, hash och adresser hör ihop"
python3 tools/verify_release.py
REL=$(tools/release_files.sh | tail -1)
python3 tools/release_notes.py "$REL" >/dev/null || die "releasetexten kunde inte skrivas – lägg till ## Nyheter i $NEW i LAS-MIG.md"
echo "releasefiler: $(ls "$REL" | wc -l) st i $REL"

if [ "$CHECK_ONLY" = "1" ]; then
 say "klart (endast kontroll) – version $NEW är byggd men inte publicerad"
 exit 0
fi

say "7/7 · publicerar $NEW"
git add -A
git commit -q -m "SortBro $NEW"
git push -q origin "$BRANCH"
git tag -f "v$NEW" >/dev/null
git push -q origin "refs/tags/v$NEW"

say "klart: version $NEW"
cat <<EOF

  Release:   https://github.com/Tokke2/Lasfilter/releases/tag/v$NEW
  Uppdatering: https://github.com/Tokke2/Lasfilter/releases/latest/download/updates.json

  Arbetsflödet lägger alla tio filer (XPI, kontrollsumma, signatur, updates.json,
  Windows-skripten, LAS-MIG.md, SortBro-$NEW.zip och SHA256SUMS.txt) på
  releasen v$NEW och på bryggan v1.0.0, skriver releasetexten, kontrollerar
  det publicerade mot det byggda och städar bort äldre releaser (taggarna
  finns kvar).
EOF
