#!/usr/bin/env node
/* Bygger SortBros logotyp och appikoner från en och samma vektorkälla.

     npm i --prefix /tmp/sortbro-icons @resvg/resvg-js@2 opentype.js@1
     SORTBRO_ICON_DEPS=/tmp/sortbro-icons/node_modules node tools/build_icons.cjs

   Skriver:
     branding/SortBro-logo.svg                  masterlogotyp (redigerbar vektor, lager med namn)
     branding/SortBro-logo-small.svg            förenklad variant för 16–32 px
     branding/SortBro-logo-horizontal.svg       liggande logotyp, texten är redigerbar text
     branding/SortBro-logo-horizontal-print.svg liggande logotyp, texten som konturer (tryck)
     branding/SortBro-logo-horizontal.png       förhandsvisning 1040 × 256
     branding/SortBro-logo-2048.png             rasterkopia för tryck när vektor inte går
     addon/icon.svg                             samma master som appen använder
     addon/icon-{16,32,48,64,128}.png           Thunderbird
     addon/season-<årstid>-{16,32,48,64}.png    verktygsfältets ikon per årstid

   Verktygen behövs bara här och ligger aldrig i tillägget. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DEPS = process.env.SORTBRO_ICON_DEPS || '';
const need = name => require(DEPS ? path.join(DEPS, name) : name);

/* Färger. Sommar är grundpaletten; övriga årstider används bara i verktygsfältet. */
const PALETTES = {
  summer: { base: '#0C3F3B', folder: '#1E9E74', tray: '#45E0A6', paper: '#FFFFFF' },
  spring: { base: '#22492A', folder: '#4C9E45', tray: '#A9E67C', paper: '#FFFFFF' },
  autumn: { base: '#47220F', folder: '#BF5B1C', tray: '#F5AD4A', paper: '#FFFFFF' },
  winter: { base: '#162F4C', folder: '#3A74B0', tray: '#A2D5F7', paper: '#FFFFFF' },
};

/* Masterlogotypen ritas i ett 128-rutnät med hela tal där det går, så att kanterna
   hamnar på pixelgränser i 64 och 128 px. Inga filter eller skuggor: de blir suddiga. */
function mark(p, { standalone = true, id = 'sortbro' } = {}) {
  const body = `
  <g id="${id}-ruta">
    <rect width="128" height="128" rx="28" fill="${p.base}"/>
  </g>
  <g id="${id}-mapp">
    <path d="M18 38a8 8 0 0 1 8-8h20a8 8 0 0 1 6.4 3.2L57 40h45a8 8 0 0 1 8 8v48H18Z" fill="${p.folder}"/>
  </g>
  <g id="${id}-brev">
    <rect x="28" y="18" width="72" height="52" rx="7" fill="${p.paper}"/>
    <path d="M32 24l32 23 32-23" fill="none" stroke="${p.base}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <g id="${id}-fack">
    <path d="M14 64a6 6 0 0 1 6-6h88a6 6 0 0 1 6 6l-4.2 34.4A10 10 0 0 1 99.9 107H28.1a10 10 0 0 1-9.9-8.6Z" fill="${p.tray}"/>
    <path d="M48 82h32" stroke="${p.base}" stroke-width="7" stroke-linecap="round"/>
  </g>`;
  if (!standalone) return body;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- SortBro masterlogotyp: ett brev som sorteras ner i ett fack.
     128 × 128, platta färger, inga filter. Varje del är ett eget namngivet lager
     (ruta, mapp, brev, fack) och kan redigeras i Inkscape, Illustrator eller Affinity.
     Färger och tryckmått: branding/README.md -->
<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" role="img" aria-labelledby="${id}-title">
  <title id="${id}-title">SortBro</title>${body}
</svg>
`;
}

/* I 16 och 32 px blir masterns tunna detaljer brus. Den här varianten är ritad
   direkt i ett 16-rutnät med kanter på hela och halva pixlar. */
function small(p) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- SortBro, förenklad variant för 16–32 px. Ritad i ett 16-rutnät. -->
<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" role="img" aria-label="SortBro">
  <rect width="16" height="16" rx="3.5" fill="${p.base}"/>
  <rect x="3" y="2" width="10" height="7" rx="1" fill="${p.paper}"/>
  <path d="M4 3.5 8 6l4-2.5" fill="none" stroke="${p.base}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M1.5 8h13l-.6 5.2a1 1 0 0 1-1 .8H3.1a1 1 0 0 1-1-.8Z" fill="${p.tray}"/>
  <path d="M6 10.5h4" stroke="${p.base}" stroke-width="1"/>
</svg>
`;
}

const WORD = 'SortBro';
const TEXT = { x: 160, baseline: 88, size: 72, gap: 0 };

function horizontal(p, wordPath) {
  const text = wordPath
    ? `<path id="sortbro-namn" d="${wordPath}" fill="${p.base}"/>`
    : `<text id="sortbro-namn" x="${TEXT.x}" y="${TEXT.baseline}" font-family="'DejaVu Sans', 'Segoe UI', Inter, Arial, sans-serif" font-size="${TEXT.size}" font-weight="700" letter-spacing="0" fill="${p.base}">${WORD}</text>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- SortBro liggande logotyp, 520 × 128. ${wordPath
    ? 'Texten är konturer (DejaVu Sans Bold) och trycks likadant överallt.'
    : 'Texten är redigerbar text. För tryck: använd SortBro-logo-horizontal-print.svg.'} -->
<svg xmlns="http://www.w3.org/2000/svg" width="520" height="128" viewBox="0 0 520 128" role="img" aria-labelledby="sortbro-h-title">
  <title id="sortbro-h-title">SortBro</title>
  <g id="sortbro-marke">${mark(p, { standalone: false })}
  </g>
  ${text}
</svg>
`;
}

function main() {
  const { Resvg } = need('@resvg/resvg-js');
  const opentype = need('opentype.js');
  const fontFile = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
  const write = (rel, data) => { fs.writeFileSync(path.join(ROOT, rel), data); console.log('skrev', rel); };
  const png = (svg, size) => new Resvg(svg, {
    fitTo: { mode: 'width', value: size },
    font: { fontFiles: [fontFile], loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' },
  }).render().asPng();

  const p = PALETTES.summer;
  const master = mark(p), tiny = small(p);
  const font = opentype.loadSync(fontFile);
  const word = font.getPath(WORD, TEXT.x, TEXT.baseline, TEXT.size).toPathData(2);

  write('branding/SortBro-logo.svg', master);
  write('branding/SortBro-logo-small.svg', tiny);
  write('branding/SortBro-logo-horizontal.svg', horizontal(p));
  write('branding/SortBro-logo-horizontal-print.svg', horizontal(p, word));
  write('branding/SortBro-logo-horizontal.png', png(horizontal(p, word), 1040));
  write('branding/SortBro-logo-2048.png', png(master, 2048));
  write('addon/icon.svg', master);
  for (const size of [16, 32, 48, 64, 128]) write(`addon/icon-${size}.png`, png(size <= 32 ? tiny : master, size));
  for (const [season, colors] of Object.entries(PALETTES)) {
    for (const size of [16, 32, 48, 64]) write(`addon/season-${season}-${size}.png`, png(size <= 32 ? small(colors) : mark(colors, { id: 'sortbro-' + season }), size));
  }
}

if (require.main === module) main();
module.exports = { PALETTES, mark, small, horizontal };
