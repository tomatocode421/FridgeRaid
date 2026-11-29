// Turns recipe quantities into friendly text: 0.5 cup -> "½ cup", 2 clove -> "2 cloves".

const FRACTIONS = [
  [0, ''], [0.125, '⅛'], [0.25, '¼'], [0.333, '⅓'], [0.5, '½'], [0.667, '⅔'], [0.75, '¾'], [1, ''],
];

function niceFraction(n) {
  const whole = Math.floor(n);
  const rest = n - whole;
  let bestSym = '', bestDiff = 1, bestVal = 0;
  for (const [v, sym] of FRACTIONS) {
    const d = Math.abs(rest - v);
    if (d < bestDiff) { bestDiff = d; bestSym = sym; bestVal = v; }
  }
  const w = bestVal === 1 ? whole + 1 : whole;
  if (w === 0 && !bestSym) return n > 0 ? '⅛' : '0';
  return (w ? String(w) : '') + bestSym;
}

function roundSensible(n) {
  if (n >= 100) return String(Math.round(n / 5) * 5);
  if (n >= 10) return String(Math.round(n));
  return String(Math.round(n * 10) / 10);
}

const PLURAL = {
  clove: 'cloves', slice: 'slices', bunch: 'bunches', can: 'tins', handful: 'handfuls',
  sprig: 'sprigs', sheet: 'sheets', pack: 'packs', cup: 'cups',
};
const SINGULAR = { can: 'tin' };

/** e.g. formatQty(0.5, 'cup') -> "½ cup"; formatQty(undefined, 'to taste') -> "to taste" */
export function formatQty(qty, unit) {
  if (unit === 'to taste') return 'to taste';
  if (unit === 'pinch') return qty && qty > 1 ? `${niceFraction(qty)} pinches` : 'a pinch';
  if (qty == null) return '';
  if (['g', 'ml'].includes(unit)) {
    if (unit === 'g' && qty >= 1000) return `${roundSensible(qty / 1000)} kg`;
    if (unit === 'ml' && qty >= 1000) return `${roundSensible(qty / 1000)} L`;
    return `${roundSensible(qty)} ${unit}`;
  }
  if (unit === 'kg') return `${roundSensible(qty)} kg`;
  if (unit === 'l') return `${roundSensible(qty)} L`;
  const num = niceFraction(qty);
  if (unit === 'whole') return num;
  const word = qty > 1 ? (PLURAL[unit] || unit) : (SINGULAR[unit] || unit);
  return `${num} ${word}`;
}

export function formatMins(m) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} hr ${r} min` : `${h} hr`;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
