// Starts the app: connects the controls in index.html, opens the first challenge and begins drawing.

import { canvas } from './draw/canvas.js';
import { updateColors } from './draw/colors.js';
import { loop, measureDeck, resize } from './draw/render.js';
import { initAnalytics, track } from './features/analytics.js';
import { initChallenges, loadChallenge } from './features/challenges.js';
import { initInstall, registerOffline } from './features/install.js';
import { openJournal } from './features/journal.js';
import { openSky } from './features/mode.js';
import { initMotion } from './features/motion.js';
import { startTour } from './features/tour.js';
import { $, main } from './lib/dom.js';
import { fillIcons } from './lib/icons.js';
import { app, requestDraw } from './state.js';
import { initCalm } from './ui/calm.js';
import { initGestures } from './ui/gestures.js';
import { initMenu, showMenu } from './ui/menu.js';
import { closePanel, dismissPanel, initPanel, openPanel } from './ui/panel.js';
import { clearSelection, openTargetList } from './ui/selection.js';
import { initSkyControls } from './ui/sky-controls.js';
import { initSound } from './ui/sound.js';
import { initTimeline, showTimeline } from './ui/timeline.js';

function initFullScreen() {
  $('expand').hidden = !document.fullscreenEnabled || !main.requestFullscreen;
  $('expand').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await main.requestFullscreen();
    } catch {
      openPanel(
        'Full screen',
        '<p>Open the standalone HTML file in a browser to use full screen. This viewer limits full-screen access.</p>',
      );
    }
  };
}

// Escape closes whatever is in front.
function onEscape(e) {
  if (e.key !== 'Escape') return;
  if (!$('panel').hidden) dismissPanel();
  else if (app.menuOpen) showMenu(false);
  else if (!$('timeline').hidden) showTimeline(false);
  else clearSelection();
}

// The shortcuts in the manifest, and links from the guide.
function openShortcut() {
  if (location.hash === '#guide') openJournal('lessons');
  if (location.hash === '#tour') startTour();
  if (location.hash === '#sky') {
    closePanel();
    openSky();
  }
}

fillIcons();
document.addEventListener('keydown', onEscape);
initPanel();
initGestures();
initMenu();
initCalm();
initTimeline();
initSkyControls();
initSound();
initFullScreen();
initChallenges();
initMotion();
initInstall();
initAnalytics();
$('explore').onclick = $('switch').onclick = openSky;
$('tonight').onclick = startTour;
$('journal').onclick = () => openJournal();
$('skyList').onclick = openTargetList;

updateColors();
track('app opened');
loadChallenge(0);
new ResizeObserver(resize).observe(canvas);
// The text over the sky changes height, and the sky makes room for it.
new ResizeObserver(() => {
  measureDeck();
  requestDraw();
}).observe($('foreground'));
resize();
requestAnimationFrame(loop);
openShortcut();
window.addEventListener('hashchange', openShortcut);
registerOffline();
