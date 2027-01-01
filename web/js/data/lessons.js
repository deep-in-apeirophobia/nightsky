import { siriusGuide } from '../features/sirius.js';

// The lessons in the journal. Progress is saved by position in this list, so add new ones at the end
// and put them where they belong in `lessonOrder`.
//
// `practice` is what the button under a lesson does: a challenge's number, or one of `practiceLabels`.
export const lessons = [
  {
    title: 'Prepare for darkness',
    intro: 'Give your eyes a chance to see faint stars.',
    basics:
      'Scout a safe, open spot in daylight. Avoid roads, steep drops and direct glare. Check for clouds and bright moonlight. Bring a warm layer, a map and a reliable compass. Never rely on this chart alone for navigation.',
    more: 'Spend 20–30 minutes away from bright lights. Dim the phone and use red light only when needed. Look just beside a faint patch, then back. This is called averted vision.',
    outside:
      'Pick a small area of sky and count the stars. Repeat after twenty minutes without checking your phone.',
    question: 'You can barely see the fainter stars. What helps?',
    answers: ['Turn up screen brightness', 'Shield your eyes from glare', 'Stare at a lamp'],
    correct: 1,
    why: 'Bright light disrupts dark adaptation. A few quiet minutes can reveal a surprisingly different sky.',
    practice: 'night',
  },
  {
    title: 'Face the right part of the sky',
    intro: 'Use a place, a clock and two angles.',
    basics:
      'Open Sky and pick your place, or tap the arrow beside it to use where you are. Tap the time at the top to choose another, or Now for the present. Check daylight saving time if you choose a city. Drag the sky until the compass shows the direction you face.',
    more: 'Azimuth is the bearing clockwise from true north. North is 0°, east 90°, south 180° and west 270°. Altitude starts at 0° on a flat horizon and reaches 90° directly overhead, the zenith.',
    outside:
      'Open the menu and switch on the grid in Layers. Tap a bright star and find its altitude and bearing. Tap the phone button to follow your phone. Aim its back at the stars. If the compass drifts, use Align to north in the menu. Drag to switch back to manual control.',
    question: 'Where is a star at 90° azimuth and 45° altitude?',
    answers: ['Overhead', 'Halfway up in the west', 'Halfway up in the east'],
    correct: 2,
    why: 'Read the direction around the horizon first. Then look up by the altitude angle.',
    practice: 'place',
  },
  {
    title: 'Measure with your hand',
    intro: 'Turn a gap on the map into a distance you can see.',
    basics:
      'Extend one arm fully. A closed fist spans roughly 10°, three middle fingers about 5° and a little finger about 1°. Personal proportions vary. These are angular gaps, independent of how far away the stars are.',
    more: 'Tap the ruler in Sky, then two bright points. Zooming changes their separation on the screen but leaves the measured angle unchanged.',
    outside:
      'Compare the two outer stars of the Big Dipper’s bowl, Merak and Dubhe. Their gap is about half a fist. Find them by name with the magnifier when they are up.',
    question: 'About how many degrees do three fists cover?',
    answers: ['30°', '3°', '90°'],
    correct: 0,
    why: 'Three widths of about 10° add up to roughly 30°.',
    practice: 'measure',
  },
  {
    title: 'Read patterns and brightness',
    intro: 'Build a shape from the easiest stars first.',
    basics:
      'A constellation is a named region of sky. An asterism is a familiar pattern of stars. The Big Dipper is an asterism in Ursa Major. Its four bowl stars and three handle stars keep their relative spacing even when the shape looks tilted.',
    more: 'Apparent magnitude describes brightness from Earth. Smaller numbers are brighter. City glow and moonlight erase the faintest points first. A bright star need not be nearby.',
    outside:
      'Trace the Dipper. In Sky, try different brightness settings in Layers. Turn off names and lines and see how much of a pattern you recognize.',
    question: 'Which star appears brightest?',
    answers: ['Magnitude 5', 'Magnitude 3', 'Magnitude 0'],
    correct: 2,
    why: 'A magnitude 0 star looks brighter than a magnitude 3 or 5 star.',
    practice: 0,
  },
  {
    title: 'Find north with Polaris',
    intro: 'Turn two stars into a compass.',
    figure: 'dippers',
    basics:
      'Find the two bowl stars of the Big Dipper farthest from its handle. Start at Merak, on the floor of the bowl. Go through Dubhe, on the lip, so you leave through the open top. Keep going for about five more of the same gap, or three fists, to Polaris. If you leave through the floor instead, you end up in Leo.',
    more: 'Polaris sits close to the north celestial pole. Drop straight down from it to a level horizon for an estimate of true north. Facing north, east is on your right. The height of Polaris roughly equals your northern latitude.',
    outside:
      'Try the pointer exercise, then mark the horizon. If the Dipper is hidden, check the time and location. Polaris sits very low near the equator and is generally unavailable south of it.',
    question: 'Polaris stands four fists above the horizon. Where might you be?',
    answers: ['About 40° N', 'About 40° S', 'About 4° N'],
    correct: 0,
    why: 'Four fists give about 40° of altitude. This estimates latitude, not longitude.',
    practice: 1,
  },
  {
    title: 'Hop from Orion to Sirius',
    intro: 'Use a short row of stars to find a distant target.',
    figure: 'belt',
    basics:
      'Find the belt first. It’s three equally bright stars in a short, straight row that two fingers at arm’s length can cover.',
    more: siriusGuide,
    outside:
      'Nothing bright where Sirius should be? Orion rises first. If the belt has only just come up in the east, Sirius may still be below the horizon. From most of the northern hemisphere it follows about two hours later. Check for trees and rooftops too.',
    question: 'You follow the belt and land on a bright orange star. What now?',
    answers: ['Go back and leave from the other end', 'Keep going past it', 'Stop, that’s Sirius'],
    correct: 0,
    why: 'The orange star is Aldebaran, about as far off the other end of the belt. Sirius is white and much brighter.',
    practice: 4,
  },
  {
    title: 'Find south with the Cross',
    intro: 'Locate a pole with no bright star to mark it.',
    figure: 'cross',
    basics:
      'In southern skies, look for a compact cross near the two bright Pointers, Alpha and Beta Centauri. No Pointers beside it means you have the False Cross, which is larger and dimmer. Gacrux, at one end of the long axis, looks orange. Acrux, at the other end, is the brightest of the four.',
    more: 'Start at orange Gacrux, go through Acrux and extend that line about 4½ more cross lengths. This gives a rough position of the south celestial pole. Drop vertically to the horizon to estimate true south. East is now on your left.',
    outside:
      'Practice on the Sydney sky. Near the equator both celestial poles are close to the horizon, where haze and terrain can hide them. Cross-check your direction with a reliable compass.',
    question: 'Which way do you extend the long axis?',
    answers: ['Acrux through Gacrux', 'Across the short bar', 'Gacrux through Acrux'],
    correct: 2,
    why: 'Continue past Acrux. The destination is a patch of sky, often with no obvious bright star.',
    practice: 5,
  },
  {
    title: 'Watch Earth turn',
    intro: 'Predict how the sky changes over hours and seasons.',
    basics:
      'Earth turns eastward, making the sky appear to drift westward. Watch the stars circle a celestial pole. Some stars stay above your horizon all night. Others rise and set. A star near the pole moves in a much smaller arc.',
    more: 'At the same clock time, the star field shifts a little each night as Earth orbits the Sun. A pattern visible one evening may be below your horizon months later.',
    outside:
      'Tap the clock and drag the timeline two hours ahead, then back. Compare the motion of a star near a pole with one farther away. Then drag far out to jump a few weeks at a time and repeat the experiment three months later.',
    question: 'Which star traces the smallest circle around the pole?',
    answers: ['The closest to the pole', 'The brightest', 'The reddest'],
    correct: 0,
    why: 'The nearer a star lies to the rotation axis, the smaller its apparent circle.',
    practice: 'time',
  },
  {
    title: 'Identify unfamiliar lights',
    intro: 'Compare motion, duration and changes in brightness.',
    basics:
      'Stars keep their patterns and often twinkle. Planets tend to shine more steadily and shift against the stars over several nights. Near the horizon both can flicker. A steady point alone is inconclusive.',
    more: 'A satellite often glides smoothly for minutes and may fade in shadow. Aircraft often blink in a repeating rhythm and can show colored lights. A meteor usually flashes by as a short streak. A tumbling satellite or distant plane can fool you.',
    outside:
      'Watch each simulation. In the field, record the time, direction, duration and path. Compare again later. Sky shows catalog stars only, so an unmatched light is a clue, never an identification.',
    question: 'A steady point drifts past several stars and fades. What fits best?',
    answers: ['A fixed star', 'A passing satellite', 'A planet crossing in seconds'],
    correct: 1,
    why: 'A smooth pass and fade suggest a satellite. You need more evidence for certainty.',
    practice: 8,
  },
  {
    title: 'Your first observing night',
    intro: 'Put the skills together without a telescope.',
    basics:
      'Before leaving, check that the app says Ready offline. Set your observing site. Find a bright pattern above the horizon and note its compass direction and height. Choose a second pattern if clouds hide the first.',
    more: 'Let your eyes adapt. Match three bright points, judge a gap by hand, and try one direction-finding method suitable for your hemisphere. Compare with your compass. Watch for moving lights and check the same pattern again later.',
    outside:
      'Use the observing checklist below and add a field note to your Journal. Another night, compare the same view at the same time and see what has changed.',
    question: 'What makes an observation easier to check later?',
    answers: [
      'Just the brightest color',
      'Only the star name',
      'Time, location, direction and a sketch or description',
    ],
    correct: 2,
    why: 'Recording the viewing conditions and geometry makes the observation repeatable.',
    practice: 'journal',
  },
  {
    title: 'Tell the two Dippers apart',
    intro: 'Check the size, then count the easy stars.',
    figure: 'dippers',
    basics:
      'The Big Dipper is about two and a half fists long at arm’s length, and all seven of its stars are easy to see. The Little Dipper is shorter than two fists. Only three of its stars are easy: Polaris at the tip of the handle and two at the far end of the bowl. From a town the four in between often vanish.',
    more: 'The surest test uses both. In the Big Dipper, the two bowl stars farthest from the handle point to a lone star of about the same brightness. That star is Polaris, and the Little Dipper hangs from it. If you see a tiny, misty dipper that your thumb can cover, that’s the Pleiades cluster.',
    outside:
      'Find the Big Dipper first, then use it to reach the Little one. Their bowls open toward each other, so when one is upright the other looks upside down.',
    question: 'You can see all seven stars of a dipper from a city street. Which one is it?',
    answers: ['The Little Dipper', 'The Big Dipper', 'You can’t tell'],
    correct: 1,
    why: 'City light hides the middle of the Little Dipper, so a complete shape means the Big one.',
    practice: 1,
  },
];

export const lessonOrder = [0, 1, 2, 3, 10, 4, 5, 6, 7, 8, 9];

export const practiceLabels = {
  night: 'Switch sky color',
  place: 'Set my sky',
  measure: 'Measure a pair',
  time: 'Watch the sky turn',
  journal: 'Write an observing note',
};

export const checklist = [
  'Check offline access and set the sky',
  'Let my eyes adapt',
  'Match a pattern and estimate a gap',
  'Cross-check a direction',
  'Record what I saw',
];
