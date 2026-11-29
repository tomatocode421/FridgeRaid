// Fridge Raid — screens and taps. Plain JavaScript, no build step.
import { loadData, isBanned } from './data.js';
import { load, save } from './store.js';
import { buildIndex, searchIngredients, normalise } from './search.js';
import { matchRecipes, surprise, totalMins, buildHave, scoreRecipe, skippedForSpice } from './match.js';
import { formatQty, formatMins, escapeHtml as h } from './format.js';

const DEFAULT_FILTERS = { meal: '', cuisine: '', maxTime: 0, difficulty: '', scale: '', diet: '', maxSpice: -1 };
const CAT_EMOJI = {
  produce: '🥕', herb: '🌿', meat: '🥩', seafood: '🐟', dairy: '🧀', bakery: '🍞', grain: '🍚', canned: '🥫',
  sauce: '🍶', spice: '🧂', baking: '🧁', pantry: '🍯', nuts: '🥜', frozen: '🧊', drink: '☕',
};
const MEAL_EMOJI = { breakfast: '🍳', lunch: '🥪', dinner: '🍲', snack: '🥨', side: '🥗', dessert: '🍰', baking: '🧁', drink: '🥤' };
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
  currentRecipe: null,
  backTo: '',
  view: '',
  scrollFor: {},
  navCount: 0,
};

// ---------- helpers ----------
const name = (id) => state.data.ingById.get(id)?.name || id;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`;
const chillies = (n) => (n > 0 ? `<span class="chilli" aria-label="${h(state.data.vocab.spiceRatings[n])}">${'🌶️'.repeat(n)}</span>` : '');
const dishEmoji = (r) => r.emoji || MEAL_EMOJI[r.mealType[0]] || '🍽️';
const possessive = (n) => (/s$/i.test(n) ? `${n}'` : `${n}'s`);

function persist() {
  save('pantry', state.pantry);
  save('staples', state.staples);
  save('filters', state.filters);
  save('spice', state.spiceLevel);
  save('cook', state.cook);
  save('askedName', state.askedName);
}

function matchCtx() {
  const { ingById, subs, vocab } = state.data;
  return { pantry: state.pantry, staples: state.staples, ingById, subs, vocab, spiceLevel: state.spiceLevel };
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

/** Which part of the day it is, for greetings and "Tonight's pick". */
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
  if (!state.pantry.includes(id)) { state.pantry.push(id); persist(); }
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

// ---------- routing (#kitchen, #meals, #recipe-<id>) ----------
function route() {
  state.navCount++;
  const hash = decodeURIComponent(location.hash.slice(1)) || 'kitchen';
  const view = hash.startsWith('recipe-') ? 'recipe' : hash === 'meals' ? 'meals' : 'kitchen';
  document.querySelectorAll('.nav a').forEach((a) => {
    const on = a.dataset.view === view || (view === 'recipe' && a.dataset.view === 'meals');
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const from = state.view;
  if (from && from !== 'recipe') state.scrollFor[from] = window.scrollY; // remember where you were in the list
  state.view = view;
  if (view !== 'recipe') state.backTo = '#' + hash; // where the recipe's Back button returns to
  if (view === 'meals') renderMeals();
  else if (view === 'recipe') renderRecipe(hash.slice('recipe-'.length));
  else renderPantry();
  // coming back from a recipe: return to the same spot in the list; otherwise start at the top
  window.scrollTo(0, from === 'recipe' && state.scrollFor[view] ? state.scrollFor[view] : 0);
}
const recipeHref = (id) => '#recipe-' + encodeURIComponent(id);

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
    <div class="greeting">
      <h1>${ask}</h1>
      <p>Tell me what you've got and I'll find something good to cook.
        ${state.cook ? `<button class="link-btn" data-action="edit-name" style="min-height:auto">Not ${h(state.cook)}?</button>` : ''}</p>
    </div>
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
    <p class="footer"><span class="hand">Cooked up in Brisbane.</span><br>No eggplant was harmed (or used) in this app.</p>
    <div class="cta-bar" id="cta"></div>`;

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
}

function renderSuggest(query, listId, action) {
  const list = document.getElementById(listId);
  if (!list) return;
  if (!query.trim()) { list.innerHTML = ''; return; }
  if (isBanned(query, state.data.bannedRegexes)) {
    list.innerHTML = `<li class="suggest-banned">🚫 Not in this kitchen. Eggplant is banned for good.</li>`;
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
        ? `<div class="chips">${sorted.map((id) => `<button class="chip chip-on" data-action="remove" data-id="${h(id)}" aria-label="Remove ${h(name(id))}">${h(name(id))}<span class="x" aria-hidden="true">×</span></button>`).join('')}</div>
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
          <summary><span class="cat-emoji" aria-hidden="true">${CAT_EMOJI[cat] || '•'}</span><span>${h(label)}</span>${picked ? `<span class="count">${picked}</span>` : ''}</summary>
          <div class="chips">${items.map((i) => {
            const on = state.pantry.includes(i.id);
            return `<button class="chip ${on ? 'chip-on' : ''}" data-action="toggle" data-id="${h(i.id)}" aria-pressed="${on}">${h(i.name)}</button>`;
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
        <summary><span>Always in the cupboard</span><span class="count">${state.staples.length}</span></summary>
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

  const cta = document.getElementById('cta');
  if (cta) {
    const g = matchRecipes(state.data.recipes, matchCtx(), state.filters);
    const text = g.now.length
      ? `Let's cook: ${plural(g.now.length, 'idea')} ready`
      : g.one.length ? `See ideas: ${g.one.length} just 1 item short` : 'See meal ideas';
    cta.innerHTML = `<a class="btn btn-primary btn-block" href="#meals">${text} →</a>`;
  }
}

// =====================================================================
// WHAT TO COOK (RESULTS) SCREEN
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

function noteLines(m) {
  const need = m.missing.map((x) => {
    const opts = x.options.length ? ` <span class="muted">(or ${x.options.map((o) => h(name(o))).join(' / ')})</span>` : '';
    return `<div class="rcard-note need">Need: <b>${h(name(x.item))}</b>${opts}</div>`;
  }).join('');
  const swaps = m.swaps.map((s) => `<div class="rcard-note swap">↔ Use <b>${h(name(s.use))}</b> instead of ${h(name(s.item))}</div>`).join('');
  return need + swaps;
}

function card(m) {
  const r = m.recipe;
  return `<a class="rcard" href="${recipeHref(r.id)}">
      <span class="plate" aria-hidden="true">${dishEmoji(r)}</span>
      <span class="rcard-body">
        <span class="rcard-title">${h(r.name)}</span>
        <div class="rcard-meta">${h(r.cuisine)} · ${formatMins(totalMins(r))} · ${cap(r.difficulty)} · Serves ${r.servings} ${chillies(r.spice)}</div>
        ${noteLines(m)}
      </span>
    </a>`;
}

function pickCard(m, label) {
  const r = m.recipe;
  return `<a class="pick" href="${recipeHref(r.id)}">
      <span class="pick-label">${h(label)}</span>
      <span class="plate" aria-hidden="true">${dishEmoji(r)}</span>
      <div class="pick-title">${h(r.name)}</div>
      <div class="pick-desc">${h(r.description || '')}</div>
      <div class="rcard-meta">${h(r.cuisine)} · ${formatMins(totalMins(r))} · Serves ${r.servings} ${chillies(r.spice)}</div>
      ${noteLines(m)}
    </a>`;
}

function renderMeals() {
  document.title = 'What to cook · Fridge Raid';
  const g = matchRecipes(state.data.recipes, matchCtx(), state.filters);
  const fc = filterCount();
  const moment = mealMoment();
  const nothing = !g.now.length && !g.one.length && !g.few.length;

  // Featured pick: the best "make it now" that suits this time of day (unless a meal filter is on)
  let pick = null;
  let rest = g.now;
  if (g.now.length > 1) {
    pick = (!state.filters.meal && g.now.find((m) => m.recipe.mealType.includes(moment.meal))) || g.now[0];
    rest = g.now.filter((m) => m !== pick);
  }

  const title = g.now.length
    ? `You could cook ${plural(g.now.length, 'thing')} right now`
    : g.one.length ? "So close! You're one item short on these" : 'Meal ideas';

  app.innerHTML = `
    <section class="card-paper">
      <h1 class="page-title">${title}</h1>
      <p class="sub">Using ${plural(state.pantry.length, 'thing')} on the bench and ${plural(state.staples.length, 'staple')} · <a href="#kitchen">Edit</a></p>
      <div class="row">
        <button class="btn" data-action="toggle-filters" aria-expanded="${state.filtersOpen}" aria-controls="filters">⚙️ Filters${fc ? ` (${fc})` : ''}</button>
        <button class="btn btn-primary" data-action="surprise">🎲 Surprise me</button>
      </div>
      ${renderFilters()}
    </section>

    ${nothing ? `<section class="card-paper empty-state">
        <p class="big">🥕</p>
        <p class="hand">${state.pantry.length ? 'Nothing matches those filters yet.' : 'Pop a few things on the bench and ideas will appear here.'}</p>
        ${fc ? `<button class="btn" data-action="reset-filters">Reset filters</button>` : `<a class="btn btn-primary" href="#kitchen">Add ingredients</a>`}
      </section>` : ''}

    ${pick ? `<section class="group">${pickCard(pick, moment.pick)}</section>` : ''}
    ${rest.length ? `<section class="group"><div class="group-title"><h2>Ready to cook</h2><span class="hand">you've got everything</span></div><div class="cards">${rest.map(card).join('')}</div></section>` : ''}
    ${g.one.length ? `<section class="group"><div class="group-title"><h2>Just one thing short</h2><span class="hand">grab it on the way home</span></div><div class="cards">${g.one.map(card).join('')}</div></section>` : ''}
    ${g.few.length ? `<section class="group"><details><summary><div class="group-title" style="margin:0"><h2>A few things short</h2><span class="count">${g.few.length}</span></div></summary><div class="cards" style="margin-top:10px">${g.few.map(card).join('')}</div></details></section>` : ''}
  `;
}

// =====================================================================
// RECIPE SCREEN
// =====================================================================
function heatFactor(ing) {
  const lvl = state.data.vocab.spiceLevels.find((l) => l.id === state.spiceLevel) || { pure: 1, base: 1 };
  return ing.heat ? lvl[ing.heat] : 1;
}

function renderRecipe(id) {
  const r = state.data.recipeById.get(id);
  state.currentRecipe = id;
  if (!r) {
    app.innerHTML = `<section class="card-paper empty-state"><p class="hand">Hmm, I can't find that recipe.</p><a class="btn" href="#meals">Back to ideas</a></section>`;
    return;
  }
  document.title = `${r.name} · Fridge Raid`;
  const { ingById, subs, vocab } = state.data;
  const have = buildHave(state.pantry, state.staples, ingById);
  const skip = skippedForSpice(state.spiceLevel, ingById, vocab);
  const m = scoreRecipe(r, have, new Set(state.pantry), subs, skip);
  const swapFor = new Map(m.swaps.map((s) => [s.item, s.use]));
  const missFor = new Map(m.missing.map((x) => [x.item, x.options]));
  const hasHeat = r.ingredients.some((l) => ingById.get(l.item)?.heat);
  const spiceLvl = vocab.spiceLevels.find((l) => l.id === state.spiceLevel);

  const status = m.missing.length === 0
    ? `<div class="banner ok">✅ You've got everything${m.swaps.length ? ` (with ${plural(m.swaps.length, 'swap')})` : ''}. Let's cook!</div>`
    : `<div class="banner warn">Still need ${m.missing.length}: ${m.missing.map((x) => h(name(x.item))).join(', ')}</div>`;

  const lines = r.ingredients.map((l) => {
    const ing = ingById.get(l.item) || {};
    const factor = heatFactor(ing);
    let amt = formatQty(l.qty != null ? l.qty * factor : l.qty, l.unit);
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
    const dietFlags = l.optional ? (r.diet || []).filter((d) => !dietOk(d, l.item)).map((d) => `<span class="flag">skip for ${h(d)}</span>`).join('') : '';
    return `<li class="ing ${cls} ${leaveOut ? 'struck' : ''}">
        <span class="ing-icon" aria-hidden="true">${icon}</span>
        <span class="ing-amt">${h(amt)}</span>
        <span class="ing-name">${h(ing.name || l.item)}${l.note ? ` <span class="muted">(${h(l.note)})</span>` : ''}${l.optional ? ' <em class="muted">optional</em>' : ''}${dietFlags}${extra}</span>
      </li>`;
  }).join('');

  const spiceControl = hasHeat ? `
    <div class="spice-control">
      <div class="label">How hot? ${spiceLvl && spiceLvl.id !== 'normal' ? `<span class="muted">(chilli amounts adjusted)</span>` : ''}</div>
      <div class="segmented" role="group" aria-label="Spice level">
        ${vocab.spiceLevels.map((l) => `<button data-action="spice" data-level="${l.id}" aria-pressed="${l.id === state.spiceLevel}">${h(l.label)}</button>`).join('')}
      </div>
    </div>` : '';

  app.innerHTML = `
    <article class="recipe card-paper">
      <button class="back-btn" data-action="back">‹ Back</button>
      <header class="recipe-hero">
        <span class="plate" aria-hidden="true">${dishEmoji(r)}</span>
        <h1>${h(r.name)}</h1>
        <p class="desc">${h(r.description || '')}</p>
      </header>
      <div class="facts">
        <div><span class="k">Serves</span><span class="v">${r.servings}</span></div>
        <div><span class="k">Prep</span><span class="v">${formatMins(r.prepMins)}</span></div>
        <div><span class="k">Cook</span><span class="v">${formatMins(r.cookMins)}</span></div>
        <div><span class="k">Level</span><span class="v">${cap(r.difficulty)}</span></div>
      </div>
      <div class="tagline">
        <span>${h(r.cuisine)}</span>
        <span>${r.spice ? chillies(r.spice) + ' ' + h(vocab.spiceRatings[r.spice]) : 'Not spicy'}</span>
        ${(r.diet || []).map((d) => `<span class="diet">${h(cap(d))}</span>`).join('')}
      </div>
      ${status}
      <div class="recipe-layout">
        <div>
          <h2>You'll need</h2>
          ${spiceControl}
          <ul class="ing-list">${lines}</ul>
        </div>
        <div>
          <h2>How to make it</h2>
          <ol class="steps">${r.steps.map((s) => `<li><span>${h(s)}</span></li>`).join('')}</ol>
          ${r.tip ? `<aside class="tip"><b>Cook's tip</b>${h(r.tip)}</aside>` : ''}
          <p class="sign-off">Enjoy${state.cook ? `, ${h(state.cook)}` : ''}! ♥</p>
        </div>
      </div>
    </article>`;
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
      toast(`${name(id)} is on the bench`);
      refreshPantryParts();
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
      toast(`${name(id)} is now a staple`);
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
    case 'toggle-filters':
      state.filtersOpen = !state.filtersOpen;
      renderMeals();
      break;
    case 'reset-filters':
      state.filters = { ...DEFAULT_FILTERS };
      persist();
      renderMeals();
      break;
    case 'surprise': {
      const pick = surprise(matchRecipes(state.data.recipes, matchCtx(), state.filters));
      if (pick) location.hash = recipeHref(pick.recipe.id);
      else toast('Nothing to pick from yet. Add more ingredients or loosen the filters.');
      break;
    }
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
      <p class="big">😕</p>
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
  // old-style links (#/meals) from the first version still work
  if (location.hash.startsWith('#/')) {
    const [, v, p] = location.hash.split('/');
    history.replaceState(null, '', v === 'recipe' && p ? recipeHref(decodeURIComponent(p)) : v === 'meals' ? '#meals' : '#kitchen');
  }
  renderKitchenOf();
  window.addEventListener('hashchange', route);
  route();
}

init();
