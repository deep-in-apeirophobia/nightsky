// Installing the app and keeping it ready to open offline (see web/sw.js).

import { hosted, track } from './analytics.js';
import { $, button } from '../lib/dom.js';
import { closePanel, openPanel } from '../ui/panel.js';

const READY = 'Ready offline';
let installEvent = null, // the browser's offer to install, where it makes one
  status = 'Checking offline files…';

function setStatus(text) {
  status = text;
  if ($('offlineState')) $('offlineState').textContent = text;
  $('install').title = `Install & offline · ${text}`;
  $('install').classList.toggle('saved', text === READY);
}

export function openInstallPanel() {
  const isInstalled = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  openPanel(
    'Install & offline',
    `<div class="notice" role="status" id="offlineState"></div>
    ${hosted ? hostedAdvice(isInstalled) : '<p>Open the hosted Nightsky link directly in Safari or Chrome to install it. The embedded preview and downloaded HTML work as a demo.</p>'}`,
  );
  setStatus(status);
  if ($('addApp')) $('addApp').onclick = install;
  if ($('checkCache')) $('checkCache').onclick = registerOffline;
}

function hostedAdvice(isInstalled) {
  const how = `
    <p>Keep this sky, the complete guide and all 13 challenges on your device.</p>
    ${installEvent ? button('addApp', 'Install Nightsky', 'primary') : ''}
    <p><b>iPhone or iPad</b><br>In Safari, choose Share, then Add to Home Screen. Enable Open as Web App if shown, then tap Add.</p>
    <p><b>Android or desktop</b><br>In Chrome, use the browser menu and choose Install app or Add to Home screen, then Install.</p>`;
  return `
    ${isInstalled ? '<p>Nightsky is running as an installed app.</p>' : how}
    <p>Launch from the new icon while online and check for <b>Ready offline</b> here. Try reopening in airplane mode before going out. External reading links require internet. Clearing site data removes offline files and progress.</p>
    ${button('checkCache', 'Check offline files')}`;
}

async function install() {
  const event = installEvent;
  installEvent = null;
  await event.prompt();
  await event.userChoice;
  closePanel();
}

// Starts the service worker and asks it whether it has every file.
export async function registerOffline() {
  if (!hosted) return setStatus('Open the secure site to install');
  if (!('serviceWorker' in navigator)) return setStatus('This browser does not support offline storage.');
  setStatus('Checking offline files…');
  const timeout = new Promise((_, reject) => setTimeout(reject, 16000)),
    inTime = (promise) => Promise.race([promise, timeout]);
  try {
    const registration = await inTime(
        navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }),
      ),
      { active } = await inTime(navigator.serviceWorker.ready),
      channel = new MessageChannel(),
      answer = new Promise((resolve) => (channel.port1.onmessage = (e) => resolve(e.data)));
    active.postMessage('check-offline', [channel.port2]);
    const isComplete = await inTime(answer);
    channel.port1.close();
    if (!isComplete) {
      await registration.update();
      throw new Error('Incomplete cache');
    }
    setStatus(READY);
  } catch {
    setStatus('Offline files unconfirmed. Reconnect and check again in a regular browser tab.');
  }
}

export function initInstall() {
  $('install').onclick = openInstallPanel;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installEvent = event;
    // Add the button to the panel if it is open.
    if ($('offlineState')) openInstallPanel();
  });
  window.addEventListener('appinstalled', () => {
    track('app installed');
    installEvent = null;
    closePanel();
  });
}
