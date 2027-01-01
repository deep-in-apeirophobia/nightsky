// Line icons on a 24 by 24 grid.
const paths = {
  moon: 'M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z',
  stars:
    'M3 17 9 6l7 10 5-9M5 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 16a2 2 0 1 1-4 0 2 2 0 1 1 4 0M21 5v4M19 7h4',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 8l-2 6-6 2 2-6Z',
  eye: 'M2 12Q12-4 22 12 12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  pin: 'M19 10q0 5-7 12Q5 15 5 10a7 7 0 1 1 14 0ZM14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  down: 'm7 10 5 5 5-5',
  layers: 'm2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  focus: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v5M12 18v5M1 12h5M18 12h5M12 12h.1',
  pause: 'M8 5v14M16 5v14',
  next: 'M4 12h16m-7-7 7 7-7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  close: 'M5 5l14 14M5 19 19 5',
  ruler: 'M2 16 16 2l6 6L8 22ZM6 12l3 3M10 8l2 2M14 4l3 3',
  check: 'm4 12 5 5L20 5',
  hint: 'M8 16c0-3-3-3-3-7a7 7 0 1 1 14 0c0 4-3 4-3 7ZM10 20h4',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
  calendar: 'M4 6h16v14H4ZM4 10h16M8 3v5M16 3v5',
  locate: 'M3 11 21 3l-8 18-2-8Z',
  route:
    'M6 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0M22 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M6 19h8a3.5 3.5 0 0 0 0-7h-4a3.5 3.5 0 0 1 0-7h8',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  sound: 'M3 9v6h4l5 4V5L7 9ZM16 8q4 4 0 8M19 5q7 7 0 14',
  mute: 'M3 9v6h4l5 4V5L7 9ZM16 10l5 5m0-5-5 5',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  star: 'm12 2 2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6Z',
  phone:
    'M10 4l7 2q2 .5 1.5 2.5L15 20q-.5 2-2.5 1.5l-7-2Q4 19 4.5 17L8 5.5Q8.5 3.5 10 4ZM9 17l2 .6M3 7l-1 4M21 12l1-4',
};

export const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;

// Draw the icons that index.html asks for with <svg data-icon="name">.
export function fillIcons() {
  for (const el of document.querySelectorAll('svg[data-icon]')) el.outerHTML = icon(el.dataset.icon);
}
