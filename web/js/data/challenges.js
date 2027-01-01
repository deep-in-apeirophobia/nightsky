// The 13 challenges, in the order they are played. Progress is saved by position in this list.

import { chicago, cityNamed } from './cities.js';
import { dipperBowl, orionBelt, southernCross } from './patterns.js';
import {
  ACRUX,
  ALNILAM,
  ALNITAK,
  DUBHE,
  GACRUX,
  MERAK,
  MINTAKA,
  NORTH_HORIZON,
  POLARIS,
  SIRIUS,
  SOUTH_HORIZON,
  SOUTH_POLE,
} from './star-ids.js';

// Example skies. Neighboring challenges share one, so the view can turn from each to the next.
const autumnDipper = { city: chicago, time: '2026-09-15T21:15', az: 327, pitch: 21 };
const winterOrion = { city: cityNamed('Denver'), time: '2026-01-31T21:00', az: 176, pitch: 43 };
const sydneyCross = { city: cityNamed('Sydney'), time: '2026-05-16T01:30', az: 213, pitch: 48 };
const denverStars = { city: cityNamed('Denver'), time: '2026-01-31T22:00', az: 78, pitch: 36 };

// Find stars in a still scene:
//   scene        what draw/challenge.js draws around the stars
//   targets      what to tap. `found` is said once all are lit, under the title `done`
//   miss         said after a tap in the wrong place
//   face         where to look, when the sky's own direction isn't it
//   width, height  degrees of sky to fit on the screen
//   poleHeight   how far up the pole is, for scenes that run from there down to the horizon
//   lead         the stars that point to the target. The hint sets off from them
//   captions     how far below each target its name goes. Without this, targets stay hidden until hinted or lit
//   reach        how close a tap must be, in pixels, where the target has near neighbors
const starChallenges = [
  {
    scene: 'dipper',
    kind: 'Constellation hunt',
    name: 'Big Dipper',
    task: 'Trace the seven stars with your finger.',
    taskWithMouse: 'Drag across the seven bright stars.',
    hint: 'Start at Alkaid, the tip of the handle. Follow the curve to the four stars of the bowl.',
    miss: 'Pick a glowing star on the dotted path.',
    done: 'Big Dipper lit',
    found: 'Seven bright stars, two and a half fists long. The Little Dipper is smaller and mostly faint.',
    targets: dipperBowl,
    sky: autumnDipper,
    width: 30,
    height: 13,
    captions: [26, -25, 27, -26, 27, 27, -25],
  },
  {
    scene: 'polaris',
    kind: 'Celestial navigation',
    name: 'Find the North Star',
    task: 'Start at Merak, on the floor of the bowl. Go through Dubhe, on the lip. Tap the star about five more gaps along.',
    hint: 'Use the two bowl stars farthest from the handle and leave through the open top. Polaris is only as bright as they are.',
    miss: 'Keep going beyond Dubhe. Count five gaps, then look for a bright point.',
    done: 'Polaris found',
    found:
      'Polaris is also the tip of the Little Dipper’s handle. Its height in degrees roughly matches your northern latitude.',
    targets: [POLARIS],
    sky: autumnDipper,
    face: { az: 344, pitch: 34 },
    width: 51,
    height: 41,
    lead: [MERAK, DUBHE],
    reach: 19,
  },
  {
    scene: 'north',
    kind: 'Celestial navigation',
    name: 'Mark true north',
    task: 'Drop straight down from Polaris. Tap the horizon directly below it.',
    hint: 'Follow the vertical guide to the horizon. Face north and east is on your right.',
    miss: 'Aim at the horizontal ticks directly under Polaris.',
    done: 'True north',
    found: 'In Chicago, Polaris sits about four fists above the horizon. That’s roughly 42° N.',
    targets: [NORTH_HORIZON],
    sky: autumnDipper,
    face: { az: 8, pitch: 21 },
    width: 51,
    height: 57,
    lead: [POLARIS],
    poleHeight: 44,
  },
  {
    scene: 'belt',
    kind: 'Star hopping',
    name: 'Trace Orion’s Belt',
    task: 'Find three bright stars in a short, straight row inside Orion. Tap all three.',
    hint: 'Look between orange Betelgeuse and blue-white Rigel. The belt lies between them.',
    miss: 'Look near the center for three evenly spaced lights.',
    done: 'Orion’s Belt lit',
    found: 'Mintaka, Alnilam and Alnitak form a signpost across the sky.',
    targets: orionBelt,
    sky: winterOrion,
    face: { star: ALNILAM },
    width: 14,
    height: 17,
  },
  {
    scene: 'sirius',
    kind: 'Star hopping',
    name: 'Chase the Dog Star',
    task: 'Leave the belt from its lower end, the star Alnitak. Outside, stack two fists at arm’s length from there.',
    hint: 'Keep going down and to the left to the brightest star around. The upper end leads to orange Aldebaran.',
    miss: 'Look farther along the belt, toward the brightest point.',
    done: 'Sirius found',
    found:
      'Sirius is white and the brightest star in our night sky. If you reach an orange star outside, go back and leave from the other end.',
    targets: [SIRIUS],
    sky: winterOrion,
    width: 39,
    height: 34,
    lead: [MINTAKA, ALNITAK],
    reach: 19,
  },
  {
    scene: 'cross',
    kind: 'Southern skies',
    name: 'Trace the Southern Cross',
    task: 'Tap the four ends of the compact cross near the two bright Pointers.',
    hint: 'Look for a long axis and a short crossbar. Gacrux is the warmer end of the long axis.',
    miss: 'Look for four tips. The two Pointers sit outside the cross.',
    done: 'Southern Cross lit',
    found: 'The long axis leads to the south celestial pole. There’s no bright pole star here.',
    targets: southernCross,
    sky: sydneyCross,
    face: { star: ACRUX, turn: 1 },
    width: 21,
    height: 16,
    captions: [-25, 27, -25, 25],
  },
  {
    scene: 'southPole',
    kind: 'Celestial navigation',
    name: 'Find the invisible pole',
    task: 'Start at orange Gacrux. Go through Acrux, the brightest, then 4½ more cross lengths. Tap that empty patch.',
    hint: 'Aim for the end of the guide. The cross gives an estimate, so a small miss is fine.',
    miss: 'Aim beyond Acrux toward a patch with no bright star.',
    done: 'Pole located',
    found: 'You found the south celestial pole. The sky turns around this point.',
    targets: [SOUTH_POLE],
    sky: sydneyCross,
    face: { az: 200, pitch: 41 },
    width: 47,
    height: 37,
    lead: [GACRUX, ACRUX],
  },
  {
    scene: 'south',
    kind: 'Celestial navigation',
    name: 'Mark true south',
    task: 'Tap the horizon directly below the pole. East will be on your left.',
    hint: 'Follow the vertical line down to the skyline. Facing south, east is on your left.',
    miss: 'Aim at the horizon ticks below the pole.',
    done: 'True south',
    found: 'You’ve found both directions. Now watch for lights that behave differently from stars.',
    targets: [SOUTH_HORIZON],
    sky: sydneyCross,
    face: { az: 171, pitch: 17 },
    width: 45,
    height: 44,
    lead: [SOUTH_POLE],
    poleHeight: 36,
  },
];

// Name a moving or odd light: `light` is the answer, and picks the scene in draw/film.js.
const lightChallenges = [
  {
    light: 'Satellite',
    name: 'A passing light',
    hint: 'It moves smoothly without blinking, then fades.',
    miss: 'Does it blink, or just fade?',
    found:
      'A steady point moves smoothly past the stars, then fades as it enters Earth’s shadow. A real pass can last minutes. Some satellites tumble and flash.',
    sky: denverStars,
  },
  {
    light: 'Star',
    name: 'A restless point',
    hint: 'It flickers fast but stays among the same stars.',
    miss: 'Does its position change?',
    found:
      'The light stays among the same neighbors and flickers irregularly. Moving air bends starlight. Bright stars near the horizon can even flash different colors.',
    sky: denverStars,
  },
  {
    light: 'Aircraft',
    name: 'Flashing lights',
    hint: 'Look for rhythmic flashes and colored lights.',
    miss: 'Are there lights moving together?',
    found:
      'Repeated flashes and red or green lights moving together suggest an aircraft. A plane coming straight toward you can look almost still.',
    sky: denverStars,
  },
  {
    light: 'Planet',
    name: 'The wanderer',
    hint: 'Compare the point with its neighbors over several nights.',
    miss: 'Watch how it shifts between nights.',
    found:
      'A bright, relatively steady point shifts against the stars over several nights. That combination favors a planet. Twinkling alone is unreliable, especially low in the sky.',
    sky: denverStars,
  },
  {
    light: 'Meteor',
    name: 'A fleeting trail',
    hint: 'A bright streak vanishes almost immediately.',
    miss: 'How long does the streak last?',
    found:
      'A sudden streak vanishes in a fraction of a second. A meteor is the light from material entering the atmosphere. Some leave a glowing train.',
    sky: denverStars,
  },
];

export const challenges = [...starChallenges, ...lightChallenges];
export const lightNames = ['Star', 'Planet', 'Aircraft', 'Meteor', 'Satellite'];
