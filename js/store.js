// Saves small bits of data on this device (localStorage). Every access is wrapped in
// try/catch because storage can be blocked (private browsing, full disk, etc.) —
// the app keeps working, it just won't remember things in that case.

const PREFIX = 'fridgeraid.v1.';

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw == null) return fallback;
    return JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}
