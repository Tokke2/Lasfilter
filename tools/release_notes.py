#!/usr/bin/env python3
"""Skriver releasetexten för GitHub ur LAS-MIG.md och de byggda filerna.

    python3 tools/release_notes.py <katalog-med-releasefiler>            # vanlig release
    python3 tools/release_notes.py <katalog-med-releasefiler> --bridge   # bryggan v1.0.0

Texten innehåller:
  – nyheterna för versionen (avsnittet "## Nyheter i <version>" i LAS-MIG.md),
  – hur man installerar och uppdaterar,
  – en tabell med varje fil, vad den är till och dess SHA-256.

Ingen text hittas på: saknas avsnittet för versionen avbryts skriptet, så att
en release aldrig publiceras med fel eller tomma nyheter.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = 'https://github.com/Tokke2/Lasfilter'

PURPOSE = {
    'SortBro-Thunderbird.xpi': 'Själva tillägget. Installera i Thunderbird.',
    'SortBro-Thunderbird.xpi.sha256': 'Kontrollsumma för XPI-filen.',
    'updates.json': 'Läses av Thunderbird för automatisk uppdatering.',
    'Uppdatera-SortBro.bat': 'Windows: uppdaterar SortBro och verifierar hash och version.',
    'SortBro-Uppdatera-Tyst.vbs': 'Windows: startar uppdateringen utan terminalfönster.',
    'Schemalagg-SortBro-00.bat': 'Windows: schemalägger en tyst uppdatering kl. 00:00.',
    'LAS-MIG.md': 'Handbok och alla versionsnyheter.',
    'SHA256SUMS.txt': 'Kontrollsummor för alla filer på den här sidan.',
}


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def news(version):
    text = (ROOT / 'LAS-MIG.md').read_text(encoding='utf-8')
    m = re.search(rf'^## Nyheter i {re.escape(version)}\s*$(.*?)(?=^## )', text, re.M | re.S)
    if not m or not m.group(1).strip():
        sys.exit(f'LAS-MIG.md saknar avsnittet "## Nyheter i {version}" – ingen releasetext skrivs.')
    return m.group(1).strip()


def table(folder):
    rows = ['| Fil | Till vad | SHA-256 |', '|---|---|---|']
    for path in sorted(folder.iterdir(), key=lambda p: (p.suffix != '.xpi', p.name.lower())):
        if not path.is_file():
            continue
        purpose = PURPOSE.get(path.name)
        if purpose is None and path.name.startswith('SortBro-') and path.suffix == '.zip':
            purpose = 'Allt ovan i ett paket, plus logotyper och AGENTS.md.'
        rows.append(f'| `{path.name}` | {purpose or "–"} | `{sha256(path)[:16]}…` |')
    return '\n'.join(rows)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    folder = Path(sys.argv[1])
    bridge = '--bridge' in sys.argv[2:]
    version = json.loads((ROOT / 'addon' / 'manifest.json').read_text(encoding='utf-8'))['version']
    xpi = sha256(folder / 'SortBro-Thunderbird.xpi')

    parts = []
    if bridge:
        parts.append(
            '## Brygga för SortBro 1.0.0\n\n'
            'Den här sidan finns kvar bara för att installationer av **1.0.0** hämtar sina '
            'uppdateringar härifrån. Filerna är alltid exakt desamma som i den senaste '
            f'versionen (just nu **{version}**).\n\n'
            f'**Ladda inte ner härifrån** – använd [senaste versionen]({REPO}/releases/latest).')
    else:
        parts.append(f'## SortBro {version}\n\n' + news(version))
        parts.append(
            '## Installera eller uppdatera\n\n'
            '- **Redan installerat:** Thunderbird uppdaterar SortBro automatiskt. Vill du direkt: '
            '**Verktyg → Tillägg och teman → kugghjulet → Sök efter uppdateringar**.\n'
            '- **Ny installation:** ladda ner `SortBro-Thunderbird.xpi`, öppna **Verktyg → Tillägg och teman** '
            '(Ctrl+Skift+A), klicka på **kugghjulet → Installera tillägg från fil…** och välj filen.\n'
            '- **Windows-skriptet:** `Uppdatera-SortBro.bat` laddar ner, kontrollerar SHA-256 och '
            'versionsnummer och startar Thunderbird minimerat. `SortBro-Uppdatera-Tyst.vbs` gör samma sak utan terminalfönster.\n'
            '- SortBro startar alltid i **testläge utan flyttar** första gången.')
    parts.append('## Filer och kontrollsummor\n\n' + table(folder) +
                 f'\n\nFullständig SHA-256 för XPI-filen:\n\n```\n{xpi}  SortBro-Thunderbird.xpi\n```\n\n'
                 'Kontrollera i PowerShell: `Get-FileHash .\\SortBro-Thunderbird.xpi -Algorithm SHA256`')
    if not bridge:
        parts.append(f'Äldre versioner finns kvar som taggar i [repot]({REPO}/tags).')
    print('\n\n'.join(parts))


if __name__ == '__main__':
    main()
