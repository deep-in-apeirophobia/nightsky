// Rows of tabs, as in the journal and the Moon panel. A tab is [key, name], and its button's id is
// `prefix` and the key.

import { $ } from '../lib/dom.js';

export function tabRow(prefix, tabs, { label, style = '', controls }) {
  const buttons = tabs.map(
    ([key, name]) =>
      `<button role="tab" id="${prefix}${key}" aria-controls="${controls(key)}">${name}</button>`,
  );
  return `<div class="${`tabs ${style}`.trim()}" role="tablist" aria-label="${label}">${buttons.join('')}</div>`;
}

export function markTab(prefix, tabs, current) {
  for (const [key] of tabs) {
    const tab = $(prefix + key);
    tab.setAttribute('aria-selected', key === current);
    tab.tabIndex = key === current ? 0 : -1;
  }
}

// Taps and the arrow keys call `show` with the key of a tab.
export function initTabs(prefix, tabs, show) {
  tabs.forEach(([key], i) => {
    const tab = $(prefix + key);
    tab.onclick = () => show(key);
    tab.onkeydown = (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const [next] = tabs[(i + step + tabs.length) % tabs.length];
      show(next);
      $(prefix + next).focus();
    };
  });
}
