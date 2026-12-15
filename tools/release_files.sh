#!/usr/bin/env bash
# Samlar alla filer som ska ligga på release-sidan i dist/release/ och skriver
# SHA256SUMS.txt för dem. Används av arbetsflödet och av tools/ship.sh.
#
#   tools/release_files.sh            # skriver ut katalogen sist
#
# Löst på sidan ligger allt som någon kan behöva ladda ner för sig:
#   SortBro-Thunderbird.xpi och updates.json  (Thunderbird hämtar dem direkt)
#   kontrollsumman, signaturen (1.0.71), Windows-skripten, handboken och hela zippen.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"

VERSION=$(python3 -c "import json;print(json.load(open('addon/manifest.json'))['version'])")
OUT=dist/release
FILES="SortBro-Thunderbird.xpi SortBro-Thunderbird.xpi.sha256 SortBro-Thunderbird.xpi.sig updates.json Uppdatera-SortBro.bat SortBro-Uppdatera-Tyst.vbs Schemalagg-SortBro-00.bat LAS-MIG.md"

ZIP=$(tools/package_zip.sh | tail -1)
rm -rf "$OUT"; mkdir -p "$OUT"
for f in $FILES; do
  [ -f "$f" ] || { echo "saknas: $f" >&2; exit 1; }
  cp "$f" "$OUT/"
done
cp "$ZIP" "$OUT/"
(cd "$OUT" && sha256sum -- * | LC_ALL=C sort -k2 > SHA256SUMS.txt && sha256sum -c --quiet SHA256SUMS.txt)
[ "$(ls "$OUT" | wc -l)" -eq 10 ] || { echo "fel antal filer i $OUT" >&2; ls "$OUT" >&2; exit 1; }
echo "$OUT"
