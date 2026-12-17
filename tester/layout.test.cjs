'use strict';
/* Layoutvakten låser 1.0.79:s luftiga struktur: verktygsraden i loggen,
   förslagskolumnerna, hjälpens läskolumn och de smala skärmarnas regler.
   Den läser CSS:en som text och behöver ingen webbläsare i CI. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'addon', 'ui.css'), 'utf8');

function block(header, fromEnd = false) {
  const start = fromEnd ? css.lastIndexOf(header) : css.indexOf(header);
  assert.ok(start >= 0, 'saknar block: ' + header);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}

test('luftig och extra luftig är fortfarande större än kompakt', () => {
  const luftig = block(':root:not([data-density="compact"]) {');
  const extra = block(':root[data-density="airy"] {');
  const kompakt = block(':root[data-density="compact"]');
  assert.match(luftig, /--card-padding:\s*26px/);
  assert.match(luftig, /--layout-gap:\s*26px/);
  assert.match(extra, /--card-padding:\s*32px/);
  assert.match(extra, /--layout-gap:\s*32px/);
  assert.match(kompakt, /--card-padding:\s*12px/);
  assert.match(kompakt, /--row-padding:\s*8px/);
});

test('loggverktygen har en egen jämn rad i stället för att spridas i rubriken', () => {
  const tools = block('.log-tools {');
  assert.match(tools, /flex:\s*1 1 100%/);
  assert.match(tools, /flex-wrap:\s*wrap/);
  assert.match(block('.log-tools .button'), /flex:\s*0 1 auto/);
});

test('långa loggförklaringar hålls inom en läsbar radlängd', () => {
  assert.match(block('.manual-log-help {', true), /max-width:\s*88ch/);
});

test('hjälpsidan är en centrerad läskolumn', () => {
  const help = block('#view-help {', true);
  assert.match(help, /max-width:\s*940px/);
  assert.match(help, /margin-inline:\s*auto/);
});

test('inkorgens förslag ligger i ett jämnt rutnät', () => {
  const row = block('.tabbed-workspace .quick-chip-row {', true);
  assert.match(row, /display:\s*grid/);
  assert.match(row, /repeat\(auto-fill, minmax\(160px, 1fr\)\)/);
  assert.match(block('.tabbed-workspace .quick-chip {', true), /justify-content:\s*space-between/);
});

test('regelknapparna behåller naturlig bredd på surfplatta', () => {
  const start = css.lastIndexOf('@media (min-width: 521px) and (max-width: 1100px)');
  assert.ok(start > 0, 'saknar surfplatteblocket');
  const media = css.slice(start, css.indexOf('@media (max-width: 560px)', start));
  assert.match(media, /#rulesLibrary \.rules-header-actions[\s\S]*width:\s*100%/);
  assert.match(media, /\.rules-header-actions \.button\s*\{[^}]*width:\s*auto/);
});

test('telefonens loggrad är två kolumner och tabellen rullar i sidled', () => {
  const start = css.lastIndexOf('@media (max-width: 560px)');
  assert.ok(start > 0);
  const media = css.slice(start);
  assert.match(media, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(media, /#view-activity table\s*\{[^}]*min-width:\s*540px/);
});
