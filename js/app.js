// Fridge Raid — screens and taps. Plain JavaScript, no build step.
import { loadData, isBanned } from './data.js';
import { load, save } from './store.js';
import { buildIndex, searchIngredients, normalise } from './search.js';
import { matchRecipes, surprise, totalMins, buildHave, scoreRecipe, skippedForSpice, matchesRule } from './match.js';
import { formatQty, formatMins, escapeHtml as h } from './format.js';
import { markTimers, startTimer, initTimers, anyRunning, formatDuration } from './timers.js';
import { icon } from './icons.js';
import { dishSvg } from './illustrate.js';

const DEFAULT_FILTERS = { meal: '', cuisine: '', maxTime: 0, difficulty: '', scale: '', diet: '', maxSpice: -1 };
const CAT_EMOJI = {
  produce: 'carrot', herb: 'leaf', meat: 'meat', seafood: 'fish', dairy: 'cheese', bakery: 'bread', grain: 'grain', canned: 'can',
  sauce: 'bottle', spice: 'shaker', baking: 'whisk', pantry: 'jar', nuts: 'nut', frozen: 'snow', drink: 'cup',
};
const MEAL_EMOJI = { breakfast: '🍳', lunch: '🥪', dinner: '🍲', snack: '🥨', side: '🥗', dessert: '🍰', baking: '🧁', drink: '🥤' };
const MEAL_ICON = { breakfast: 'sun', lunch: 'bread', dinner: 'moon', snack: 'cheese', side: 'leaf', dessert: 'cake', baking: 'whisk', drink: 'cup' };
// one-tap filters on the Cook now screen
const QUICK = [
  { id: 'speedy', icon: 'bolt', label: 'Under 30', key: 'maxTime', value: 30 },
  { id: 'veg', icon: 'leaf', label: 'Meat-free', key: 'diet', value: 'vegetarian' },
  { id: 'brekkie', icon: 'sun', label: 'Brekkie', key: 'meal', value: 'breakfast' },
  { id: 'dinner', icon: 'moon', label: 'Dinner', key: 'meal', value: 'dinner' },
  { id: 'sweet', icon: 'cake', label: 'Sweet', key: 'meal', value: 'dessert' },
  { id: 'mild', icon: 'snow', label: 'Not spicy', key: 'maxSpice', value: 0 },
];
const app = document.getElementById('app');

const state = {
  data: null,
  index: [],
  pantry: [],
  staples: [],
  filters: { ...DEFAULT_FILTERS },
  spiceLevel: 'normal',
  cook: '',
  askedName: false,
  editingName: false,
  openCats: new Set(),
  staplesOpen: false,
  filtersOpen: false,
  confirmClear: false,
  freshId: null,
  installEvent: null,
  offlineReady: false,
  servingsFor: {},   // recipe id -> servings you chose
  ticks: {},         // recipe id -> ticked ingredient positions
  cookRecipe: null,
  cookStep: 0,
  wakeOn: false,
  currentRecipe: null,
  backTo: '',
  hash: '',
  scrollFor: {},
  // All recipes tab
  rtab: 'collections',
  rq: '',
  rmeal: '',
  rsort: 'ready',
};

// ---------- helpers ----------
const name = (id) => state.data.ingById.get(id)?.name || id;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`;
const chillies = (n) => (n > 0 ? `<span class="chilli" aria-label="${h(state.data.vocab.spiceRatings[n])}">${icon('chilli').repeat(n)}</span>` : '');
const dishEmoji = (r) => r.emoji || MEAL_EMOJI[r.mealType[0]] || '🍽️';
const photoOf = (r) => (r && state.data.photos[r.id]) || null;
/** A recipe's real photo if it has one, otherwise its drawn illustration. */
function picture(r, { hero = false } = {}) {
  const p = photoOf(r);
  if (p) return `<img class="photo" src="${h(p.file)}" alt="${h(r.name)}" loading="${hero ? 'eager' : 'lazy'}" decoding="async">`;
  return dishSvg(r, hero ? { cls: 'dish dish-hero' } : undefined);
}
const possessive = (n) => (/s$/i.test(n) ? `${n}'` : `${n}'s`);
const slug = (s) => normalise(s).replace(/ /g, '-');
function tileVar(key) {
  let n = 0;
  for (const c of String(key)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return `var(--t${n % 8})`;
}

function persist() {
  save('pantry', state.pantry);
  save('staples', state.staples);
  save('filters', state.filters);
  save('spice', state.spiceLevel);
  save('cook', state.cook);
  save('askedName', state.askedName);
  save('recipesView', { rtab: state.rtab, rsort: state.rsort });
  save('servingsFor', state.servingsFor);
  save('ticks', state.ticks);
}

function matchCtx() {
  const { ingById, subs, vocab } = state.data;
  return { pantry: state.pantry, staples: state.staples, ingById, subs, vocab, spiceLevel: state.spiceLevel };
}

/** How every recipe stacks up against what you've got (for "Ready" / "1 short" badges). */
function allStatuses() {
  const { ingById, subs, vocab, recipes } = state.data;
  const have = buildHave(state.pantry, state.staples, ingById);
  const skip = skippedForSpice(state.spiceLevel, ingById, vocab);
  const pantrySet = new Set(state.pantry);
  return new Map(recipes.map((r) => [r.id, scoreRecipe(r, have, pantrySet, subs, skip)]));
}

let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function dietOk(diet, ingId) {
  const rule = state.data.vocab.dietRules[diet];
  if (!rule) return true;
  if (rule.exceptItems.includes(ingId)) return true;
  if (rule.items.includes(ingId)) return false;
  return !rule.categories.includes(state.data.ingById.get(ingId)?.category);
}

/** Which part of the day it is, for greetings and the featured pick. */
function mealMoment(d = new Date()) {
  const hr = d.getHours();
  if (hr >= 5 && hr < 11) return { meal: 'breakfast', pick: "This morning's pick", hello: 'Morning' };
  if (hr >= 11 && hr < 15) return { meal: 'lunch', pick: "Today's lunch pick", hello: 'Lunchtime' };
  if (hr >= 15 && hr < 17) return { meal: 'snack', pick: 'Arvo snack pick', hello: 'Afternoon' };
  if (hr >= 17 && hr < 22) return { meal: 'dinner', pick: "Tonight's pick", hello: 'Evening' };
  return { meal: 'dessert', pick: 'Late-night pick', hello: 'Late-night raid' };
}

function renderKitchenOf() {
  const el = document.getElementById('kitchen-of');
  if (el) el.textContent = state.cook ? `${possessive(state.cook)} kitchen` : '';
}

// ---------- pantry actions ----------
function addToPantry(id) {
  if (!state.pantry.includes(id)) { state.pantry.push(id); state.freshId = id; persist(); }
}
function removeFromPantry(id) {
  state.pantry = state.pantry.filter((x) => x !== id);
  persist();
}
function toggleStaple(id) {
  if (state.staples.includes(id)) state.staples = state.staples.filter((x) => x !== id);
  else state.staples.push(id);
  persist();
}

// ---------- routing (#kitchen, #meals, #recipes, #collection-<id>, #recipe-<id>) ----------
function viewOf(hash) {
  if (hash.startsWith('recipe-')) return 'recipe';
  if (hash.startsWith('cook-')) return 'cook';
  if (hash.startsWith('collection-')) return 'collection';
  if (hash === 'meals' || hash === 'recipes' || hash === 'credits') return hash;
  return 'kitchen';
}

function route() {
  const hash = decodeURIComponent(location.hash.slice(1)) || 'kitchen';
  const view = viewOf(hash);
  const fromHash = state.hash;
  const isDetail = (v) => v === 'recipe' || v === 'cook';
  if (fromHash && !isDetail(viewOf(fromHash))) state.scrollFor[fromHash] = window.scrollY; // remember the spot in the list
  state.hash = hash;
  if (!isDetail(view)) state.backTo = '#' + hash; // where the recipe's Back button returns to
  document.body.classList.toggle('cooking', view === 'cook');

  const tab = view === 'collection' || view === 'credits' ? 'recipes'
    : isDetail(view) ? (/#(recipes|collection-)/.test(state.backTo) ? 'recipes' : 'meals')
    : view;
  document.querySelectorAll('.nav-pill a, .top-links a').forEach((a) => {
    const on = a.dataset.view === tab;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });

  if (view === 'meals') renderMeals();
  else if (view === 'recipes') renderRecipes();
  else if (view === 'credits') renderCredits();
  else if (view === 'collection') renderCollection(hash.slice('collection-'.length));
  else if (view === 'recipe') renderRecipe(hash.slice('recipe-'.length));
  else if (view === 'cook') renderCook(hash.slice('cook-'.length));
  else renderPantry();
  updateWake();

  const cameBack = fromHash && isDetail(viewOf(fromHash)) && !isDetail(view);
  window.scrollTo(0, cameBack && state.scrollFor[hash] ? state.scrollFor[hash] : 0);
}
const recipeHref = (id) => '#recipe-' + encodeURIComponent(id);

// ---------- shared recipe card ----------
function noteLines(m) {
  if (!m) return '';
  const need = m.missing.slice(0, 2).map((x) => {
    const opts = x.options.length ? ` <span class="muted">(or ${x.options.slice(0, 2).map((o) => h(name(o))).join(' / ')})</span>` : '';
    return `<div class="pnote need">Need: <b>${h(name(x.item))}</b>${opts}</div>`;
  }).join('');
  const swaps = m.swaps.slice(0, 2).map((s) => `<div class="pnote swap">↔ ${h(name(s.use))} for ${h(name(s.item))}</div>`).join('');
  return need + swaps;
}

function pcard(r, m, { notes = false } = {}) {
  let badge = '';
  if (m && m.missing.length === 0) badge = `<span class="badge ready">${icon('check')} Ready</span>`;
  else if (m && m.missing.length === 1) badge = '<span class="badge short">1 short</span>';
  return `<a class="pcard" href="${recipeHref(r.id)}">
      <span class="ptile" style="--tile:${tileVar(r.cuisine)}">
        ${picture(r)}${badge}
        ${r.spice ? `<span class="heat" aria-label="${h(state.data.vocab.spiceRatings[r.spice])}">${icon('chilli').repeat(r.spice)}</span>` : ''}
      </span>
      <span class="pbody">
        <span class="pkicker">${h(r.cuisine)}</span>
        <span class="ptitle">${h(r.name)}</span>
        <span class="pmeta"><span>${icon('clock')} ${formatMins(totalMins(r))}</span><span>${icon('serves')} Serves ${r.servings}</span></span>
        ${notes ? noteLines(m) : ''}
      </span>
    </a>`;
}

/** A sideways-scrolling row of recipe cards with a heading and "See all", like the big recipe sites. */
function cardRow(title, href, list, statuses, n = 10) {
  if (!list.length) return '';
  const ordered = [...list].sort((a, b) => (photoOf(b) ? 1 : 0) - (photoOf(a) ? 1 : 0));
  return `<section class="row-sec">
      <div class="row-head"><h2>${h(title)}</h2>${href ? `<a href="${href}">See all ${list.length}</a>` : ''}</div>
      <div class="hscroll">${ordered.slice(0, n).map((r) => pcard(r, statuses.get(r.id))).join('')}</div>
    </section>`;
}

/** Today's featured recipe: changes daily, always one with a real photo. */
function featuredRecipe() {
  const withPhotos = state.data.recipes.filter(photoOf);
  if (!withPhotos.length) return null;
  const day = Math.floor(Date.now() / 86400000);
  return withPhotos[day % withPhotos.length];
}

// =====================================================================
// MY KITCHEN SCREEN
// =====================================================================
function nameCardHtml() {
  if (state.cook && !state.editingName) return '';
  if (!state.editingName && state.askedName) return '';
  return `<section class="card-paper name-card">
      <h2>Whose kitchen is this?</h2>
      <p class="muted" style="margin:0">Add your name and the app will feel a bit more like home. It's only kept on this device.</p>
      <form class="row" data-form="name">
        <label class="sr-only" for="cook-name">Your name</label>
        <input id="cook-name" class="text-input" maxlength="24" autocomplete="given-name" placeholder="e.g. Sam" value="${h(state.cook)}">
        <button class="btn btn-primary" type="submit">Save</button>
        <button class="btn btn-ghost" type="button" data-action="skip-name">${state.cook ? 'Cancel' : 'Skip'}</button>
      </form>
    </section>`;
}

function renderPantry() {
  document.title = 'Fridge Raid';
  const m = mealMoment();
  const who = state.cook ? `, ${h(state.cook)}` : '';
  const ask = m.meal === 'dinner' ? `What's for dinner tonight${who}?` : `${m.hello}${who}! What's in the fridge?`;
  app.innerHTML = `
    <div class="narrow">
      <div class="greeting">
        <h1>${ask}</h1>
        <p>Tell me what you've got and I'll find something good to cook.
          ${state.cook ? `<button class="link-btn" data-action="edit-name" style="min-height:auto">Not ${h(state.cook)}?</button>` : ''}</p>
      </div>
      <div class="shelf" aria-hidden="true">${['jar', 'egg', 'carrot', 'can', 'cheese', 'lemon', 'bottle'].map((n) => `<span>${icon(n)}</span>`).join('')}</div>
      <div id="name-slot">${nameCardHtml()}</div>
      <section class="card-paper">
        <div class="search-wrap">
          <label class="sr-only" for="q">Search for an ingredient to add</label>
          <input id="q" class="search-input" type="search" enterkeyhint="done" autocomplete="off"
            autocapitalize="none" spellcheck="false" placeholder="Add an ingredient, e.g. chicken">
          <ul id="suggest" class="suggest" aria-live="polite"></ul>
        </div>
      </section>
      <section class="card-paper" id="mine"></section>
      <section class="card-paper" id="quick"></section>
      <section class="card-paper" id="staples"></section>
      <section class="card-paper install-card" id="install"></section>
      <p class="footer"><a href="#credits">Recipe and photo credits</a></p>
    </div>`;

  const q = document.getElementById('q');
  q.addEventListener('input', () => renderSuggest(q.value, 'suggest', 'add'));
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.querySelector('#suggest [data-id]')?.click();
    } else if (e.key === 'Escape') {
      q.value = '';
      renderSuggest('', 'suggest', 'add');
    }
  });
  refreshPantryParts();
  renderInstallCard();
}

// ---------- "put it on your home screen" ----------
const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function renderInstallCard() {
  const el = document.getElementById('install');
  if (!el) return;
  const offline = state.offlineReady
    ? `<p class="hint">${icon('check')} Saved on this device, so it works with no internet.</p>`
    : '';
  if (isInstalled()) {
    el.innerHTML = `<h2>${icon('phone')} On your home screen</h2>${offline || '<p class="hint">Installed. Open it any time, even in flight mode.</p>'}`;
    return;
  }
  let how;
  if (state.installEvent) {
    how = `<button class="btn btn-primary" data-action="install">${icon('phone')} Add to home screen</button>`;
  } else if (isIOS()) {
    how = `<ol class="install-steps">
        <li>Open this page in <b>Safari</b>.</li>
        <li>Tap the <b>Share</b> button (the square with an arrow ⬆️).</li>
        <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
      </ol>`;
  } else {
    how = `<ol class="install-steps">
        <li>In <b>Chrome</b>, tap the <b>⋮</b> menu (top right).</li>
        <li>Tap <b>Add to home screen</b> or <b>Install app</b>.</li>
      </ol>`;
  }
  el.innerHTML = `<h2>${icon('phone')} Keep it on your phone</h2>
    <p class="hint" style="margin-top:0">Add Fridge Raid to your home screen and it opens like a normal app, even in flight mode.</p>
    ${how}${offline}`;
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // we show our own friendlier button instead
  state.installEvent = e;
  renderInstallCard();
});
window.addEventListener('appinstalled', () => {
  state.installEvent = null;
  toast('Fridge Raid is on your home screen!');
  renderInstallCard();
});

function registerOffline() {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  try {
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
      state.offlineReady = true;
      renderInstallCard();
    }).catch(() => {}); // e.g. inside the try-out link, where offline saving isn't allowed
  } catch (e) { /* not supported here */ }
}

function renderSuggest(query, listId, action) {
  const list = document.getElementById(listId);
  if (!list) return;
  if (!query.trim()) { list.innerHTML = ''; return; }
  if (isBanned(query, state.data.bannedRegexes)) {
    list.innerHTML = `<li class="suggest-banned">${icon('close')} Not in this kitchen. Eggplant is banned for good.</li>`;
    return;
  }
  const results = searchIngredients(query, state.index, 8);
  if (!results.length) {
    list.innerHTML = `<li class="suggest-empty">No match for “${h(query)}”. Try another name.</li>`;
    return;
  }
  const inSet = action === 'add-staple' ? state.staples : state.pantry;
  list.innerHTML = results
    .map(({ id, alias: matched }) => {
      // only show the alias when it explains the match (e.g. "scallion" -> Spring onion)
      const alias = matched && !normalise(name(id)).includes(normalise(query)) ? matched : null;
      const has = inSet.includes(id);
      const isStaple = action === 'add' && state.staples.includes(id);
      return `<li><button class="suggest-item" data-action="${action}" data-id="${h(id)}">
          <span class="suggest-name">${h(name(id))}</span>
          ${alias ? `<span class="suggest-alias">“${h(alias)}”</span>` : ''}
          <span class="suggest-tag">${has ? '✓ added' : isStaple ? 'staple' : '+ add'}</span>
        </button></li>`;
    })
    .join('');
}

function refreshPantryParts() {
  const { ingredients, vocab, ingById } = state.data;

  const mine = document.getElementById('mine');
  if (mine) {
    const sorted = [...state.pantry].sort((a, b) => name(a).localeCompare(name(b)));
    mine.innerHTML = `
      <div class="section-head">
        <h2>On the bench <span class="count">${state.pantry.length}</span></h2>
        ${state.pantry.length ? `<button class="link-btn danger" data-action="clear-pantry">${state.confirmClear ? 'Tap again to clear' : 'Clear all'}</button>` : ''}
      </div>
      ${sorted.length
        ? `<div class="chips">${sorted.map((id) => `<button class="chip chip-on ${id === state.freshId ? 'fresh' : ''}" data-action="remove" data-id="${h(id)}" aria-label="Remove ${h(name(id))}">${h(name(id))}<span class="x" aria-hidden="true">×</span></button>`).join('')}</div>
           <p class="hint">Tap something to put it away.</p>`
        : `<p class="empty">The bench is empty. Search above, or open a shelf below and tap what you've got.</p>`}`;
  }

  const quick = document.getElementById('quick');
  if (quick) {
    const parts = Object.entries(vocab.categories).map(([cat, label]) => {
      const items = ingredients
        .filter((i) => i.category === cat && !i.always && !state.staples.includes(i.id))
        .sort((a, b) => a.name.localeCompare(b.name));
      if (!items.length) return '';
      const picked = items.filter((i) => state.pantry.includes(i.id)).length;
      return `<details class="cat" data-cat="${cat}" ${state.openCats.has(cat) ? 'open' : ''}>
          <summary><span class="cat-emoji" style="--tile:${tileVar(cat)}" aria-hidden="true">${icon(CAT_EMOJI[cat] || 'jar')}</span><span>${h(label)}</span>${picked ? `<span class="count">${picked}</span>` : ''}</summary>
          <div class="chips">${items.map((i) => {
            const on = state.pantry.includes(i.id);
            return `<button class="chip ${on ? 'chip-on' : ''} ${i.id === state.freshId ? 'fresh' : ''}" data-action="toggle" data-id="${h(i.id)}" aria-pressed="${on}">${h(i.name)}</button>`;
          }).join('')}</div>
        </details>`;
    });
    quick.innerHTML = `<h2>Raid the shelves</h2>${parts.join('')}`;
  }

  const staples = document.getElementById('staples');
  if (staples) {
    const pool = new Set([...ingredients.filter((i) => (i.staple || i.suggestStaple) && !i.always).map((i) => i.id), ...state.staples]);
    const list = [...pool].filter((id) => ingById.has(id)).sort((a, b) => name(a).localeCompare(name(b)));
    staples.innerHTML = `
      <details id="staples-details" ${state.staplesOpen ? 'open' : ''}>
        <summary><span>${icon('shaker')} Always in the cupboard</span><span class="count">${state.staples.length}</span></summary>
        <p class="hint">Your staples. I'll assume you always have these, so you don't need to add them each time. Tap to switch one on or off.</p>
        <div class="chips" style="margin-top:10px">${list.map((id) => {
          const on = state.staples.includes(id);
          return `<button class="chip ${on ? 'chip-on' : ''}" data-action="staple-toggle" data-id="${h(id)}" aria-pressed="${on}">${h(name(id))}</button>`;
        }).join('')}</div>
        <div class="search-wrap small">
          <label class="sr-only" for="sq">Add another staple</label>
          <input id="sq" class="search-input" type="search" autocomplete="off" autocapitalize="none" placeholder="Add another staple…">
          <ul id="ssuggest" class="suggest"></ul>
        </div>
      </details>`;
    const sq = document.getElementById('sq');
    sq.addEventListener('input', () => renderSuggest(sq.value, 'ssuggest', 'add-staple'));
    sq.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); document.querySelector('#ssuggest [data-id]')?.click(); }
    });
  }

  // a quiet link under your ingredients (instead of a big floating button)
  const g = matchRecipes(state.data.recipes, matchCtx(), state.filters);
  if (mine && state.pantry.length) {
    const text = g.now.length ? `${plural(g.now.length, 'idea')} ready to cook`
      : g.one.length ? `${plural(g.one.length, 'idea')} just one item short` : 'See meal ideas';
    mine.insertAdjacentHTML('beforeend', `<a class="ideas-link" href="#meals">${text} ${icon('next')}</a>`);
  }
  state.freshId = null;
}

// =====================================================================
// COOK NOW (RESULTS) SCREEN
// =====================================================================
function filterCount() {
  return Object.entries(state.filters).filter(([k, v]) => v !== DEFAULT_FILTERS[k]).length;
}

function select(id, label, options, value) {
  return `<label class="field"><span>${label}</span>
    <select id="f-${id}" data-filter="${id}">
      ${options.map(([v, t]) => `<option value="${h(v)}" ${String(v) === String(value) ? 'selected' : ''}>${h(t)}</option>`).join('')}
    </select></label>`;
}

function renderFilters() {
  const { vocab, recipes } = state.data;
  const f = state.filters;
  const cuisinesWithRecipes = vocab.cuisines.filter((c) => recipes.some((r) => r.cuisine === c));
  return `<div id="filters" class="filters" ${state.filtersOpen ? '' : 'hidden'}>
    ${select('meal', 'Meal', [['', 'Any meal'], ...vocab.mealTypes.map((m) => [m, cap(m)])], f.meal)}
    ${select('cuisine', 'Cuisine', [['', 'Any cuisine'], ...cuisinesWithRecipes.map((c) => [c, c])], f.cuisine)}
    ${select('maxTime', 'Total time', [[0, 'Any time'], [15, 'Up to 15 min'], [30, 'Up to 30 min'], [45, 'Up to 45 min'], [60, 'Up to 1 hour'], [120, 'Up to 2 hours']], f.maxTime)}
    ${select('difficulty', 'Difficulty', [['', 'Any'], ...vocab.difficulties.map((d) => [d, cap(d)])], f.difficulty)}
    ${select('scale', 'Serves', [['', 'Any number'], ...vocab.scales.map((s) => [s.id, s.label])], f.scale)}
    ${select('diet', 'Diet', [['', 'No preference'], ...vocab.diets.map((d) => [d, cap(d)])], f.diet)}
    ${select('maxSpice', 'Spice', [[-1, 'Any heat'], [0, 'Not spicy'], [1, 'Mild at most'], [2, 'Medium at most']], f.maxSpice)}
    ${select('spiceLevel', 'My chilli level', vocab.spiceLevels.map((l) => [l.id, l.label]), state.spiceLevel)}
    <button class="btn btn-ghost" data-action="reset-filters">Reset filters</button>
  </div>`;
}

function pickCard(m, label) {
  const r = m.recipe;
  return `<a class="pick" href="${recipeHref(r.id)}">
      <span class="pick-label">${h(label)}</span>
      <span class="ptile" style="--tile:${tileVar(r.cuisine)}">${picture(r)}
        ${r.spice ? `<span class="heat">${icon('chilli').repeat(r.spice)}</span>` : ''}</span>
      <span class="pbody">
        <span class="pick-title">${h(r.name)}</span>
        <span class="pick-desc">${h(r.description || '')}</span>
        <span class="pmeta"><span>${icon('clock')} ${formatMins(totalMins(r))}</span><span>${icon('serves')} Serves ${r.servings}</span><span>${h(r.cuisine)}</span></span>
        ${noteLines(m)}
      </span>
    </a>`;
}

function renderMeals() {
  document.title = 'Cook now · Fridge Raid';
  const g = matchRecipes(state.data.recipes, matchCtx(), state.filters);
  const fc = filterCount();
  const moment = mealMoment();
  const nothing = !g.now.length && !g.one.length && !g.few.length;

  // Featured pick: the best "make it now" that suits this time of day (unless a meal filter is on)
  let pick = null;
  let rest = g.now;
  if (g.now.length > 1) {
    // prefer a dish that suits the time of day and has a real photo
    const fits = (m) => !state.filters.meal && m.recipe.mealType.includes(moment.meal);
    pick = g.now.find((m) => fits(m) && photoOf(m.recipe)) || g.now.find((m) => photoOf(m.recipe)) || g.now.find(fits) || g.now[0];
    rest = g.now.filter((m) => m !== pick);
  }

  const title = g.now.length
    ? `You could cook ${plural(g.now.length, 'thing')} right now`
    : g.one.length ? "So close! You're one item short on these" : 'Meal ideas';
  const quick = QUICK.map((q) => {
    const on = state.filters[q.key] === q.value;
    return `<button class="qtile" data-action="quick" data-q="${q.id}" aria-pressed="${on}"><span class="qi" style="--tile:${tileVar(q.id)}" aria-hidden="true">${icon(q.icon)}</span>${h(q.label)}</button>`;
  }).join('');

  app.innerHTML = `
    <div class="greeting">
      <h1>${title}</h1>
      <p>Using ${plural(state.pantry.length, 'thing')} on the bench and ${plural(state.staples.length, 'staple')} · <a href="#kitchen">Edit</a></p>
    </div>
    <div class="quick-row" role="group" aria-label="Quick filters">
      <button class="qtile" data-action="surprise"><span class="qi" style="--tile:var(--t5)" aria-hidden="true">${icon('dice')}</span>Surprise</button>
      ${quick}
      <button class="qtile" data-action="toggle-filters" aria-expanded="${state.filtersOpen}" aria-controls="filters"><span class="qi" style="--tile:var(--t7)" aria-hidden="true">${icon('sliders')}</span>${fc ? `Filters (${fc})` : 'More filters'}</button>
    </div>
    ${state.filtersOpen ? `<section class="card-paper">${renderFilters()}</section>` : renderFilters()}

    ${nothing ? `<section class="card-paper empty-state">
        <p class="big">${icon('carrot')}</p>
        <p class="hand">${state.pantry.length ? 'Nothing matches those filters yet.' : 'Pop a few things on the bench and ideas will appear here.'}</p>
        ${fc ? `<button class="btn" data-action="reset-filters">Reset filters</button>` : `<a class="btn btn-primary" href="#kitchen">Add ingredients</a>`}
      </section>` : ''}

    ${pick ? pickCard(pick, moment.pick) : ''}
    ${rest.length ? `<section class="group"><div class="group-title"><h2>${icon('check')} Ready to cook</h2><span class="hand">you've got everything</span></div><div class="pgrid">${rest.map((m) => pcard(m.recipe, m, { notes: true })).join('')}</div></section>` : ''}
    ${g.one.length ? `<section class="group"><div class="group-title"><h2>${icon('cart')} Just one thing short</h2><span class="hand">grab it on the way home</span></div><div class="pgrid">${g.one.map((m) => pcard(m.recipe, m, { notes: true })).join('')}</div></section>` : ''}
    ${g.few.length ? `<section class="group"><details><summary><div class="group-title" style="margin:0"><h2>${icon('basket')} A few things short</h2><span class="count">${g.few.length}</span></div></summary><div class="pgrid" style="margin-top:12px">${g.few.map((m) => pcard(m.recipe, m, { notes: true })).join('')}</div></details></section>` : ''}
    <p class="footer"><a href="#recipes">Browse all ${state.data.recipes.length} recipes →</a></p>
  `;
}

// =====================================================================
// ALL RECIPES SCREEN (collections + every recipe)
// =====================================================================
function collectionRecipes(id) {
  const { recipes, collections } = state.data;
  if (id.startsWith('cuisine-')) {
    const c = state.data.vocab.cuisines.find((x) => 'cuisine-' + slug(x) === id);
    return c ? { info: { id, name: `${c} kitchen`, emoji: dishEmoji(recipes.find((r) => r.cuisine === c) || { mealType: ['dinner'] }), blurb: `Every ${c} recipe in the tin.` }, list: recipes.filter((r) => r.cuisine === c) } : null;
  }
  const info = collections.find((c) => c.id === id);
  return info ? { info, list: recipes.filter((r) => matchesRule(r, info.rule)) } : null;
}

/** Three different-looking dishes for a collection's cover, spread through the list. */
function coverTiles(all, seed, used) {
  const withPhotos = all.filter(photoOf);
  const list = withPhotos.length >= 3 ? withPhotos : all;
  let start = 0;
  for (const ch of seed) start = (start * 7 + ch.charCodeAt(0)) % list.length;
  const out = [];
  const seen = new Set();
  for (let pass = 0; pass < 2 && out.length < 3; pass++) {
    for (let i = 0; i < list.length && out.length < 3; i++) {
      const r = list[(start + i * 5) % list.length];
      const e = dishEmoji(r);
      if (seen.has(e) || (pass === 0 && used.has(e))) continue;
      seen.add(e);
      out.push(r);
    }
  }
  out.forEach((r) => used.add(dishEmoji(r)));
  while (out.length < 3) out.push(null);
  return out;
}

function sortRecipes(list, statuses) {
  const by = {
    az: (a, b) => a.name.localeCompare(b.name),
    quick: (a, b) => totalMins(a) - totalMins(b) || a.name.localeCompare(b.name),
    cuisine: (a, b) => a.cuisine.localeCompare(b.cuisine) || a.name.localeCompare(b.name),
    ready: (a, b) => statuses.get(a.id).missing.length - statuses.get(b.id).missing.length || a.name.localeCompare(b.name),
  }[state.rsort] || ((a, b) => a.name.localeCompare(b.name));
  return [...list].sort(by);
}

function searchRecipes(q) {
  const words = normalise(q).split(' ').filter(Boolean);
  const { recipes, ingById } = state.data;
  return recipes.filter((r) => {
    const hay = normalise([r.name, r.cuisine, r.description, ...(r.tags || []), ...r.mealType,
      ...r.ingredients.map((l) => ingById.get(l.item)?.name || '')].join(' '));
    return words.every((w) => hay.includes(w));
  });
}

function renderRecipes() {
  document.title = 'All recipes · Fridge Raid';
  const { recipes } = state.data;
  const cuisineCount = new Set(recipes.map((r) => r.cuisine)).size;
  app.innerHTML = `
    <div class="greeting">
      <h1>Recipes</h1>
      <p>${recipes.length} recipes from ${cuisineCount} cuisines · <a href="#credits">Credits</a></p>
    </div>
    <div class="search-wrap" style="margin-top:12px">
      <label class="sr-only" for="rq">Search recipes</label>
      <input id="rq" class="search-input" type="search" autocomplete="off" spellcheck="false"
        placeholder="Search recipes, cuisines or ingredients" value="${h(state.rq)}">
    </div>
    <div class="seg" role="group" aria-label="Show">
      <button data-action="rtab" data-tab="collections" aria-pressed="${state.rtab === 'collections'}">Explore</button>
      <button data-action="rtab" data-tab="all" aria-pressed="${state.rtab === 'all'}">All recipes A–Z</button>
    </div>
    <div id="rbody"></div>`;
  const rq = document.getElementById('rq');
  rq.addEventListener('input', () => { state.rq = rq.value; renderRecipesBody(); });
  renderRecipesBody();
}

function sortBar(count) {
  return `<div class="toolbar">
      <span class="result-count">${plural(count, 'recipe')}</span>
      <label class="sr-only" for="rsort">Sort recipes</label>
      <select id="rsort" class="sort-select" data-rsort>
        ${[['ready', 'Ready to cook first'], ['az', 'A to Z'], ['quick', 'Quickest first'], ['cuisine', 'By cuisine']]
          .map(([v, t]) => `<option value="${v}" ${state.rsort === v ? 'selected' : ''}>${t}</option>`).join('')}
      </select>
    </div>`;
}

function renderRecipesBody() {
  const body = document.getElementById('rbody');
  if (!body) return;
  const { recipes, collections, vocab } = state.data;
  const statuses = allStatuses();

  // Searching: show matches straight away, whichever tab is open
  if (state.rq.trim()) {
    const found = sortRecipes(searchRecipes(state.rq), statuses);
    body.innerHTML = found.length
      ? `${sortBar(found.length)}<div class="pgrid">${found.map((r) => pcard(r, statuses.get(r.id))).join('')}</div>`
      : `<section class="card-paper empty-state" style="margin-top:14px"><p class="big">${icon('search')}</p><p class="hand">No recipes match “${h(state.rq)}” yet.</p></section>`;
    return;
  }

  if (state.rtab === 'collections') {
    // Explore: featured recipe, category pills, then rows of cards per chapter (like the big recipe sites)
    const feat = featuredRecipe();
    const hero = feat ? `<a class="hero-card" href="${recipeHref(feat.id)}">
        ${picture(feat, { hero: true })}
        <span class="hero-text">
          <span class="hero-kicker">Recipe of the day</span>
          <span class="hero-title">${h(feat.name)}</span>
          <span class="hero-meta">${h(feat.cuisine)} · ${formatMins(totalMins(feat))} · Serves ${feat.servings}</span>
        </span>
      </a>` : '';
    const pills = collections.map((c) => `<a class="pill" href="#collection-${c.id}">${icon(c.icon || 'bowl')} ${h(c.name)}</a>`).join('');
    const rows = collections.map((c) => cardRow(c.name, `#collection-${c.id}`, recipes.filter((r) => matchesRule(r, c.rule)), statuses)).filter(Boolean);
    const cuisines = vocab.cuisines.map((c) => {
      const list = recipes.filter((r) => r.cuisine === c);
      if (!list.length) return '';
      return `<a class="cuisine-tile" href="#collection-cuisine-${slug(c)}">
          <span class="ct-emoji" aria-hidden="true">${picture(list.find(photoOf) || list[0])}</span>
          <div class="ct-name">${h(c)}</div><div class="ct-count">${plural(list.length, 'recipe')}</div>
        </a>`;
    }).join('');
    body.innerHTML = `
      ${hero}
      <div class="pill-row" role="list">${pills}</div>
      ${rows.slice(0, 3).join('')}
      <section class="row-sec"><div class="row-head"><h2>Cuisines of the world</h2></div><div class="hscroll">${cuisines}</div></section>
      ${rows.slice(3).join('')}`;
    return;
  }

  // Every recipe
  const list = sortRecipes(state.rmeal ? recipes.filter((r) => r.mealType.includes(state.rmeal)) : recipes, statuses);
  const chips = [['', 'All'], ...vocab.mealTypes.map((m) => [m, `${icon(MEAL_ICON[m] || 'bowl')} ${cap(m)}`])]
    .map(([v, t]) => `<button class="chip ${state.rmeal === v ? 'chip-on' : ''}" data-action="rmeal" data-meal="${v}" aria-pressed="${state.rmeal === v}">${t}</button>`).join('');
  body.innerHTML = `
    <div class="chip-scroll" role="group" aria-label="Meal type" style="margin-top:12px">${chips}</div>
    ${sortBar(list.length)}
    <div class="pgrid">${list.map((r) => pcard(r, statuses.get(r.id))).join('')}</div>`;
}

function renderCollection(id) {
  const found = collectionRecipes(id);
  if (!found) {
    app.innerHTML = `<section class="card-paper empty-state"><p class="hand">I can't find that collection.</p><a class="btn" href="#recipes">Back to all recipes</a></section>`;
    return;
  }
  const { info, list } = found;
  document.title = `${info.name} · Fridge Raid`;
  const statuses = allStatuses();
  const sorted = sortRecipes(list, statuses);
  const ready = list.filter((r) => statuses.get(r.id).missing.length === 0).length;
  app.innerHTML = `
    <a class="back-btn" href="#recipes">‹ All recipes</a>
    <header class="coll-hero">
      <div class="big-emoji" style="--tile:${tileVar(info.id)}" aria-hidden="true">${icon(info.icon || 'globe')}</div>
      <h1 class="page-title">${h(info.name)}</h1>
      <p class="sub">${h(info.blurb || '')}<br>${plural(list.length, 'recipe')}${ready ? ` · <b>${ready} ready to cook</b>` : ''}</p>
    </header>
    ${sortBar(list.length)}
    <div class="pgrid">${sorted.map((r) => pcard(r, statuses.get(r.id))).join('')}</div>`;
}

// =====================================================================
// RECIPE SCREEN
// =====================================================================
function heatFactor(ing) {
  const lvl = state.data.vocab.spiceLevels.find((l) => l.id === state.spiceLevel) || { pure: 1, base: 1 };
  return ing.heat ? lvl[ing.heat] : 1;
}

const servingsOf = (r) => state.servingsFor[r.id] || r.servings;
/** Like a real cookbook: each recipe's page number is its place in the A–Z index (starting after a few front pages). */
let pageIndex = null;
function pageNumber(r) {
  if (!pageIndex) pageIndex = new Map([...state.data.recipes].sort((a, b) => a.name.localeCompare(b.name)).map((x, i) => [x.id, i + 9]));
  return pageIndex.get(r.id) || '';
}
const ticksOf = (id) => new Set(state.ticks[id] || []);

/** Everything the ingredient list and cook mode need to know about a recipe right now. */
function recipeInfo(r) {
  const { ingById, subs, vocab } = state.data;
  const have = buildHave(state.pantry, state.staples, ingById);
  const skip = skippedForSpice(state.spiceLevel, ingById, vocab);
  const m = scoreRecipe(r, have, new Set(state.pantry), subs, skip);
  return { m, have, scale: servingsOf(r) / r.servings };
}

/** The ingredient rows, scaled for servings and spice, with tick-off and have/missing marks. */
function ingredientLines(r, info, { compact = false } = {}) {
  const { ingById } = state.data;
  const { m, have, scale } = info;
  const swapFor = new Map(m.swaps.map((s) => [s.item, s.use]));
  const missFor = new Map(m.missing.map((x) => [x.item, x.options]));
  const ticks = ticksOf(r.id);
  return r.ingredients.map((l, i) => {
    const ing = ingById.get(l.item) || {};
    const factor = heatFactor(ing);
    let amt = formatQty(l.qty != null ? l.qty * factor * scale : l.qty, l.unit);
    let leaveOut = false;
    if (ing.heat && factor === 0) { amt = 'leave out'; leaveOut = true; }
    else if (ing.heat && l.qty == null && factor !== 1) amt = factor < 1 ? 'a little less' : 'a bit extra';

    let icon = '✓', cls = 'have', extra = '';
    if (leaveOut) { icon = '–'; cls = 'opt'; }
    else if (l.optional && !have.has(l.item)) { icon = '○'; cls = 'opt'; }
    else if (swapFor.has(l.item)) {
      icon = '↔'; cls = 'swap';
      extra = `<div class="subline">Use <b>${h(name(swapFor.get(l.item)))}</b> instead. You have it.</div>`;
    } else if (missFor.has(l.item)) {
      icon = '✗'; cls = 'miss';
      const opts = missFor.get(l.item);
      extra = `<div class="subline">You don't have this.${opts.length ? ` Could also use: ${opts.map((o) => h(name(o))).join(', ')}.` : ''}</div>`;
    }
    if (compact) extra = '';
    const dietFlags = l.optional && !compact ? (r.diet || []).filter((d) => !dietOk(d, l.item)).map((d) => `<span class="flag">skip for ${h(d)}</span>`).join('') : '';
    const ticked = ticks.has(i);
    return `<li class="ing ${cls} ${leaveOut ? 'struck' : ''} ${ticked ? 'ticked' : ''}">
        <button type="button" class="ing-row" data-action="tick" data-i="${i}" aria-pressed="${ticked}">
          <span class="ing-icon" aria-hidden="true">${icon}</span>
          <span class="ing-amt">${h(amt)}</span>
          <span class="ing-name">${h(ing.name || l.item)}${l.note ? ` <span class="muted">(${h(l.note)})</span>` : ''}${l.optional ? ' <em class="muted">optional</em>' : ''}${dietFlags}${extra}</span>
          <span class="ing-tick" aria-hidden="true">${ticked ? '✔' : ''}</span>
        </button>
      </li>`;
  }).join('');
}

function stepHtml(r, s, i) {
  return markTimers(h(s), `Step ${i + 1} · ${r.name}`);
}

function renderRecipe(id) {
  const r = state.data.recipeById.get(id);
  state.currentRecipe = id;
  if (!r) {
    app.innerHTML = `<section class="card-paper empty-state"><p class="hand">Hmm, I can't find that recipe.</p><a class="btn" href="#recipes">Browse all recipes</a></section>`;
    return;
  }
  document.title = `${r.name} · Fridge Raid`;
  const { ingById, vocab } = state.data;
  const info = recipeInfo(r);
  const { m, scale } = info;
  const hasHeat = r.ingredients.some((l) => ingById.get(l.item)?.heat);
  const spiceLvl = vocab.spiceLevels.find((l) => l.id === state.spiceLevel);
  const serves = servingsOf(r);
  const tickCount = ticksOf(r.id).size;

  const status = m.missing.length === 0
    ? `<div class="banner ok">${icon('check')} You've got everything${m.swaps.length ? ` (with ${plural(m.swaps.length, 'swap')})` : ''}. Let's cook!</div>`
    : `<div class="banner warn">${icon('cart')} Still need ${m.missing.length}: ${m.missing.map((x) => h(name(x.item))).join(', ')}</div>`;

  const spiceControl = hasHeat ? `
    <div class="spice-control">
      <div class="label">${icon('chilli')} How hot? ${spiceLvl && spiceLvl.id !== 'normal' ? `<span class="muted">(chilli amounts adjusted)</span>` : ''}</div>
      <div class="segmented" role="group" aria-label="Spice level">
        ${vocab.spiceLevels.map((l) => `<button data-action="spice" data-level="${l.id}" aria-pressed="${l.id === state.spiceLevel}">${h(l.label)}</button>`).join('')}
      </div>
    </div>` : '';

  const scaler = `
    <div class="scaler">
      <span class="scaler-label">${icon('serves')} Making for</span>
      <div class="stepper" role="group" aria-label="Servings">
        <button type="button" data-action="serves" data-d="-1" aria-label="Fewer servings" ${serves <= 1 ? 'disabled' : ''}>−</button>
        <output aria-live="polite"><b>${serves}</b> ${serves === 1 ? 'serve' : 'serves'}</output>
        <button type="button" data-action="serves" data-d="1" aria-label="More servings" ${serves >= 60 ? 'disabled' : ''}>+</button>
      </div>
      ${scale !== 1 ? `<button type="button" class="link-btn" data-action="serves-reset">Reset to ${r.servings}</button>` : ''}
    </div>`;

  // "You might also like": the same kind of dish first (desserts with desserts), then same cuisine; prefer photos
  const statuses = allStatuses();
  const sameKind = (x) => x.mealType.filter((t) => r.mealType.includes(t)).length / Math.max(x.mealType.length, r.mealType.length);
  const related = state.data.recipes
    .filter((x) => x.id !== r.id && sameKind(x) > 0)
    .map((x) => ({ x, score: sameKind(x) * 2 + (x.cuisine === r.cuisine ? 1 : 0) + (photoOf(x) ? 0.3 : 0) }))
    .sort((a, b) => b.score - a.score || a.x.name.localeCompare(b.x.name))
    .slice(0, 8)
    .map((o) => o.x);

  app.innerHTML = `
    <article class="recipe site-recipe">
      <nav class="crumbs" aria-label="Breadcrumb">
        <button class="crumb-back" data-action="back" aria-label="Back">${icon('back')}</button>
        <a href="#recipes">Recipes</a><span aria-hidden="true">/</span>
        <a href="#collection-cuisine-${slug(r.cuisine)}">${h(r.cuisine)}</a>
      </nav>
      <header class="r-head">
        <h1>${h(r.name)}</h1>
        <p class="desc">${h(r.description || '')}</p>
        <div class="r-facts">
          <span>${icon('clock')}<b>Prep</b> ${formatMins(r.prepMins)}</span>
          <span>${icon('pot')}<b>Cook</b> ${formatMins(r.cookMins)}</span>
          <span>${icon('serves')}<b>Serves</b> ${serves}</span>
          <span>${icon('chef')}<b>Level</b> ${cap(r.difficulty)}</span>
          ${r.spice ? `<span>${icon('chilli')}<b>Heat</b> ${h(vocab.spiceRatings[r.spice])}</span>` : ''}
        </div>
        ${(r.diet || []).length ? `<div class="tagline">${(r.diet || []).map((d) => `<span class="diet">${h(cap(d))}</span>`).join('')}</div>` : ''}
      </header>
      <figure class="r-photo">
        ${picture(r, { hero: true })}
        <figcaption>${photoCredit(r)}</figcaption>
      </figure>
      <div class="r-actions">
        <a class="btn btn-primary start-cook" href="#cook-${encodeURIComponent(r.id)}">${icon('chef')} Start cooking</a>
        <a class="btn btn-ghost" href="#method-${encodeURIComponent(r.id)}" data-action="jump-method">Jump to method</a>
      </div>
      ${status}
      <div class="recipe-layout">
        <aside class="r-ingredients">
          <h2>Ingredients</h2>
          ${scaler}
          ${spiceControl}
          <p class="hint" style="margin:4px 0 6px">Tick ingredients off as you get them out.
            ${tickCount ? `<button class="link-btn" data-action="untick" style="min-height:auto">Untick all</button>` : ''}</p>
          <ul class="ing-list">${ingredientLines(r, info)}</ul>
        </aside>
        <section class="r-method" id="method">
          <h2>Method</h2>
          ${scale !== 1 ? `<p class="hint" style="margin-top:0">Amounts written in the steps are for the original ${r.servings} serves. Use the ingredient list for your ${serves}.</p>` : ''}
          <ol class="steps">${r.steps.map((s, i) => `<li><h3>Step ${i + 1}</h3><span>${stepHtml(r, s, i)}</span></li>`).join('')}</ol>
          ${r.tip ? `<aside class="tip"><b>Recipe tip</b>${h(r.tip)}</aside>` : ''}
        </section>
      </div>
      ${sourceCredit(r)}
      ${related.length ? `<section class="row-sec related"><div class="row-head"><h2>You might also like</h2></div><div class="hscroll">${related.map((x) => pcard(x, statuses.get(x.id))).join('')}</div></section>` : ''}
    </article>`;
}

// ---------- credits (required by the recipe and photo licences) ----------
const link = (url, text) => `<a href="${h(url)}" target="_blank" rel="noopener">${h(text)}</a>`;

function photoCredit(r) {
  const p = photoOf(r);
  if (!p) return '';
  const who = p.author ? p.author.slice(0, 80) : 'Unknown photographer';
  return `<p class="photo-credit">Photo: ${h(who)}, ${p.licenceUrl ? link(p.licenceUrl, p.licence) : h(p.licence)}, via ${link(p.source, 'Wikimedia Commons')}</p>`;
}

function sourceCredit(r) {
  const s = r.source;
  if (!s) return '';
  return `<footer class="source-credit">
      <p>Recipe adapted from “${link(s.url, s.title)}”, ${h(s.site)}, by ${h(s.authors || 'its contributors')}, licensed ${h(s.licence || '')}.</p>
      <p>Changes: converted to metric and Australian ingredient names, with amounts scaled or filled in where needed${s.extra ? `. ${h(s.extra)}` : '.'}</p>
    </footer>`;
}

function renderCredits() {
  document.title = 'Credits · Fridge Raid';
  const { recipes, photos } = state.data;
  const sourced = recipes.filter((r) => r.source).sort((a, b) => a.name.localeCompare(b.name));
  const photoList = recipes.filter((r) => photos[r.id]).sort((a, b) => a.name.localeCompare(b.name));
  app.innerHTML = `
    <a class="back-btn" href="#recipes">‹ Recipe book</a>
    <section class="card-paper" style="margin-top:12px">
      <h1 class="page-title">Credits</h1>
      <p class="sub">Recipes marked below are adapted from the
        ${link('https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents', 'Wikibooks Cookbook')}, written by its volunteer contributors and shared under
        ${link('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0')}. The adapted recipe text in this app is shared under the same licence.
        Photos come from ${link('https://commons.wikimedia.org/', 'Wikimedia Commons')}, each under the licence shown.</p>
      <h2>Recipes (${sourced.length})</h2>
      <ul class="credits-list">${sourced.map((r) => `<li><b>${h(r.name)}</b>: adapted from ${link(r.source.url, r.source.title)} (${h(r.source.licence || '')})</li>`).join('')}</ul>
      <h2 style="margin-top:20px">Photos (${photoList.length})</h2>
      <ul class="credits-list">${photoList.map((r) => { const p = photos[r.id]; return `<li><b>${h(r.name)}</b>: ${h((p.author || 'Unknown').slice(0, 80))}, ${p.licenceUrl ? link(p.licenceUrl, p.licence) : h(p.licence)}, ${link(p.source, p.title)}</li>`; }).join('')}</ul>
    </section>`;
}

// =====================================================================
// COOK MODE (one big step at a time, screen stays on)
// =====================================================================
function renderCook(id) {
  const r = state.data.recipeById.get(id);
  if (!r) { location.hash = '#recipes'; return; }
  state.currentRecipe = id;
  if (state.cookRecipe !== id) { state.cookRecipe = id; state.cookStep = 0; }
  document.title = `Cooking: ${r.name} · Fridge Raid`;
  const total = r.steps.length;
  const i = Math.min(state.cookStep, total);
  const finished = i >= total;
  const info = recipeInfo(r);
  const bars = r.steps.map((_, n) => `<span class="${n < i ? 'done' : n === i ? 'now' : ''}"></span>`).join('');

  const body = finished
    ? `<div class="cook-step cook-finish">
         <div class="finish-emoji" aria-hidden="true">${picture(r)}</div>
         <p class="cook-text">All done${state.cook ? `, ${h(state.cook)}` : ''}! Time to eat.</p>
         ${r.tip ? `<aside class="tip"><b>Cook's tip</b>${h(r.tip)}</aside>` : ''}
       </div>`
    : `<div class="cook-step">
         <div class="cook-num">Step ${i + 1}</div>
         <p class="cook-text">${stepHtml(r, r.steps[i], i)}</p>
       </div>`;

  app.innerHTML = `
    <section class="cook" aria-label="Cook mode">
      <header class="cook-head">
        <button class="back-btn" data-action="cook-exit">${icon('close')} Exit</button>
        <span class="cook-title">${h(r.name)}</span>
        <span class="cook-count">${finished ? 'Finished' : `${i + 1} / ${total}`}</span>
      </header>
      <div class="cook-bars" aria-hidden="true">${bars}</div>
      ${body}
      <details class="cook-ings">
        <summary>${icon('basket')} Ingredients for ${servingsOf(r)} <span class="muted">(tap to tick off)</span></summary>
        <ul class="ing-list">${ingredientLines(r, info, { compact: true })}</ul>
      </details>
      <p class="wake-note" id="wake-note">${state.wakeOn ? `${icon('sun')} Your screen will stay on while you cook.` : ''}</p>
      <footer class="cook-foot">
        <button class="btn cook-prev" data-action="cook-prev" ${i === 0 ? 'disabled' : ''}>‹ Back</button>
        ${finished
          ? `<button class="btn btn-primary cook-next" data-action="cook-exit">Done ✓</button>`
          : `<button class="btn btn-primary cook-next" data-action="cook-next">${i === total - 1 ? 'Finish' : 'Next step ›'}</button>`}
      </footer>
    </section>`;

  // swipe left/right to change step
  const el = app.querySelector('.cook');
  let x0 = null, y0 = null;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) cookMove(dx < 0 ? 1 : -1);
  });
}

function cookMove(d) {
  const r = state.data.recipeById.get(state.cookRecipe);
  if (!r) return;
  state.cookStep = Math.max(0, Math.min(r.steps.length, state.cookStep + d));
  renderCook(r.id);
  window.scrollTo(0, 0);
}

// ---------- keep the screen awake ----------
let wakeLock = null;
async function updateWake() {
  const want = viewOf(state.hash) === 'cook' || anyRunning();
  if (!('wakeLock' in navigator)) { state.wakeOn = false; return; }
  try {
    if (want && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; state.wakeOn = false; });
      state.wakeOn = true;
    } else if (!want && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
      state.wakeOn = false;
    }
  } catch (e) { state.wakeOn = false; }
  const note = document.getElementById('wake-note');
  if (note) note.innerHTML = state.wakeOn ? `${icon('sun')} Your screen will stay on while you cook.` : '';
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') updateWake(); });

// =====================================================================
// SURPRISE (dice button and tile)
// =====================================================================
function rollTheDice() {
  const fab = document.getElementById('fab');
  fab?.classList.remove('rolling');
  void fab?.offsetWidth; // restart the spin animation
  fab?.classList.add('rolling');
  let pick = surprise(matchRecipes(state.data.recipes, matchCtx(), state.filters))?.recipe;
  if (!pick) {
    const all = state.data.recipes;
    pick = all[Math.floor(Math.random() * all.length)];
    toast("Nothing's ready yet, so here's a random idea!");
  }
  setTimeout(() => { location.hash = recipeHref(pick.id); }, 350);
}

// =====================================================================
// TAPS & CHANGES (one listener for the whole app)
// =====================================================================
let clearTimer;
app.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const { action, id } = btn.dataset;
  switch (action) {
    case 'add': {
      addToPantry(id);
      const q = document.getElementById('q');
      if (q) { q.value = ''; renderSuggest('', 'suggest', 'add'); q.focus(); }
      refreshPantryParts(); // the new chip pops in, no need for a pop-up message
      break;
    }
    case 'remove':
      removeFromPantry(id);
      refreshPantryParts();
      break;
    case 'toggle':
      if (state.pantry.includes(id)) removeFromPantry(id); else addToPantry(id);
      refreshPantryParts();
      break;
    case 'staple-toggle':
      toggleStaple(id);
      refreshPantryParts();
      break;
    case 'add-staple':
      if (!state.staples.includes(id)) toggleStaple(id);
      refreshPantryParts();
      document.getElementById('sq')?.focus();
      break;
    case 'clear-pantry':
      // two taps instead of a pop-up box (pop-ups don't work everywhere)
      if (state.confirmClear) {
        state.pantry = [];
        state.confirmClear = false;
        persist();
        toast('Bench cleared');
      } else {
        state.confirmClear = true;
        clearTimeout(clearTimer);
        clearTimer = setTimeout(() => { state.confirmClear = false; refreshPantryParts(); }, 3000);
      }
      refreshPantryParts();
      break;
    case 'edit-name':
      state.editingName = true;
      document.getElementById('name-slot').innerHTML = nameCardHtml();
      document.getElementById('cook-name')?.focus();
      break;
    case 'skip-name':
      state.askedName = true;
      state.editingName = false;
      persist();
      document.getElementById('name-slot').innerHTML = '';
      break;
    case 'quick': {
      const q = QUICK.find((x) => x.id === btn.dataset.q);
      state.filters[q.key] = state.filters[q.key] === q.value ? DEFAULT_FILTERS[q.key] : q.value;
      persist();
      renderMeals();
      break;
    }
    case 'toggle-filters':
      state.filtersOpen = !state.filtersOpen;
      renderMeals();
      break;
    case 'reset-filters':
      state.filters = { ...DEFAULT_FILTERS };
      persist();
      renderMeals();
      break;
    case 'surprise':
      rollTheDice();
      break;
    case 'timer': {
      const secs = Number(btn.dataset.secs);
      startTimer(secs, btn.dataset.label || 'Timer');
      toast(`⏱ ${formatDuration(secs)} timer started`);
      updateWake();
      break;
    }
    case 'serves': {
      const r = state.data.recipeById.get(state.currentRecipe);
      const now = servingsOf(r);
      const step = now >= 12 ? 2 : 1;
      const next = Math.max(1, Math.min(60, now + Number(btn.dataset.d) * step));
      if (next === r.servings) delete state.servingsFor[r.id]; else state.servingsFor[r.id] = next;
      persist();
      renderRecipe(r.id);
      break;
    }
    case 'serves-reset':
      delete state.servingsFor[state.currentRecipe];
      persist();
      renderRecipe(state.currentRecipe);
      break;
    case 'tick': {
      const rid = state.currentRecipe;
      const set = ticksOf(rid);
      const i = Number(btn.dataset.i);
      if (set.has(i)) set.delete(i); else set.add(i);
      if (set.size) state.ticks[rid] = [...set]; else delete state.ticks[rid];
      persist();
      // update just this row so the page doesn't jump
      const li = btn.closest('.ing');
      li.classList.toggle('ticked', set.has(i));
      btn.setAttribute('aria-pressed', String(set.has(i)));
      btn.querySelector('.ing-tick').textContent = set.has(i) ? '✔' : '';
      break;
    }
    case 'untick':
      delete state.ticks[state.currentRecipe];
      persist();
      renderRecipe(state.currentRecipe);
      break;
    case 'jump-method':
      e.preventDefault();
      document.getElementById('method')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      break;
    case 'cook-next':
      cookMove(1);
      break;
    case 'cook-prev':
      cookMove(-1);
      break;
    case 'cook-exit':
      location.hash = recipeHref(state.cookRecipe || state.currentRecipe);
      break;
    case 'install':
      if (state.installEvent) {
        state.installEvent.prompt();
        state.installEvent.userChoice?.finally(() => { state.installEvent = null; renderInstallCard(); });
      }
      break;
    case 'rtab':
      state.rtab = btn.dataset.tab;
      persist();
      document.querySelectorAll('[data-action="rtab"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === state.rtab)));
      renderRecipesBody();
      break;
    case 'rmeal':
      state.rmeal = btn.dataset.meal;
      renderRecipesBody();
      break;
    case 'spice':
      state.spiceLevel = btn.dataset.level;
      persist();
      renderRecipe(state.currentRecipe);
      break;
    case 'back':
      // Go straight to the screen you came from. (history.back() doesn't work inside
      // every frame — e.g. the try-out link — so we remember the screen ourselves.)
      location.hash = state.backTo || '#meals';
      break;
  }
});

app.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form="name"]');
  if (!form) return;
  e.preventDefault();
  const v = document.getElementById('cook-name').value.trim().slice(0, 24);
  state.cook = v;
  state.askedName = true;
  state.editingName = false;
  persist();
  renderKitchenOf();
  renderPantry();
  if (v) toast(`Welcome to your kitchen, ${v}!`);
});

app.addEventListener('change', (e) => {
  if (e.target.matches('[data-rsort]')) {
    state.rsort = e.target.value;
    persist();
    if (viewOf(state.hash) === 'collection') renderCollection(state.hash.slice('collection-'.length));
    else renderRecipesBody();
    return;
  }
  const sel = e.target.closest('[data-filter]');
  if (!sel) return;
  const key = sel.dataset.filter;
  if (key === 'spiceLevel') {
    state.spiceLevel = sel.value;
  } else {
    state.filters[key] = ['maxTime', 'maxSpice'].includes(key) ? Number(sel.value) : sel.value;
  }
  persist();
  renderMeals();
});

// <details> open/closed memory (the toggle event doesn't bubble, so listen in capture phase)
app.addEventListener('toggle', (e) => {
  const d = e.target;
  if (d.dataset && d.dataset.cat) {
    if (d.open) state.openCats.add(d.dataset.cat); else state.openCats.delete(d.dataset.cat);
  } else if (d.id === 'staples-details') {
    state.staplesOpen = d.open;
  }
}, true);

// =====================================================================
// START
// =====================================================================
async function init() {
  try {
    state.data = await loadData();
  } catch (err) {
    const fileMode = location.protocol === 'file:';
    app.innerHTML = `<section class="card-paper empty-state">
      <p class="big">${icon('info')}</p>
      <p><b>I couldn't load the recipes.</b></p>
      <p>${fileMode
        ? 'It looks like the page was opened straight from the folder. Start the app by double-clicking <b>Start Fridge Raid.cmd</b> instead.'
        : h(err.message)}</p></section>`;
    return;
  }
  const { ingById, ingredients } = state.data;
  state.index = buildIndex(ingredients);
  state.pantry = load('pantry', []).filter((id) => ingById.has(id));
  const savedStaples = load('staples', null);
  state.staples = Array.isArray(savedStaples)
    ? savedStaples.filter((id) => ingById.has(id))
    : ingredients.filter((i) => i.staple && !i.always).map((i) => i.id);
  state.filters = { ...DEFAULT_FILTERS, ...load('filters', {}) };
  state.spiceLevel = load('spice', 'normal');
  state.cook = String(load('cook', '') || '');
  state.askedName = !!load('askedName', false);
  const rv = load('recipesView', {});
  if (rv && ['collections', 'all'].includes(rv.rtab)) state.rtab = rv.rtab;
  if (rv && ['ready', 'az', 'quick', 'cuisine'].includes(rv.rsort)) state.rsort = rv.rsort;
  // old-style links (#/meals) from the first version still work
  if (location.hash.startsWith('#/')) {
    const [, v, p] = location.hash.split('/');
    history.replaceState(null, '', v === 'recipe' && p ? recipeHref(decodeURIComponent(p)) : v === 'meals' ? '#meals' : '#kitchen');
  }
  document.getElementById('fab')?.addEventListener('click', rollTheDice);
  state.servingsFor = load('servingsFor', {}) || {};
  state.ticks = load('ticks', {}) || {};
  initTimers(document.getElementById('timers'), {
    changed: () => updateWake(),
    done: (t) => toast(`⏰ Time's up: ${t.label}`),
  });
  // arrow keys / Escape in cook mode on a PC
  document.addEventListener('keydown', (e) => {
    if (viewOf(state.hash) !== 'cook' || e.target.closest?.('input, select, textarea')) return;
    if (e.key === 'ArrowRight') cookMove(1);
    else if (e.key === 'ArrowLeft') cookMove(-1);
    else if (e.key === 'Escape') location.hash = recipeHref(state.cookRecipe);
  });
  // header search (shown on wider screens): jump to the recipes page with the search filled in
  document.getElementById('top-search')?.addEventListener('submit', (e) => {
    e.preventDefault();
    state.rq = document.getElementById('top-q').value;
    if (location.hash === '#recipes') renderRecipes(); else location.hash = '#recipes';
  });
  registerOffline();
  renderKitchenOf();
  window.addEventListener('hashchange', route);
  route();
}

init();
