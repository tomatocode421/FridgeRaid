// Kitchen timers: spots times in recipe steps ("simmer for 15 minutes"), runs countdowns,
// and rings (sound + vibration) when they're done. Several can run at once.
import { load, save } from './store.js';
import { escapeHtml as h } from './format.js';
import { icon } from './icons.js';

// ---------- finding times in text ----------
const WORDS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, sixty: 60,
};
const N = '(\\d*½|\\d+(?:\\.\\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty-five|forty|sixty)';
// (prefix)(num)( to num)? (unit) ( and num minutes)?  — no look-behind, so it works on older phones
const TIME_RX = new RegExp(
  `(^|[^\\w½])${N}(?:\\s*(?:to|-|–)\\s*${N})?\\s+(hours?|hrs?|minutes?|mins?|seconds?|secs?)\\b(?:,?\\s+(?:and\\s+)?${N}\\s+(minutes?|mins?)\\b)?`,
  'gi',
);

function toNum(s) {
  if (s == null) return null;
  const t = s.toLowerCase();
  if (t in WORDS) return WORDS[t];
  if (t.includes('½')) return (parseFloat(t.replace('½', '')) || 0) + 0.5;
  return parseFloat(t);
}
const MIN_SECS = 10; // "dip for one second" doesn't need a timer
const UNIT_SECS = (u) => (/^h/i.test(u) ? 3600 : /^m/i.test(u) ? 60 : 1);

export function formatDuration(secs) {
  if (secs < 60) return `${Math.round(secs)} sec`;
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs % 3600) / 60);
  if (!h) return `${m} min`;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

/** Every time mentioned in a step: [{ secs, label, raw }]. Ranges use the shorter time (check early). */
export function findTimes(text) {
  const out = [];
  String(text).replace(TIME_RX, (m, pre, a, b, unit, c) => {
    const first = toNum(a);
    if (!first) return m;
    let secs = first * UNIT_SECS(unit);
    if (c) secs += toNum(c) * 60;
    if (secs < MIN_SECS) return m;
    const label = b ? `${formatDuration(secs)}–${formatDuration(toNum(b) * UNIT_SECS(unit))}`.replace(/ (min|hr|sec)–/, '–') : formatDuration(secs);
    out.push({ secs, label, raw: m.slice(pre.length) });
    return m;
  });
  return out;
}

/** Turns an (already HTML-escaped) step into HTML with tappable timer buttons on each time. */
export function markTimers(escapedText, context) {
  return escapedText.replace(TIME_RX, (m, pre, a, b, unit, c) => {
    const first = toNum(a);
    if (!first) return m;
    let secs = first * UNIT_SECS(unit);
    if (c) secs += toNum(c) * 60;
    if (secs < MIN_SECS) return m;
    const raw = m.slice(pre.length);
    return `${pre}<button type="button" class="tchip" data-action="timer" data-secs="${Math.round(secs)}" data-label="${h(context)}" aria-label="Start a ${h(formatDuration(secs))} timer">${icon('timer')} ${raw}</button>`;
  });
}

// ---------- running timers ----------
let timers = [];
let dock = null;
let onChange = () => {};
let onDone = () => {};
let tickHandle = null;
let audio = null;
const ringers = new Map(); // timer id -> interval handle

function persist() { save('timers', timers); }

function ensureAudio() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch (e) { audio = null; }
}

function beep() {
  if (!audio) return;
  try {
    const now = audio.currentTime;
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'sine';
      o.frequency.value = i === 2 ? 1175 : 880;
      g.gain.setValueAtTime(0.0001, now + t);
      g.gain.exponentialRampToValueAtTime(0.35, now + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.2);
      o.connect(g).connect(audio.destination);
      o.start(now + t);
      o.stop(now + t + 0.22);
    });
  } catch (e) { /* sound not available */ }
}

function ring(t) {
  if (ringers.has(t.id)) return;
  const once = () => {
    beep();
    try { navigator.vibrate?.([300, 150, 300]); } catch (e) { /* no vibration */ }
  };
  once();
  let count = 0;
  ringers.set(t.id, setInterval(() => {
    count++;
    if (count > 40) stopRinging(t.id); // gives up after about 2 minutes
    else once();
  }, 3000));
  onDone(t);
}

function stopRinging(id) {
  clearInterval(ringers.get(id));
  ringers.delete(id);
}

const remaining = (t) => (t.pausedLeft != null ? t.pausedLeft : Math.max(0, (t.end - Date.now()) / 1000));
const clock = (secs) => {
  const s = Math.ceil(secs);
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
};

export const anyRunning = () => timers.some((t) => !t.done && t.pausedLeft == null);

function tick() {
  let changed = false;
  for (const t of timers) {
    if (!t.done && t.pausedLeft == null && Date.now() >= t.end) {
      t.done = true;
      changed = true;
      ring(t);
    }
  }
  if (changed) persist();
  render();
  if (!timers.length) { clearInterval(tickHandle); tickHandle = null; }
}

function ensureTicking() {
  if (!tickHandle && timers.length) tickHandle = setInterval(tick, 1000);
}

let lastShape = '';
function render() {
  if (!dock) return;
  document.body.classList.toggle('has-timers', timers.length > 0);
  // Same timers as last second? Just update the numbers (redrawing would replay the pop-in animation).
  const shape = timers.map((t) => `${t.id}:${t.done}:${t.pausedLeft != null}`).join('|');
  if (shape === lastShape) {
    for (const t of timers) {
      if (t.done) continue;
      const row = dock.querySelector(`[data-tid="${t.id}"]`);
      if (!row) continue;
      const left = remaining(t);
      row.style.setProperty('--pct', `${(t.total ? Math.min(100, 100 * (1 - left / t.total)) : 0).toFixed(1)}%`);
      row.querySelector('.t-clock').textContent = clock(left);
    }
    return;
  }
  lastShape = shape;
  dock.innerHTML = timers.map((t) => {
    const left = remaining(t);
    const pct = t.total ? Math.min(100, 100 * (1 - left / t.total)) : 0;
    if (t.done) {
      return `<div class="timer done" role="alert" data-tid="${t.id}">
          <span class="t-icon" aria-hidden="true">${icon('bell')}</span>
          <span class="t-text"><b>Time's up!</b> <span class="t-label">${h(t.label)}</span></span>
          <button class="t-btn primary" data-t="dismiss" data-id="${t.id}">OK</button>
        </div>`;
    }
    const paused = t.pausedLeft != null;
    return `<div class="timer ${paused ? 'paused' : ''}" style="--pct:${pct.toFixed(1)}%" data-tid="${t.id}">
        <span class="t-icon" aria-hidden="true">${icon('timer')}</span>
        <span class="t-text"><b class="t-clock">${clock(left)}</b> <span class="t-label">${h(t.label)}</span></span>
        <button class="t-btn" data-t="plus" data-id="${t.id}" aria-label="Add one minute">+1</button>
        <button class="t-btn" data-t="pause" data-id="${t.id}" aria-label="${paused ? 'Resume' : 'Pause'} timer">${icon(paused ? 'play' : 'pause')}</button>
        <button class="t-btn" data-t="cancel" data-id="${t.id}" aria-label="Cancel timer">${icon('close')}</button>
      </div>`;
  }).join('');
  onChange();
}

export function startTimer(secs, label) {
  ensureAudio(); // must happen during a tap, or phones won't let it make sound later
  const t = { id: String(Date.now()) + Math.random().toString(36).slice(2, 6), label, total: secs, end: Date.now() + secs * 1000, pausedLeft: null, done: false };
  timers.push(t);
  persist();
  ensureTicking();
  render();
  return t;
}

export function initTimers(container, { changed, done } = {}) {
  dock = container;
  if (changed) onChange = changed;
  if (done) onDone = done;
  timers = (load('timers', []) || []).filter((t) => t && t.id && t.total);
  dock.addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    ensureAudio();
    const t = timers.find((x) => x.id === b.dataset.id);
    if (!t) return;
    switch (b.dataset.t) {
      case 'pause':
        if (t.pausedLeft == null) t.pausedLeft = remaining(t);
        else { t.end = Date.now() + t.pausedLeft * 1000; t.pausedLeft = null; }
        break;
      case 'plus':
        if (t.pausedLeft != null) t.pausedLeft += 60; else t.end += 60000;
        t.total += 60;
        break;
      case 'cancel':
      case 'dismiss':
        stopRinging(t.id);
        timers = timers.filter((x) => x !== t);
        break;
    }
    persist();
    render();
    ensureTicking();
  });
  // a timer that finished while the phone was asleep rings as soon as you come back
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
  ensureTicking();
  tick();
}
