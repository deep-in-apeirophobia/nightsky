export const $ = (id) => document.getElementById(id);
export const main = document.querySelector('main');
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Markup for a button. One that shows only an icon needs a `title`.
export function button(id, label, style = '', title = '') {
  const name = title && ` aria-label="${title}" title="${title}"`;
  return `<button id="${id}" class="${style}"${name}>${label}</button>`;
}
