// Everything the app keeps lives in this browser's storage, which may be full or turned off.

export function remember(key, value) {
  try {
    localStorage.setItem('nightsky.' + key, JSON.stringify(value));
  } catch {}
}

export function recall(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('nightsky.' + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function forget(key) {
  try {
    localStorage.removeItem('nightsky.' + key);
  } catch {}
}
