import { $ } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { options } from '../state.js';

const scale = [0, 2, 4, 7, 9, 12, 14, 16]; // semitones above the lowest note
let audio;

// A soft bell. Higher `n` is a higher note.
export function playTone(n = 0) {
  if (!options.sound) return;
  try {
    audio ??= new AudioContext();
    audio.resume();
    const oscillator = audio.createOscillator(),
      volume = audio.createGain(),
      now = audio.currentTime;
    oscillator.connect(volume);
    volume.connect(audio.destination);
    oscillator.frequency.value = 329.63 * 2 ** (scale[n % scale.length] / 12);
    volume.gain.setValueAtTime(0.001, now);
    volume.gain.exponentialRampToValueAtTime(0.085, now + 0.015);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
    oscillator.start();
    oscillator.stop(now + 1.3);
  } catch {}
}

export function initSound() {
  $('sound').onclick = () => {
    options.sound = !options.sound;
    $('sound').setAttribute('aria-pressed', options.sound);
    $('sound').innerHTML = icon(options.sound ? 'sound' : 'mute');
    playTone(2);
  };
}
