// The patterns drawn on the chart. Each line joins its stars in order.

import {
  ACRUX,
  ALIOTH,
  ALKAID,
  ALNILAM,
  ALNITAK,
  ALNIYAT,
  ALTAIR,
  ANTARES,
  BETELGEUSE,
  DENEB,
  DENEBOLA,
  DUBHE,
  GACRUX,
  HADAR,
  IMAI,
  KOCHAB,
  MEGREZ,
  MERAK,
  MIMOSA,
  MINTAKA,
  MIZAR,
  PHECDA,
  PHERKAD,
  POLARIS,
  REGULUS,
  RIGEL,
  RIGIL_KENTAURUS,
  SHAULA,
  VEGA,
} from './star-ids.js';

export const dipperBowl = [ALKAID, MIZAR, ALIOTH, MEGREZ, PHECDA, MERAK, DUBHE];
export const orionBelt = [MINTAKA, ALNILAM, ALNITAK];
export const southernCross = [GACRUX, ACRUX, IMAI, MIMOSA];

export const patterns = [
  { name: 'Big Dipper', lines: [[...dipperBowl, MEGREZ]] },
  { name: 'Little Dipper', lines: [[POLARIS, 85822, 82080, 77055, 79822, PHERKAD, KOCHAB, 77055]] },
  { name: 'Cassiopeia', lines: [[746, 3179, 4427, 6686, 8886]] },
  { name: 'Orion', lines: [[BETELGEUSE, 25336, MINTAKA, RIGEL, 27366, ALNITAK, BETELGEUSE], orionBelt] },
  {
    name: 'Southern Cross',
    lines: [
      [GACRUX, ACRUX],
      [IMAI, MIMOSA],
    ],
  },
  { name: 'Pointers', lines: [[RIGIL_KENTAURUS, HADAR]] },
  { name: 'Summer Triangle', lines: [[VEGA, ALTAIR, DENEB, VEGA]] },
  {
    name: 'Scorpius',
    lines: [
      [78820, 78401, 78265],
      [78401, ALNIYAT, ANTARES, 81266, 82396, 82514, 84143, 86228, 86670, SHAULA, 85696],
    ],
  },
  { name: 'Leo', lines: [[47908, 50335, 50583, 49583, REGULUS, 54879, DENEBOLA, 54872, 50583]] },
  { name: 'Great Square', lines: [[677, 1067, 113963, 113881, 677]] },
  {
    name: 'Teapot',
    lines: [
      [89931, 90496, 92041, 92855, 93506, 92041, 89931, 90185, 93506],
      [89931, 88635, 90185],
    ],
  },
  {
    name: 'Northern Cross',
    lines: [
      [DENEB, 100453, 95947],
      [97165, 100453, 102488],
    ],
  },
];

export const linesOf = (name) => patterns.find((pattern) => pattern.name === name).lines;
export const starsIn = (lines) => [...new Set(lines.flat())];
