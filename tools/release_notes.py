#!/usr/bin/env python3
"""Skriver en kort releasetext för GitHub.

    python3 tools/release_notes.py <katalog-med-releasefiler>            # vanlig release
    python3 tools/release_notes.py <katalog-med-releasefiler> --bridge   # bryggan v1.0.0

Texten är medvetet kort: högst fem punkter ur "## Nyheter i <version>" i
LAS-MIG.md, en rad om installation, en rad om stöd och XPI-filens SHA-256.
Alla filers kontrollsummor ligger i SHA256SUMS.txt på samma sida.

Saknas avsnittet för versionen avbryts skriptet, så att en release aldrig
publiceras med fel eller tomma nyheter.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = 'https://github.com/Tokke2/Lasfilter'

SUPPORT = 'Gillar du SortBro? [Ko-fi](https://ko-fi.com/tokke2) · [PayPal](https://paypal.me/Rickard3dPrint) · Swish i appen (hjärtat).'
MAX_POINTS = 5


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def news(version):
    text = (ROOT / 'LAS-MIG.md').read_text(encoding='utf-8')
    m = re.search(rf'^## Nyheter i {re.escape(version)}\s*$(.*?)(?=^## )', text, re.M | re.S)
    if not m or not m.group(1).strip():
        sys.exit(f'LAS-MIG.md saknar avsnittet "## Nyheter i {version}" – ingen releasetext skrivs.')
    points = [line.rstrip() for line in m.group(1).splitlines() if re.match(r'^[-*] ', line)]
    if not points:
        sys.exit(f'"## Nyheter i {version}" i LAS-MIG.md har inga punkter – ingen releasetext skrivs.')
    return '\n'.join(short(p) for p in points[:MAX_POINTS])


def short(point):
    """Behåll bara första meningen i en punkt; resten finns i LAS-MIG.md."""
    m = re.match(r'^(.*?[.!?])(?=\s+[A-ZÅÄÖ0-9`])', point)
    return m.group(1) if m else point


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    folder = Path(sys.argv[1])
    bridge = '--bridge' in sys.argv[2:]
    version = json.loads((ROOT / 'addon' / 'manifest.json').read_text(encoding='utf-8'))['version']
    xpi = sha256(folder / 'SortBro-Thunderbird.xpi')

    checksum = f'SHA-256: `{xpi}  SortBro-Thunderbird.xpi` · alla filer i `SHA256SUMS.txt`'
    if bridge:
        parts = [f'Brygga för SortBro 1.0.0 – samma filer som {version}. '
                 f'Ladda ner från [senaste versionen]({REPO}/releases/latest).', checksum]
    else:
        parts = [f'## SortBro {version}', news(version),
                 '**Installera eller uppdatera:** ladda ner `SortBro-Thunderbird.xpi` → Thunderbird → '
                 'Tillägg och teman → kugghjulet → Installera tillägg från fil. Redan installerat uppdateras '
                 'automatiskt. Regler och inställningar ligger kvar.',
                 SUPPORT, checksum]
    print('\n\n'.join(parts))


if __name__ == '__main__':
    main()
