// Painted meal illustrations, drawn from each recipe's own data — no photos, no downloads.
// Each dish gets a shape (bowl, plate, glass, burger, cake…) chosen from its name and type,
// coloured by its real ingredients, in a loose watercolour-and-ink style like a cookbook drawing.
// The same recipe always gets the same picture.

const INK = '#4b3426';
const f = (n) => Math.round(n * 10) / 10;

function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- hand-drawn geometry ----------
function smooth(pts) {
  const n = pts.length;
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  return d + 'Z';
}
const ellipsePts = (cx, cy, rx, ry, R, wob = 0.05, n = 16, rot = 0) => {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    const k = 1 + (R() - 0.5) * 2 * wob;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return pts;
};
function densify(poly, step = 12) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / step));
    for (let k = 0; k < n; k++) out.push([x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n]);
  }
  return out;
}
const jitter = (pts, R, amt) => pts.map(([x, y]) => [x + (R() - 0.5) * amt, y + (R() - 0.5) * amt]);

/** A watercolour fill (two washes) plus a slightly off-register ink outline. */
function paint(pts, color, R, { ink = true, inkW = 1.3, wob = 1.6, alpha = 0.92 } = {}) {
  let s = `<path d="${smooth(jitter(pts, R, wob))}" fill="${color}" fill-opacity="${alpha}"/>`;
  s += `<path d="${smooth(jitter(pts, R, wob * 2.2))}" fill="${color}" fill-opacity=".3"/>`;
  if (ink) s += `<path d="${smooth(jitter(pts, R, wob))}" fill="none" stroke="${INK}" stroke-width="${inkW}" stroke-opacity=".72" stroke-linejoin="round"/>`;
  return s;
}
const blob = (cx, cy, rx, ry, color, R, o = {}) => paint(ellipsePts(cx, cy, rx, ry, R, o.wob ?? 0.12, o.n ?? 12, o.rot ?? R() * 6), color, R, o);
function line(pts, color, R, w = 2, op = 0.9) {
  const p = jitter(pts, R, 1.2);
  let d = `M${f(p[0][0])},${f(p[0][1])}`;
  for (let i = 1; i < p.length; i++) {
    const [x0, y0] = p[i - 1], [x1, y1] = p[i];
    d += `Q${f(x0)},${f(y0)} ${f((x0 + x1) / 2)},${f((y0 + y1) / 2)}`;
  }
  d += `L${f(p[p.length - 1][0])},${f(p[p.length - 1][1])}`;
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-opacity="${op}"/>`;
}
const shade = (hex, amt) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v + amt * 255))));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
};

// ---------- colours from ingredients ----------
const C = {
  tomato: '#d8553a', curry: '#e19a35', green: '#6e9d48', leaf: '#8db659', cream: '#f2e5c8', brown: '#7a4a2c', choc: '#5b3524',
  golden: '#dca556', pink: '#ef8f6d', white: '#f9f4e9', orange: '#ee9638', yellow: '#f2cf58', purple: '#6c5ca8', beans: '#4a3030',
  chick: '#e2bf86', lentil: '#df8a3b', red: '#c8372c', lime: '#a8c94f', tan: '#c99a62', rice: '#fbf7ee', noodle: '#efd8a2',
  yolk: '#f4b532', bun: '#d79a52', crust: '#d9a35c', broth: '#e6c27c', coconut: '#f0dcae', berry: '#c23a4a', pastry: '#e3b06a',
};
const PROTEIN = [
  [/^chicken|whole-chicken/, '#e1ab64', 'chicken'], [/^beef|^lamb|sausages/, '#7f4b2e', 'beef'], [/^pork/, '#c88a5a', 'pork'],
  [/bacon|ham|chorizo/, '#c2533b', 'bacon'], [/prawns/, '#f0906c', 'prawn'], [/salmon/, '#f19470', 'fish'], [/white-fish|canned-tuna/, '#f6eedc', 'fish'],
  [/firm-tofu/, '#efe1bf', 'tofu'], [/canned-chickpeas/, C.chick, 'chickpea'], [/haloumi/, '#f1daa6', 'cheese'],
  [/canned-black-beans|canned-kidney-beans/, '#5a3330', 'beans'], [/red-lentils/, C.lentil, 'lentil'], [/mushrooms/, '#a07a58', 'mushroom'],
];
const VEG = {
  spinach: C.green, kale: '#4f7d3c', broccoli: '#5e9443', 'bok-choy': '#86b45a', zucchini: '#7fa64c', 'green-beans': '#6c9c45', 'snow-peas': '#8bbb57',
  'frozen-peas': '#86b84f', lettuce: '#9bc465', rocket: '#6d9a44', cabbage: '#c9dc9b', wombok: '#d9e6b0', cucumber: '#a9cf7a', avocado: '#9fbf5a',
  'red-capsicum': '#d84a35', 'green-capsicum': '#6aa043', tomato: C.tomato, 'cherry-tomatoes': '#e0503a', carrot: '#ee8a33', pumpkin: C.orange,
  'sweet-potato': '#e6883c', corn: C.yellow, potatoes: '#e6c27a', cauliflower: '#f3ecd8', 'red-onion': '#a3507e', beetroot: '#9a2b4a',
  'bean-sprouts': '#f4efd9', mushrooms: '#a07a58', radish: '#d9506a', pineapple: '#f2cf4e', mango: '#f3a632', strawberries: C.berry,
  blueberries: C.purple, banana: '#f1d36a', apple: '#d9b45a', 'frozen-berries': '#a0304d', watermelon: '#ec5a5f', kiwifruit: '#8fb948',
};
const HERBS = ['coriander', 'parsley', 'basil', 'mint', 'chives', 'dill', 'spring-onion', 'thyme', 'rosemary'];

function sauceColour(ids) {
  const has = (x) => ids.includes(x);
  if (has('green-curry-paste')) return '#a7b95c';
  if (has('red-curry-paste') || has('gochujang')) return '#dd6a3a';
  if (has('dark-chocolate') || has('cocoa-powder')) return C.choc;
  if (has('canned-tomatoes') || has('tomato-paste')) return C.tomato;
  if (has('red-lentils')) return C.lentil;
  if (has('curry-powder') || has('ground-turmeric') || has('garam-masala')) return has('coconut-milk') || has('thickened-cream') || has('plain-yoghurt') ? '#e8a84a' : C.curry;
  if (has('pumpkin')) return C.orange;
  if (has('coconut-milk')) return C.coconut;
  if (has('spinach') || has('kale')) return '#5f8f42';
  if (has('soy-sauce') || has('kecap-manis') || has('oyster-sauce') || has('beef-stock')) return '#8a5532';
  if (has('milk') || has('thickened-cream') || has('tasty-cheese')) return '#f1dfa8';
  return C.broth;
}

function palette(r) {
  const req = r.ingredients.filter((l) => !l.optional).map((l) => l.item);
  const all = r.ingredients.map((l) => l.item);
  const protein = [];
  for (const id of req) for (const [rx, col, kind] of PROTEIN) if (rx.test(id) && !protein.find((p) => p.kind === kind)) protein.push({ id, col, kind });
  const veg = all.filter((id) => VEG[id]).map((id) => VEG[id]);
  return {
    ids: all,
    sauce: sauceColour(req),
    protein,
    veg: veg.length ? veg : [C.leaf],
    herbs: all.some((id) => HERBS.includes(id)),
    chilli: all.some((id) => /chilli|sriracha/.test(id)),
    sesame: all.includes('sesame-seeds'),
    nuts: all.some((id) => /peanuts|almonds|cashews|pepitas/.test(id)),
    citrus: all.includes('lime') ? C.lime : all.includes('lemon') ? '#f3d84f' : null,
    egg: req.includes('eggs'),
    cheese: all.some((id) => /feta|parmesan|tasty-cheese|mozzarella|gruyere/.test(id)),
    rice: req.includes('white-rice') || req.includes('arborio-rice') || req.includes('glutinous-rice'),
    noodles: req.some((id) => /spaghetti|short-pasta|egg-noodles|rice-vermicelli|udon/.test(id)),
  };
}

// ---------- garnishes ----------
function sprinkle(P, R, cx, cy, rx, ry, n = 8) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R());
    const x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d;
    s += blob(x, y, 3.2 + R() * 2, 2 + R() * 1.4, R() < 0.5 ? '#5d8f3a' : '#7fae4c', R, { ink: false, wob: 0.3 });
  }
  return s;
}
function garnish(P, R, cx, cy, rx, ry) {
  let s = '';
  if (P.herbs) s += sprinkle(P, R, cx, cy, rx, ry, 7);
  if (P.chilli) for (let i = 0; i < 3; i++) {
    const x = cx + (R() - 0.5) * rx * 1.6, y = cy + (R() - 0.5) * ry * 1.4;
    s += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="3.4" ry="2.4" fill="none" stroke="${C.red}" stroke-width="1.8"/>`;
  }
  if (P.sesame) for (let i = 0; i < 9; i++) s += `<ellipse cx="${f(cx + (R() - 0.5) * rx * 1.6)}" cy="${f(cy + (R() - 0.5) * ry * 1.5)}" rx="1.4" ry=".8" fill="#fbf2d8" stroke="${INK}" stroke-width=".4"/>`;
  if (P.nuts) for (let i = 0; i < 4; i++) s += blob(cx + (R() - 0.5) * rx * 1.5, cy + (R() - 0.5) * ry * 1.3, 3, 2.2, C.tan, R, { inkW: 0.6 });
  return s;
}
function citrusWedge(P, R, x, y) {
  if (!P.citrus) return '';
  const pts = [[x - 10, y], [x, y - 9], [x + 10, y]];
  return paint(densify(pts.concat([[x, y + 2]]), 5), P.citrus, R, { inkW: 1 }) + line([[x - 7, y - 1], [x + 7, y - 1]], '#fff8d8', R, 1.2, 0.8);
}

// ---------- vessels ----------
const BOWL_COLS = ['#e9dec9', '#9fc3d7', '#f5f0e6', '#d99470', '#a9c49b', '#e3c27a'];
function shadow(cx, cy, rx, ry = 7) { return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#3b2a1d" opacity=".1"/>`; }

function bowl(R, contentCol, { cx = 100, top = 70, rx = 72, depth = 54, col } = {}) {
  const bowlCol = col || BOWL_COLS[Math.floor(R() * BOWL_COLS.length)];
  const body = [];
  for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI; body.push([cx + Math.cos(a) * rx, top + Math.sin(a) * depth]); }
  let s = shadow(cx, top + depth + 4, rx * 0.75);
  s += blob(cx, top + depth - 2, rx * 0.36, 6, shade(bowlCol, -0.12), R, { wob: 0.05 });
  s += paint(body, bowlCol, R, { wob: 1.4 });
  const band = [];
  for (let i = 1; i < 12; i++) { const a = (i / 12) * Math.PI; band.push([cx + Math.cos(a) * rx * 0.86, top + 8 + Math.sin(a) * depth * 0.7]); }
  s += line(band, shade(bowlCol, -0.22), R, 1.6, 0.55);
  s += paint(ellipsePts(cx, top, rx, rx * 0.26, R, 0.02, 20), shade(bowlCol, -0.07), R, { wob: 1.2 });
  s += paint(ellipsePts(cx, top + 2, rx * 0.88, rx * 0.2, R, 0.03, 18), contentCol, R, { ink: false, wob: 1.2 });
  return s;
}
/** Draws food bigger without changing the plate under it. */
const zoom = (svg, k, cx = 100, cy = 88) => `<g transform="translate(${cx} ${cy}) scale(${k}) translate(${-cx} ${-cy})">${svg}</g>`;

function plate(R, { cx = 100, cy = 90, rx = 86, ry = 40, rim } = {}) {
  let s = shadow(cx, cy + ry * 0.75, rx * 0.85, 8);
  s += paint(ellipsePts(cx, cy, rx, ry, R, 0.015, 22), '#fbf8f1', R, { wob: 1.2 });
  s += paint(ellipsePts(cx, cy - 1, rx * 0.74, ry * 0.7, R, 0.02, 20), '#efe8da', R, { ink: false, wob: 1 });
  s += `<ellipse cx="${cx}" cy="${cy}" rx="${f(rx * 0.92)}" ry="${f(ry * 0.88)}" fill="none" stroke="${rim || '#7ea8c4'}" stroke-width="1.6" opacity=".55"/>`;
  return s;
}

// ---------- foods ----------
function chunks(R, cx, cy, rx, ry, cols, n = 6, size = 9) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * 0.9;
    s += blob(cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, size * (0.8 + R() * 0.4), size * 0.65 * (0.8 + R() * 0.4), cols[i % cols.length], R, { inkW: 0.8 });
  }
  return s;
}
function noodles(R, cx, cy, rx, ry, col, n = 9) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const pts = [];
    let x = cx - rx + R() * rx * 0.4, y = cy + (R() - 0.5) * ry * 1.4;
    for (let k = 0; k < 6; k++) { pts.push([x, y]); x += rx * 0.33; y = cy + (R() - 0.5) * ry * 1.6; }
    s += line(pts, shade(col, -0.18), R, 4.4, 0.9) + line(pts, col, R, 3, 1);
  }
  return s;
}
function friedEgg(R, x, y, s = 1) {
  return blob(x, y, 18 * s, 12 * s, '#fffdf6', R, { wob: 0.18, n: 11 }) + blob(x - 2 * s, y - 2 * s, 7 * s, 5.5 * s, C.yolk, R, { wob: 0.06, inkW: 0.9 })
    + `<ellipse cx="${f(x - 4 * s)}" cy="${f(y - 4 * s)}" rx="${f(2 * s)}" ry="${f(1.2 * s)}" fill="#fff4c8" opacity=".9"/>`;
}
function riceMound(R, cx, cy, rx, ry) {
  let s = blob(cx, cy, rx, ry, C.rice, R, { wob: 0.1, n: 14 });
  for (let i = 0; i < 10; i++) s += `<ellipse cx="${f(cx + (R() - 0.5) * rx * 1.4)}" cy="${f(cy + (R() - 0.5) * ry * 1.2)}" rx="1.8" ry=".9" fill="none" stroke="#d9cfb8" stroke-width=".6"/>`;
  return s;
}

function drawSoup(P, R) {
  let s = bowl(R, P.sauce);
  if (P.noodles) s += noodles(R, 100, 73, 50, 9, C.noodle, 5);
  const cols = P.protein.map((p) => p.col).concat(P.veg.slice(0, 2));
  s += chunks(R, 100, 72, 48, 9, cols.length ? cols : [C.golden], 5, 7);
  if (P.egg) s += blob(122, 70, 9, 6, '#fffdf6', R, { inkW: 0.8 }) + blob(122, 70, 4, 3, C.yolk, R, { ink: false });
  return s + garnish(P, R, 100, 72, 46, 9);
}
function drawCurry(P, R) {
  let s = bowl(R, P.sauce);
  if (P.rice) s += riceMound(R, 76, 70, 24, 10);
  const cols = P.protein.map((p) => p.col).concat(P.veg.slice(0, 2));
  s += chunks(R, P.rice ? 116 : 100, 72, P.rice ? 26 : 46, 8, cols.length ? cols : [C.golden], 5, 7.5);
  return s + garnish(P, R, P.rice ? 116 : 100, 71, 28, 8) + citrusWedge(P, R, 158, 62);
}
function drawNoodles(P, R, pasta) {
  const sauce = pasta ? P.sauce : (P.sauce === C.broth ? '#e8cf9a' : P.sauce);
  const base = pasta ? plate(R) : bowl(R, shade(sauce, 0.05));
  let s = '';
  const ncol = pasta ? (P.ids.includes('short-pasta') ? '#efcf86' : '#f0d58e') : C.noodle;
  s += noodles(R, 100, pasta ? 86 : 72, pasta ? 50 : 48, pasta ? 13 : 9, ncol, pasta ? 11 : 8);
  if (pasta && sauce !== C.broth && sauce !== '#f1dfa8') s += blob(100, 84, 26, 9, sauce, R, { wob: 0.25, inkW: 0.8 });
  const cols = P.protein.map((p) => p.col).concat(P.veg.slice(0, 2));
  if (cols.length) s += chunks(R, 100, pasta ? 85 : 72, 40, pasta ? 12 : 8, cols, 4, 6.5);
  if (pasta && P.cheese) for (let i = 0; i < 8; i++) s += line([[90 + R() * 22, 78 + R() * 10], [94 + R() * 22, 80 + R() * 10]], '#f6e9b6', R, 1.4, 1);
  s += garnish(P, R, 100, pasta ? 84 : 72, 40, 10);
  return base + (pasta ? zoom(s, 1.18, 100, 86) : s);
}
function drawRiceBowl(P, R) {
  let s = bowl(R, C.rice);
  s += riceMound(R, 100, 70, 50, 10);
  const cols = P.protein.map((p) => p.col).concat(P.veg.slice(0, 3));
  s += chunks(R, 102, 68, 36, 7, cols.length ? cols : [C.golden], 6, 7);
  if (P.egg) s += friedEgg(R, 108, 64, 0.62);
  return s + garnish(P, R, 100, 68, 38, 7);
}
function drawSalad(P, R) {
  let s = bowl(R, '#cfe0a6', { top: 78, depth: 40, rx: 76 });
  const cols = P.veg.concat(P.protein.map((p) => p.col));
  for (let i = 0; i < 16; i++) {
    const x = 100 + (R() - 0.5) * 120, y = 76 + (R() - 0.5) * 18;
    s += blob(x, y, 7 + R() * 5, 4 + R() * 3, cols[i % cols.length], R, { inkW: 0.7, wob: 0.25 });
  }
  if (P.cheese) for (let i = 0; i < 4; i++) s += paint(densify([[0, 0], [7, 0], [7, 6], [0, 6]].map(([x, y]) => [x + 80 + R() * 40, y + 70 + R() * 10]), 4), '#fbf6e8', R, { inkW: 0.7, wob: 0.8 });
  return s + garnish(P, R, 100, 76, 50, 10) + citrusWedge(P, R, 158, 70);
}
function drawDip(P, R) {
  let s = plate(R, { cy: 98, ry: 30 });
  s += bowl(R, P.sauce === C.broth ? '#e9d8a6' : P.sauce, { top: 72, rx: 42, depth: 26 });
  s += line([[84, 73], [96, 70], [110, 75], [116, 72]], shade(P.sauce, -0.2), R, 1.6, 0.7);
  s += `<ellipse cx="96" cy="72" rx="4" ry="1.6" fill="#d9b23a" opacity=".7"/>`;
  for (let i = 0; i < 5; i++) {
    const x = 40 + i * 30 + (R() - 0.5) * 6, y = 106 + (i % 2) * 4;
    if (x > 75 && x < 125) continue;
    s += paint(densify([[x - 10, y + 4], [x, y - 10], [x + 10, y + 4]], 5), C.crust, R, { inkW: 0.8 });
  }
  return s + garnish(P, R, 100, 72, 24, 5);
}
function drawPlateMain(P, R) {
  const base = plate(R);
  let s = '';
  const main = P.protein[0];
  if (P.rice) s += riceMound(R, 66, 88, 22, 10);
  else if (P.ids.includes('potatoes')) for (let i = 0; i < 4; i++) s += blob(56 + (i % 2) * 18, 84 + Math.floor(i / 2) * 10, 10, 7.5, '#e9bf6e', R, { inkW: 0.8 });
  else s += chunks(R, 66, 88, 16, 8, P.veg.slice(0, 3), 5, 6.5);
  const mx = 116, my = 86;
  if (!main) s += chunks(R, mx, my, 22, 10, P.veg, 6, 8);
  else if (main.kind === 'chicken') {
    s += blob(mx, my, 22, 14, main.col, R, { wob: 0.14 }) + blob(mx + 22, my - 6, 9, 5, '#f4e6cc', R, { inkW: 0.9 });
    s += line([[mx - 10, my - 4], [mx + 6, my - 8]], shade(main.col, -0.2), R, 1.4, 0.5);
  } else if (main.kind === 'beef' || main.kind === 'pork' || main.kind === 'bacon') {
    s += paint(densify([[mx - 24, my - 10], [mx + 22, my - 12], [mx + 26, my + 8], [mx - 20, my + 12]], 8), main.col, R, { wob: 2.4 });
    for (let k = 0; k < 3; k++) s += line([[mx - 16 + k * 12, my - 8], [mx - 8 + k * 12, my + 8]], shade(main.col, -0.25), R, 2, 0.6);
  } else if (main.kind === 'fish') {
    s += paint(ellipsePts(mx, my, 28, 11, R, 0.04, 14, 0.15), main.col, R) + line([[mx - 14, my], [mx + 16, my - 2]], shade(main.col, -0.15), R, 1.2, 0.6);
  } else if (main.kind === 'prawn') {
    for (let k = 0; k < 4; k++) s += `<path d="M${mx - 20 + k * 12},${my + 4} a7 7 0 1 1 8 -8" fill="none" stroke="${main.col}" stroke-width="6" stroke-linecap="round"/><path d="M${mx - 20 + k * 12},${my + 4} a7 7 0 1 1 8 -8" fill="none" stroke="${INK}" stroke-width=".8" stroke-opacity=".6"/>`;
  } else s += chunks(R, mx, my, 20, 10, [main.col].concat(P.veg.slice(0, 1)), 6, 8);
  if (P.sauce !== C.broth && main) s += line([[mx - 18, my + 12], [mx, my + 15], [mx + 20, my + 11]], P.sauce, R, 2.6, 0.75);
  return base + zoom(s + garnish(P, R, mx, my, 20, 8) + citrusWedge(P, R, 146, 98), 1.3, 96, 89);
}
function drawSkewers(P, R) {
  let s = plate(R);
  const cols = P.protein.map((p) => p.col).concat(P.veg.filter((c) => c !== C.leaf).slice(0, 2));
  for (let k = 0; k < 2; k++) {
    const y = 80 + k * 14;
    s += line([[30, y + 6], [170, y - 6]], '#b98a55', R, 2.2, 1);
    for (let i = 0; i < 6; i++) { const x = 46 + i * 20; s += blob(x, y + 4 - i * 1.8, 9, 7, cols[(i + k) % cols.length] || C.golden, R, { inkW: 0.8 }); }
  }
  return s + garnish(P, R, 100, 86, 50, 10) + citrusWedge(P, R, 160, 104);
}
function drawEggs(P, R, skillet) {
  let s;
  if (skillet) {
    s = shadow(96, 120, 70) + line([[160, 82], [192, 66]], '#3a3029', R, 7, 1);
    s += paint(ellipsePts(96, 88, 74, 32, R, 0.01, 22), '#3d342e', R) + paint(ellipsePts(96, 86, 64, 26, R, 0.05, 18), P.sauce, R, { ink: false });
    s += friedEgg(R, 74, 84, 0.6) + friedEgg(R, 108, 80, 0.6) + friedEgg(R, 104, 98, 0.55);
    return s + garnish(P, R, 96, 86, 50, 18);
  }
  const base = plate(R);
  s = friedEgg(R, 86, 86, 0.95);
  if (P.ids.includes('eggs') && !P.ids.includes('bacon') && !P.ids.includes('sourdough-bread')) s += friedEgg(R, 118, 92, 0.8);
  if (P.ids.includes('bacon')) s += line([[108, 76], [120, 80], [134, 74], [146, 80]], '#c2533b', R, 6, 0.95);
  if (P.ids.includes('sourdough-bread') || P.ids.includes('white-bread')) s += paint(densify([[112, 86], [148, 84], [150, 106], [114, 108]], 7), C.crust, R, { wob: 2 });
  if (P.ids.includes('tomato')) s += blob(64, 98, 9, 7, C.tomato, R, { inkW: 0.8 });
  if (P.ids.includes('potatoes') || P.ids.includes('cabbage')) s += chunks(R, 118, 92, 14, 6, ['#e9bf6e', '#c9dc9b'], 4, 7);
  return base + zoom(s + garnish(P, R, 96, 90, 40, 10), 1.15, 100, 90);
}
function drawBurger(P, R) {
  let s = plate(R, { cy: 108, ry: 22, rx: 76 });
  s += paint(densify([[58, 100], [142, 100], [138, 112], [62, 112]], 9), C.bun, R);
  s += paint(densify([[54, 88], [146, 88], [148, 98], [52, 98]], 9), '#6b3c25', R, { wob: 2.4 });
  s += paint(densify([[58, 84], [142, 84], [130, 94], [100, 90], [70, 95]], 8), '#f2c23e', R, { inkW: 0.9 });
  s += line([[52, 84], [64, 80], [76, 85], [88, 80], [100, 85], [112, 80], [124, 85], [136, 80], [148, 84]], '#7fb04e', R, 5, 1);
  s += line([[60, 79], [140, 79]], C.tomato, R, 4, 0.95);
  const dome = [];
  for (let i = 0; i <= 12; i++) { const a = Math.PI + (i / 12) * Math.PI; dome.push([100 + Math.cos(a) * 46, 76 + Math.sin(a) * 34]); }
  s += paint(dome, C.bun, R, { wob: 1.6 });
  for (let i = 0; i < 9; i++) s += `<ellipse cx="${f(70 + R() * 60)}" cy="${f(52 + R() * 18)}" rx="1.8" ry="1" fill="#fbf2d8" stroke="${INK}" stroke-width=".4"/>`;
  return s;
}
function drawTaco(P, R) {
  let s = plate(R, { cy: 104, ry: 26 });
  for (let k = 0; k < 2; k++) {
    const cx = 74 + k * 52, cy = 86 + k * 6;
    const fillCols = P.protein.map((p) => p.col).concat(P.veg.slice(0, 3));
    s += chunks(R, cx, cy - 16, 26, 6, fillCols, 7, 6.5);
    const shell = [];
    for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; shell.push([cx + Math.cos(a) * 32, cy - 14 + Math.sin(a) * 30]); }
    s += paint(shell, '#efcf86', R, { wob: 1.4 });
  }
  return s + garnish(P, R, 100, 70, 40, 6) + citrusWedge(P, R, 160, 110);
}
function drawWrap(P, R) {
  let s = plate(R, { cy: 100, ry: 28 });
  const fillCols = P.protein.map((p) => p.col).concat(P.veg.slice(0, 3));
  for (let k = 0; k < 2; k++) {
    const x = 68 + k * 60, y = 86 + k * 8;
    s += paint(densify([[x - 30, y - 12], [x + 18, y - 18], [x + 22, y + 6], [x - 26, y + 14]], 8), '#f1dcae', R, { wob: 1.8 });
    s += paint(ellipsePts(x + 20, y - 6, 9, 13, R, 0.06, 12), '#f6e8c6', R);
    s += chunks(R, x + 20, y - 6, 5, 9, fillCols, 5, 4);
  }
  return s;
}
function drawSandwich(P, R, toast) {
  return plate(R) + zoom(sandwichFood(P, R, toast), 1.15, 100, 88);
}
function sandwichFood(P, R, toast) {
  let s = '';
  const fill = P.protein[0]?.col || P.veg[0] || C.yellow;
  if (toast) {
    s += paint(densify([[64, 74], [134, 70], [138, 104], [66, 108]], 8), C.crust, R, { wob: 2 });
    s += blob(100, 88, 28, 12, P.ids.includes('avocado') ? '#a6c25e' : fill, R, { wob: 0.2 });
    return s + garnish(P, R, 100, 88, 24, 8);
  }
  for (let k = 0; k < 2; k++) {
    const dx = k * 34, dy = k * 8;
    s += paint(densify([[56 + dx, 104 + dy], [110 + dx, 104 + dy], [83 + dx, 64 + dy]], 8), C.crust, R);
    s += line([[60 + dx, 98 + dy], [106 + dx, 98 + dy]], P.cheese ? '#f2c23e' : fill, R, 4, 1);
  }
  return s;
}
function drawPizza(P, R) {
  let s = shadow(100, 122, 74) + paint(ellipsePts(100, 88, 80, 36, R, 0.02, 22), '#c99a62', R);
  s += paint(ellipsePts(100, 86, 74, 32, R, 0.03, 20), C.crust, R, { ink: false });
  s += paint(ellipsePts(100, 86, 64, 26, R, 0.06, 18), C.tomato, R, { ink: false });
  for (let i = 0; i < 9; i++) s += blob(100 + (R() - 0.5) * 100, 86 + (R() - 0.5) * 36, 9, 5.5, '#fbf3dc', R, { inkW: 0.6, wob: 0.25 });
  for (let i = 0; i < 6; i++) s += blob(100 + (R() - 0.5) * 90, 86 + (R() - 0.5) * 30, 5, 3, '#4f8a39', R, { ink: false });
  s += line([[30, 86], [170, 86]], '#b07a46', R, 1.2, 0.6) + line([[62, 60], [138, 112]], '#b07a46', R, 1.2, 0.6);
  return s;
}
function drawStack(P, R, crepe) {
  let s = plate(R, { cy: 100 });
  if (crepe) {
    for (let k = 0; k < 3; k++) s += paint(densify([[60 + k * 22, 104 - k * 4], [104 + k * 22, 104 - k * 4], [82 + k * 22, 74 - k * 4]], 6), '#efc97a', R);
    return s + citrusWedge(P, R, 150, 106);
  }
  for (let k = 0; k < 4; k++) s += paint(ellipsePts(100, 100 - k * 10, 48, 14, R, 0.04, 16), k % 2 ? '#e5ad5c' : '#d99a4c', R, { inkW: 1 });
  s += paint(densify([[92, 62], [106, 62], [106, 70], [92, 70]], 4), '#fbeaa0', R, { inkW: 0.8 });
  s += line([[78, 66], [70, 82], [72, 96]], '#a8621f', R, 3, 0.7);
  const fruit = P.veg.filter((c) => [C.purple, C.berry, '#f1d36a'].includes(c));
  if (fruit.length) s += chunks(R, 120, 64, 12, 4, fruit, 4, 4);
  return s;
}
function drawPie(P, R) {
  let s = shadow(100, 122, 72);
  s += paint(ellipsePts(100, 92, 78, 32, R, 0.01, 22), '#e9dfcc', R);
  const scallop = [];
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2, k = i % 2 ? 1 : 0.93; scallop.push([100 + Math.cos(a) * 70 * k, 88 + Math.sin(a) * 27 * k]); }
  s += paint(scallop, C.pastry, R, { wob: 1 });
  s += paint(ellipsePts(100, 87, 54, 19, R, 0.04, 18), '#e9b874', R, { ink: false });
  s += paint(densify([[100, 87], [152, 80], [156, 96]], 6), P.sauce === C.broth ? (P.protein[0]?.col || '#cfa85a') : P.sauce, R);
  for (let k = 0; k < 3; k++) s += line([[80 + k * 12, 82], [86 + k * 12, 90]], '#a86c2e', R, 1.6, 0.7);
  return s;
}
function drawCake(P, R, kind) {
  let s = plate(R, { cy: 104, ry: 26 });
  const sponge = P.ids.includes('cocoa-powder') || P.ids.includes('dark-chocolate') ? '#7a4a30' : P.ids.includes('dates') ? '#8a5a35' : '#f0cf86';
  if (kind === 'pav') {
    s += blob(100, 86, 52, 22, '#fffaf0', R, { wob: 0.12, n: 16 }) + blob(100, 74, 40, 10, '#fff4e0', R, { wob: 0.2 });
    return s + chunks(R, 100, 70, 30, 6, [C.berry, C.berry, '#8fb948', '#f2c23e'], 7, 5.5);
  }
  if (kind === 'squares') {
    const coat = P.ids.includes('desiccated-coconut') ? '#7a4a30' : sponge;
    for (let k = 0; k < 3; k++) {
      const x = 62 + k * 34, y = 92 - (k % 2) * 6;
      s += paint(densify([[x - 14, y - 10], [x + 14, y - 12], [x + 15, y + 12], [x - 13, y + 13]], 6), coat, R);
      if (P.ids.includes('desiccated-coconut')) for (let i = 0; i < 10; i++) s += `<circle cx="${f(x - 12 + R() * 24)}" cy="${f(y - 10 + R() * 22)}" r=".9" fill="#fbf6ea"/>`;
    }
    return s;
  }
  // a wedge of cake with a cream layer
  s += paint(densify([[60, 106], [140, 100], [140, 78], [60, 82]], 8), sponge, R);
  s += line([[62, 94], [138, 89]], '#fbf3e0', R, 4, 1);
  s += paint(densify([[60, 82], [140, 78], [110, 66], [52, 72]], 8), shade(sponge, 0.1), R);
  s += paint(ellipsePts(96, 70, 34, 6, R, 0.2, 12), P.ids.includes('thickened-cream') || P.ids.includes('icing-sugar') ? '#fffaf0' : shade(sponge, -0.12), R, { inkW: 0.8 });
  const fruit = P.veg.filter((c) => c !== C.leaf);
  if (fruit.length) s += chunks(R, 96, 66, 22, 3, fruit, 3, 5);
  return s;
}
function drawSmalls(P, R, kind) {
  const base = plate(R);
  let s = '';
  const col = P.ids.includes('cocoa-powder') || P.ids.includes('dark-chocolate') || P.ids.includes('sweetened-condensed-milk') ? '#6b3f28' : P.ids.includes('corn') ? '#e9c25a' : C.golden;
  const spots = [[70, 82], [100, 78], [130, 84], [84, 98], [116, 99], [100, 90]];
  spots.forEach(([x, y], i) => {
    if (kind === 'muffin') {
      if (i > 2) return;
      s += paint(densify([[x - 12, y + 2], [x + 12, y + 2], [x + 9, y + 18], [x - 9, y + 18]], 5), '#e9dfcc', R, { inkW: 0.9 });
      s += blob(x, y - 2, 15, 10, C.golden, R) + chunks(R, x, y - 3, 8, 4, [C.purple], 3, 3);
    } else if (kind === 'ball') {
      s += blob(x, y, 11, 10, col, R, { wob: 0.05 }) + `<ellipse cx="${x - 4}" cy="${y - 4}" rx="3" ry="2" fill="#fff" opacity=".35"/>`;
      if (P.ids.includes('hundreds-and-thousands')) for (let k = 0; k < 5; k++) s += `<circle cx="${f(x - 7 + R() * 14)}" cy="${f(y - 6 + R() * 12)}" r="1" fill="${['#e34b6a', '#f2c23e', '#4fa0d8', '#7fb04e'][k % 4]}"/>`;
    } else if (kind === 'cookie') {
      s += blob(x, y, 15, 9, col === C.golden ? '#d7a058' : col, R, { wob: 0.1 });
      for (let k = 0; k < 3; k++) s += blob(x - 6 + R() * 12, y - 3 + R() * 6, 2, 1.4, P.ids.includes('dark-chocolate') ? '#4a2a1c' : '#c08840', R, { ink: false });
    } else {
      s += blob(x, y, 14, 9, col, R, { wob: 0.22, n: 11 });
    }
  });
  return base + zoom(s + garnish(P, R, 100, 88, 40, 10), 1.22, 100, 88);
}
function drawGlass(P, R, hot) {
  const liquid = P.ids.includes('watermelon') ? '#ef6f73' : P.ids.includes('mango') ? '#f3a632' : P.ids.includes('pineapple') ? '#f4d86a'
    : P.ids.includes('lemon') ? '#f6ec9c' : P.ids.includes('black-tea') ? (P.ids.includes('milk') || P.ids.includes('sweetened-condensed-milk') ? '#d9935a' : '#b8662f')
    : P.ids.includes('instant-coffee') ? '#7a4a2c' : P.ids.includes('dates') || P.ids.includes('banana') ? '#d9b98a' : P.ids.includes('milk') ? '#f4ead6' : '#f2c07a';
  if (hot) {
    let s = shadow(100, 128, 46);
    s += line([[136, 74], [154, 78], [152, 100], [134, 104]], INK, R, 5, 0.55) + line([[136, 74], [154, 78], [152, 100], [134, 104]], '#d98e6a', R, 3.6, 1);
    s += paint(densify([[64, 60], [136, 60], [132, 122], [68, 122]], 9), '#d98e6a', R);
    s += paint(ellipsePts(100, 60, 36, 8, R, 0.02, 16), liquid, R);
    for (let k = 0; k < 3; k++) s += line([[86 + k * 14, 50], [82 + k * 14, 40], [88 + k * 14, 30], [84 + k * 14, 20]], '#b8a796', R, 1.6, 0.6);
    return s;
  }
  let s = shadow(100, 130, 34);
  s += paint(densify([[70, 34], [70, 64], [130, 64], [130, 34]], 10).slice(0, 0).concat(densify([[72, 48], [128, 48], [124, 126], [76, 126]], 8)), liquid, R, { ink: false, alpha: 0.85 });
  for (let k = 0; k < 3; k++) s += paint(densify([[0, 0], [14, 0], [14, 12], [0, 12]].map(([x, y]) => [x + 80 + k * 13, y + 52 + (k % 2) * 8]), 5), '#ffffff', R, { inkW: 0.6, alpha: 0.45 });
  s += paint(densify([[68, 32], [132, 32], [126, 128], [74, 128]], 9), '#ffffff', R, { alpha: 0.18 });
  s += line([[118, 20], [110, 110]], '#e2574c', R, 3.4, 0.95);
  if (P.ids.includes('mint')) s += blob(86, 44, 8, 4, '#5d8f3a', R, { inkW: 0.6 }) + blob(96, 42, 7, 3.6, '#7fae4c', R, { inkW: 0.6 });
  if (P.citrus || P.ids.includes('lemon')) s += paint(ellipsePts(134, 34, 10, 10, R, 0.02, 14), P.citrus || '#f3d84f', R, { inkW: 1 });
  return s;
}
function drawDessertGlass(P, R) {
  let s = shadow(100, 130, 34);
  const layers = P.ids.includes('instant-coffee') ? ['#6b3f28', '#f5ead2', '#6b3f28', '#f5ead2'] : P.ids.includes('dark-chocolate') ? ['#5b3524', '#6b3f28', '#7a4a30'] : ['#f5ead2', '#f0cf86', '#f5ead2'];
  layers.forEach((c, i) => { s += paint(densify([[75, 60 + i * 16], [125, 60 + i * 16], [124, 76 + i * 16], [76, 76 + i * 16]], 8), c, R, { ink: false }); });
  s += paint(densify([[70, 46], [130, 46], [126, 126], [74, 126]], 9), '#ffffff', R, { alpha: 0.2 });
  s += blob(100, 56, 26, 8, '#fffaf0', R, { inkW: 0.8 });
  if (P.ids.includes('cocoa-powder') || P.ids.includes('dark-chocolate')) for (let i = 0; i < 14; i++) s += `<circle cx="${f(80 + R() * 40)}" cy="${f(52 + R() * 8)}" r=".9" fill="#5b3524"/>`;
  if (P.ids.includes('strawberries')) s += blob(110, 48, 7, 6, C.berry, R, { inkW: 0.8 });
  return s;
}

// ---------- choose the dish ----------
function classify(r) {
  const n = `${r.id} ${r.name}`.toLowerCase();
  const t = (r.tags || []).join(' ');
  const has = (re) => re.test(n);
  if (r.mealType.includes('drink') && !has(/affogato/)) return /chai|coffee(?!.*iced)|hot/.test(n) && !/iced/.test(n) ? 'mug' : 'glass';
  if (has(/affogato|mousse|mascarpone cups|tiramisu/)) return 'dessertglass';
  if (has(/burger|slider/)) return 'burger';
  if (has(/taco/)) return 'taco';
  if (has(/wrap|burrito|souvlaki|shawarma|banh mi|rice paper roll|kofta/)) return 'wrap';
  if (has(/smashed avo|toast(?!ie)/)) return 'toast';
  if (has(/toastie|sandwich|croque|sausage sizzle|fairy bread/)) return 'sandwich';
  if (has(/pizza/)) return 'pizza';
  if (has(/crepe|crêpe/)) return 'crepe';
  if (has(/pancake|okonomiyaki/)) return 'stack';
  if (has(/pavlova/)) return 'pav';
  if (has(/lamington|brownie|traybake|slice/)) return 'squares';
  if (has(/pie|quiche|tarte|empanada|turnover|bobotie|potato tortilla|frittata/)) return 'pie';
  if (has(/cake|sponge|pudding|banana bread|loaf/)) return 'cake';
  if (has(/muffin/)) return 'muffin';
  if (has(/brigadeiro|panikeke|falafel|cheese puff|cheese bread/)) return 'ball';
  if (has(/cookie|biscuit|anzac/)) return 'cookie';
  if (has(/scone|fritter|bun|popo|pol roti|wings|cauliflower bites|bravas/)) return 'smalls';
  if (has(/shakshuka|huevos/)) return 'skillet';
  if (has(/omelette|tamagoyaki|brekkie|bubble|steamed egg/)) return 'eggs';
  if (has(/soup|laksa|pho|tinola|minestrone|broth/)) return 'soup';
  if (has(/salad|slaw|fattoush|gado|larb/)) return 'salad';
  if (has(/hummus|guac|dip|sambol|relish/)) return 'dip';
  if (has(/skewer|satay|tikka|kebab/)) return 'skewers';
  if (has(/spaghetti|pasta|carbonara|mac |mac-|bolognese|pesto|aglio/)) return 'pasta';
  if (has(/noodle|pad thai|mee goreng|pancit|sapasui/)) return 'noodles';
  if (has(/curry|dhal|dal|masala|tagine|rendang|chilli con|adobo|keema|feijoada|cacciatore|stew|aloo|chana|butter chicken|jollof|rice and peas|rice & peas/)) return has(/jollof|rice.*peas/) ? 'ricebowl' : 'curry';
  if (has(/rice|bibimbap|bowl|don|nasi|risotto|paella/)) return 'ricebowl';
  if (r.mealType.includes('dessert') || r.mealType.includes('baking')) return 'cake';
  if (r.mealType.includes('breakfast') && r.ingredients.some((l) => l.item === 'eggs')) return 'eggs';
  if (has(/corn/)) return 'smalls';
  if (t.includes('soup')) return 'soup';
  return 'plate';
}

const cache = new Map();

/** The illustration for a recipe as an inline <svg> string. */
export function dishSvg(r, { cls = 'dish' } = {}) {
  const key = r.id + '|' + cls;
  if (cache.has(key)) return cache.get(key);
  const R = rng(hash(r.id));
  const P = palette(r);
  const kind = classify(r);
  const draw = {
    soup: () => drawSoup(P, R), curry: () => drawCurry(P, R), noodles: () => drawNoodles(P, R, false), pasta: () => drawNoodles(P, R, true),
    ricebowl: () => drawRiceBowl(P, R), salad: () => drawSalad(P, R), dip: () => drawDip(P, R), skewers: () => drawSkewers(P, R),
    eggs: () => drawEggs(P, R, false), skillet: () => drawEggs(P, R, true), burger: () => drawBurger(P, R), taco: () => drawTaco(P, R),
    wrap: () => drawWrap(P, R), sandwich: () => drawSandwich(P, R, false), toast: () => drawSandwich(P, R, true), pizza: () => drawPizza(P, R),
    stack: () => drawStack(P, R, false), crepe: () => drawStack(P, R, true), pie: () => drawPie(P, R), cake: () => drawCake(P, R, 'wedge'),
    squares: () => drawCake(P, R, 'squares'), pav: () => drawCake(P, R, 'pav'), muffin: () => drawSmalls(P, R, 'muffin'),
    ball: () => drawSmalls(P, R, 'ball'), cookie: () => drawSmalls(P, R, 'cookie'), smalls: () => drawSmalls(P, R, 'smalls'),
    glass: () => drawGlass(P, R, false), mug: () => drawGlass(P, R, true), dessertglass: () => drawDessertGlass(P, R), plate: () => drawPlateMain(P, R),
  }[kind] || (() => drawPlateMain(P, R));
  const svg = `<svg class="${cls}" viewBox="0 0 200 150" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">${draw()}</svg>`;
  cache.set(key, svg);
  return svg;
}

export const dishKind = classify;
