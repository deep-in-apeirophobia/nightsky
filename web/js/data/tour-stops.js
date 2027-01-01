import { linesOf, orionBelt } from './patterns.js';
import {
  ACRUX,
  ALDEBARAN,
  ALKAID,
  ALNITAK,
  ALNIYAT,
  ALTAIR,
  ANTARES,
  ARCTURUS,
  BETELGEUSE,
  DENEB,
  DENEBOLA,
  DUBHE,
  GACRUX,
  HADAR,
  KOCHAB,
  MERAK,
  MINTAKA,
  MIZAR,
  PHERKAD,
  POLARIS,
  REGULUS,
  RIGEL,
  RIGIL_KENTAURUS,
  SHAULA,
  SIRIUS,
  SOUTH_POLE,
  VEGA,
} from './star-ids.js';
import { beltRule } from '../features/sirius.js';
import { altitudeOf } from '../lib/vectors.js';
import { directionOf } from '../sky/projection.js';
import { chart } from '../state.js';

// The guided tour: what is up right now from here, in the order worth looking for it.
// `look` says how to find it and which end to start from. `check` rules out the lookalike.
export const tourStops = [
  {
    key: 'dipper',
    name: 'Big Dipper',
    trace: linesOf('Big Dipper'),
    look: () =>
      'Seven bright stars. Three make a bent handle and four make the bowl. The whole shape is about two and a half fists long at arm’s length.',
    check:
      'Can you see all seven easily? Then it’s the Big one. The Little Dipper is shorter than two fists, and its middle four stars are faint.',
  },
  {
    key: 'polaris',
    after: 'dipper',
    alone: true,
    name: 'Polaris',
    title: 'Dipper to Polaris',
    path: [MERAK, DUBHE, POLARIS],
    look: (way) =>
      `Use the two bowl stars farthest from the handle. Start at Merak, on the floor of the bowl. Go through Dubhe, on the lip, and keep going ${way} for about three fists.`,
    solo: () =>
      `Face due north and look up ${Math.round(chart.place.lat)}°, the same as your latitude. Polaris is the brightest star in a fairly empty patch.`,
    check:
      'You should leave through the open top of the bowl. Polaris is only as bright as the Dipper’s own stars.',
  },
  {
    key: 'little',
    after: 'polaris',
    name: 'Little Dipper',
    trace: linesOf('Little Dipper'),
    names: [POLARIS, KOCHAB, PHERKAD],
    look: () =>
      'Polaris is the tip of its handle. Look about a fist and a half from Polaris for two brighter stars side by side, Kochab and Pherkad. They end the bowl.',
    check:
      'The four stars in between are faint. In a town you may see only Polaris and that pair. If all seven are easy, you’re on the Big Dipper.',
  },
  {
    key: 'arcturus',
    after: 'dipper',
    name: 'Arcturus',
    title: 'Dipper to Arcturus',
    path: [MIZAR, ALKAID, ARCTURUS],
    look: (way) =>
      `This time start at the bowl and leave by the handle. Follow its curve past the last star, Alkaid, and carry on ${way} for three fists.`,
    check: 'Arcturus is orange and brighter than every star in the Dipper.',
  },
  {
    key: 'belt',
    name: 'Orion’s Belt',
    trace: linesOf('Orion'),
    names: [BETELGEUSE, RIGEL],
    ids: orionBelt,
    look: () =>
      'Three equally bright stars in a short, straight row. Two fingers at arm’s length cover it.' +
      (altitudeOf(directionOf(SIRIUS)) < 9 && directionOf(SIRIUS)[0] > 0
        ? ' Sirius rises after the belt and isn’t clear of the horizon yet.'
        : ''),
    check:
      'Orange Betelgeuse sits about a fist to one side of the row and blue-white Rigel about a fist to the other.',
  },
  {
    key: 'sirius',
    after: 'belt',
    name: 'Sirius',
    title: 'Belt to Sirius',
    path: [MINTAKA, ALNITAK, SIRIUS],
    names: [BETELGEUSE, RIGEL],
    look: (way) =>
      `From the belt, go ${way}. Hold a fist at arm’s length against that end of the row, then stack a second fist on it. Sirius is just past the second one. ${beltRule(chart.place.lat)}`,
    check:
      'It’s white, the brightest star in the night sky, and it often twinkles hard. If you land on an orange star, go back and leave from the other end.',
  },
  {
    key: 'aldebaran',
    after: 'belt',
    name: 'Aldebaran',
    title: 'The other end of the belt',
    path: [ALNITAK, MINTAKA, ALDEBARAN],
    names: [BETELGEUSE, RIGEL],
    look: (way) =>
      `Now leave the belt from the other end, ${way}, for the same two fists. You reach orange Aldebaran, in a small V of stars.`,
    check:
      'A bit over a fist farther on is the Pleiades, a tiny misty cluster. People often take it for the Little Dipper, but your thumb covers it.',
  },
  {
    key: 'cross',
    name: 'Southern Cross',
    trace: linesOf('Southern Cross'),
    names: [GACRUX, ACRUX, RIGIL_KENTAURUS, HADAR],
    look: () =>
      'Four bright stars in a small kite, about as long as three fingers are wide. Two brighter stars beside it, the Pointers, aim at it.',
    check:
      'The False Cross nearby is half as big again and dimmer, with no Pointers beside it. No Pointers means you have the wrong cross.',
  },
  {
    key: 'south',
    after: 'cross',
    name: 'South pole',
    title: 'Cross to the south pole',
    path: [GACRUX, ACRUX, SOUTH_POLE],
    look: (way) =>
      `Start at orange Gacrux, the top of the kite. Go through Acrux, the brightest of the four, and keep going ${way} for nearly three fists.`,
    check:
      'Nothing bright marks the spot. Drop straight down from it to the horizon and you’re facing true south.',
  },
  {
    key: 'triangle',
    name: 'Summer Triangle',
    trace: linesOf('Summer Triangle'),
    names: [VEGA, ALTAIR, DENEB],
    look: () =>
      'Three bright stars, far apart. Blue-white Vega is the brightest. Altair is over three fists away, Deneb over two.',
    check: 'It’s huge. If your triangle fits behind one fist, keep looking.',
  },
  {
    key: 'scorpius',
    name: 'Scorpius',
    trace: linesOf('Scorpius'),
    names: [ALNIYAT, ANTARES, SHAULA],
    look: () =>
      'Find bright orange Antares with a dimmer star close on each side. The tail curls away from it like a fish hook.',
    check: 'Antares is the heart. The claws are a short row of three on the side opposite the hook.',
  },
  {
    key: 'teapot',
    name: 'Teapot',
    trace: linesOf('Teapot'),
    look: () =>
      'Eight medium-bright stars make a teapot, about a fist and a half across, just past the tail of Scorpius.',
    check: 'On a dark night the Milky Way looks like steam rising from the spout.',
  },
  {
    key: 'leo',
    name: 'Leo',
    trace: linesOf('Leo'),
    names: [REGULUS, DENEBOLA],
    look: () =>
      'Look for a backward question mark with bright Regulus as its dot. A triangle about two fists away is the tail.',
    check: 'Start at Regulus, the brightest star in the shape, and trace the hook from there.',
  },
  {
    key: 'square',
    name: 'Great Square',
    trace: linesOf('Great Square'),
    look: () =>
      'Four medium-bright stars in a big, nearly empty square, about a fist and a half on each side.',
    check: 'Hardly any stars show inside it. That emptiness is how you know.',
  },
  {
    key: 'cassiopeia',
    name: 'Cassiopeia',
    trace: linesOf('Cassiopeia'),
    look: () =>
      'Five bright stars in a zigzag, a little wider than a fist. It can look like a W, an M or either on its side.',
    check:
      'It’s always on the far side of Polaris from the Big Dipper, so when one is low the other is high.',
  },
];
