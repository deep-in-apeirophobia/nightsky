// The place someone has chosen, which stays on their device.

import { cityNamed } from '../data/cities.js';
import { recall, remember } from '../lib/storage.js';

// Kept as a plain list, the form earlier versions of the app saved.
export function savedPlace() {
  const saved = recall('place', null);
  // Storage can hold anything, and this is read before the app starts.
  if (!Array.isArray(saved)) return null;
  const [name, lat, lon, zone] = saved,
    isKnown = name === 'My location' || cityNamed(name);
  return { name: isKnown ? name : 'Custom', lat, lon, zone };
}

export function savePlace(place) {
  placed = true;
  remember('place', [place.name, place.lat, place.lon, place.zone]);
}

export const isValid = (place) => !!place && Number.isFinite(place.lat) && Number.isFinite(place.lon);

// Whether someone has said where they are. Until then the sky is a sample.
export let placed = !!savedPlace();
export const hasPlace = () => placed;
