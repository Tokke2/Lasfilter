# SortBro – logotyp och ikoner

Allt byggs från en källa: `node tools/build_icons.cjs` (instruktion överst i filen).

## Filer

| Fil | Användning |
| --- | --- |
| `SortBro-logo.svg` | Master, 128 × 128. Platta färger, inga filter, namngivna lager. |
| `SortBro-logo-small.svg` | Förenklad variant för 16–32 px. |
| `SortBro-logo-horizontal.svg` | Liggande logotyp med redigerbar text. |
| `SortBro-logo-horizontal-print.svg` | Liggande logotyp med texten som konturer – för tryck. |
| `SortBro-logo-horizontal.png` | Förhandsvisning, 1040 × 256 px. |
| `SortBro-logo-2048.png` | Raster för tryck när vektor inte går. |
| `../addon/icon.svg` | Samma master som appen visar. |
| `../addon/icon-*.png`, `../addon/season-*.png` | Thunderbird och verktygsfältet. |

## Färger

| Roll | Hex | CMYK (omräknat) |
| --- | --- | --- |
| Bas | `#0C3F3B` | 81 0 6 75 |
| Mapp | `#1E9E74` | 81 0 27 38 |
| Fack | `#45E0A6` | 69 0 26 12 |
| Brev | `#FFFFFF` | 0 0 0 0 |

CMYK-värdena är räknade från hex, inte provtryckta. Gör ett provtryck före en stor upplaga.

## Tryck

- Använd SVG-filerna; de skalar utan att bli suddiga.
- Fri yta runt märket: minst 1/4 av märkets bredd.
- Minsta bredd: 12 mm för märket, 35 mm för den liggande logotypen.
