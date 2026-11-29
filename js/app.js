// Fridge Raid — screens and taps. Plain JavaScript, no build step.
import { loadData, isBanned } from './data.js';
import { load, save } from './store.js';
import { buildIndex, searchIngredients, normalise } from './search.js';
import { matchRecipes, surprise, totalMins, buildHave, scoreRecipe, skippedForSpice } from './match.js';
import { formatQty, formatMins, escapeHtml as h } from './format.js';

const DEFAULT_FILTERS = { meal: '', cuisine: '', maxTime: 0, difficulty: '', scale: '', diet: '', maxSpice: -1 };
const app = document.getElementById('app');

const state = {
  data: null,
  index: [],
  pantry: [],
  staples: [],
  filters: { ...DEFAULT_FILTERS },
  spiceLevel: 'normal',
  openCats: new Set(),
  staplesOpen: false,
  filtersOpen: false,
  navCount: 0,
};

// ---------- helpers ----------
const name = (id) => state.data.ingById.get(id)?.name || id;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`;
const chillies = (n) => (n > 0 ? `<span class="chilli" aria-label="${h(state.data.vocab.spiceRatings[n])}">${'🌶'.repeat(n)}</span>` : '');

function persist() {
  save('pantry', state.pantry);
  save('staples', state.staples);
  save('filters', state.filters);
  save('spice', state.spiceLevel);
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

// ---------- pantry actions ----------
function addToPantry(id) {
  if (!state.pantry.includes(id)) {
    state.pantry.push(id);
    persist();
  }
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

// ---------- routing ----------
function route() {
  state.navCount++;
  const hash = location.hash || '#/pantry';
  const [, view, param] = hash.split('/');
  document.querySelectorAll('.nav a').forEach((a) => {
    const on = a.dataset.view === view || (view === 'recipe' && a.dataset.view === 'meals');
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (view === 'meals') renderMeals();
  else if (view === 'recipe' && param) renderRecipe(decodeURIComponent(param));
  else renderPantry();
  window.scrollTo(0, 0);
}

// =====================================================================
// PANTRY SCREEN
// =====================================================================
function renderPantry() {
  document.title = 'Fridge Raid';
  app.innerHTML = `
    <section class="panel">
      <h1 class="page-title">What's in your kitchen?</h1>
      <div class="search-wrap">
        <label class="sr-only" for="q">Search for an ingredient to add</label>
        <input id="q" class="search-input" type="search" enterkeyhint="done" autocomplete="off"
          autocapitalize="none" spellcheck="false" placeholder="Type an ingredient, e.g. chicken">
        <ul id="suggest" class="suggest" aria-live="polite"></ul>
      </div>
    </section>
    <section class="panel" id="mine"></section>
    <section class="panel" id="quick"></section>
    <section class="panel" id="staples"></section>
    <div class="cta-bar" id="cta"></div>`;

  const q = document.getElementById('q');
  q.addEventListener('input', () => renderSuggest(q.value, 'suggest', 'add'));
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const first = document.querySelector('#suggest [data-id]');
      if (first) first.click();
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

  // In my kitchen
  const mine = document.getElementById('mine');
  if (mine) {
    const sorted = [...state.pantry].sort((a, b) => name(a).localeCompare(name(b)));
    mine.innerHTML = `
      <div class="section-head">
        <h2>In my kitchen <span class="count">${state.pantry.length}</span></h2>
        ${state.pantry.length ? `<button class="link-btn" data-action="clear-pantry">Clear all</button>` : ''}
      </div>
      ${sorted.length
        ? `<div class="chips">${sorted.map((id) => `<button class="chip chip-on" data-action="remove" data-id="${h(id)}" aria-label="Remove ${h(name(id))}">${h(name(id))}<span class="x" aria-hidden="true">×</span></button>`).join('')}</div>
           <p class="hint">Tap an item to remove it.</p>`
        : `<p class="empty">Nothing here yet. Search above, or tap items in Quick add below.</p>`}`;
  }

  // Quick add by category
  const quick = document.getElementById('quick');
  if (quick) {
    const parts = Object.entries(vocab.categories).map(([cat, label]) => {
      const items = ingredients
        .filter((i) => i.category === cat && !i.always && !state.staples.includes(i.id))
        .sort((a, b) => a.name.localeCompare(b.name));
      if (!items.length) return '';
      const picked = items.filter((i) => state.pantry.includes(i.id)).length;
      return `<details class="cat" data-cat="${cat}" ${state.openCats.has(cat) ? 'open' : ''}>
          <summary><span>${h(label)}</span>${picked ? `<span class="count">${picked}</span>` : ''}</summary>
          <div class="chips">${items.map((i) => {
            const on = state.pantry.includes(i.id);
            return `<button class="chip ${on ? 'chip-on' : ''}" data-action="toggle" data-id="${h(i.id)}" aria-pressed="${on}">${h(i.name)}</button>`;
          }).join('')}</div>
        </details>`;
    });
    quick.innerHTML = `<h2>Quick add</h2>${parts.join('')}`;
  }

  // Staples
  const staples = document.getElementById('staples');
  if (staples) {
    const pool = new Set([...ingredients.filter((i) => (i.staple || i.suggestStaple) && !i.always).map((i) => i.id), ...state.staples]);
    const list = [...pool].filter((id) => ingById.has(id)).sort((a, b) => name(a).localeCompare(name(b)));
    staples.innerHTML = `
      <details id="staples-details" ${state.staplesOpen ? 'open' : ''}>
        <summary><span>My staples</span><span class="count">${state.staples.length}</span></summary>
        <p class="hint">Things you always keep in the house. The app assumes you have these, so you don't need to add them each time. Tap to switch one on or off.</p>
        <div class="chips">${list.map((id) => {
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

  // Call to action
  const cta = document.getElementById('cta');
  if (cta) {
    const g = matchRecipes(state.data.recipes, matchCtx(), state.filters);
    const extra = g.one.length ? `, ${g.one.length} missing 1` : '';
    cta.innerHTML = `<a class="btn btn-primary btn-block" href="#/meals">See meals: ${g.now.length} ready${extra} →</a>`;
  }
}

// =====================================================================
// MEALS (RESULTS) SCREEN
// =====================================================================
function filterCount() {
  return Object.entries(state.filters).filter(([k, v]) => v !== DEFAULT_FILTERS[k]).length;
}

function select(id, label, options, value) {
  return `<label class="field"><span>${label}</span>
    <select data-filter="${id}">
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
    <button class="btn btn-quiet" data-action="reset-filters">Reset filters</button>
  </div>`;
}

function card(m) {
  const r = m.recipe;
  const need = m.missing.map((x) => {
    const opts = x.options.length ? ` <span class="muted">(or ${x.options.map((o) => h(name(o))).join(' / ')})</span>` : '';
    return `<div class="need">Need: <b>${h(name(x.item))}</b>${opts}</div>`;
  }).join('');
  const swaps = m.swaps.map((s) => `<div class="swap">↔ Use <b>${h(name(s.use))}</b> instead of ${h(name(s.item))}</div>`).join('');
  return `<a class="card" href="#/recipe/${encodeURIComponent(r.id)}">
      <div class="card-title">${h(r.name)}</div>
      <div class="card-meta">${h(r.cuisine)} · ${formatMins(totalMins(r))} · ${cap(r.difficulty)} · Serves ${r.servings} ${chillies(r.spice)}</div>
      ${need}${swaps}
    </a>`;
}

function renderMeals() {
  document.title = 'Meals · Fridge Raid';
  const g = matchRecipes(state.data.recipes, matchCtx(), state.filters);
  const fc = filterCount();
  const title = g.now.length ? `${plural(g.now.length, 'meal')} you can make now` : 'Meal ideas';
  const nothing = !g.now.length && !g.one.length && !g.few.length;

  app.innerHTML = `
    <section class="panel">
      <h1 class="page-title">${title}</h1>
      <p class="sub">${plural(state.pantry.length, 'ingredient')} in your kitchen, plus ${plural(state.staples.length, 'staple')} · <a href="#/pantry">Edit</a></p>
      <div class="row">
        <button class="btn" data-action="toggle-filters" aria-expanded="${state.filtersOpen}" aria-controls="filters">Filters${fc ? ` (${fc})` : ''}</button>
        <button class="btn btn-accent" data-action="surprise">🎲 Surprise me</button>
      </div>
      ${renderFilters()}
    </section>

    ${nothing ? `<section class="panel empty-state">
        <p class="big">🥕</p>
        <p>${state.pantry.length ? 'No matches with these filters yet.' : 'Add a few ingredients and meal ideas will show up here.'}</p>
        ${fc ? `<button class="btn" data-action="reset-filters">Reset filters</button>` : `<a class="btn btn-primary" href="#/pantry">Add ingredients</a>`}
      </section>` : ''}

    ${g.now.length ? `<section class="group"><h2>Make it now ✅</h2>${g.now.map(card).join('')}</section>` : ''}
    ${g.one.length ? `<section class="group"><h2>Missing just 1</h2>${g.one.map(card).join('')}</section>` : ''}
    ${g.few.length ? `<section class="group"><details><summary><h2>Missing 2–3 <span class="count">${g.few.length}</span></h2></summary>${g.few.map(card).join('')}</details></section>` : ''}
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
  if (!r) {
    app.innerHTML = `<section class="panel empty-state"><p>Recipe not found.</p><a class="btn" href="#/meals">Back to meals</a></section>`;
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
    ? `<div class="banner ok">✅ You can make this now${m.swaps.length ? ` (with ${plural(m.swaps.length, 'swap')})` : ''}.</div>`
    : `<div class="banner warn">Missing ${m.missing.length}: ${m.missing.map((x) => h(name(x.item))).join(', ')}</div>`;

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
      <div class="label">Spice level ${spiceLvl && spiceLvl.id !== 'normal' ? `<span class="muted">(chilli amounts adjusted)</span>` : ''}</div>
      <div class="segmented" role="group" aria-label="Spice level">
        ${vocab.spiceLevels.map((l) => `<button data-action="spice" data-level="${l.id}" aria-pressed="${l.id === state.spiceLevel}">${h(l.label)}</button>`).join('')}
      </div>
    </div>` : '';

  app.innerHTML = `
    <article class="recipe panel">
      <button class="back-btn" data-action="back">‹ Back</button>
      <h1 class="page-title">${h(r.name)}</h1>
      <p class="desc">${h(r.description || '')}</p>
      <div class="meta-chips">
        <span>${h(r.cuisine)}</span>
        <span>⏱ ${formatMins(totalMins(r))}</span>
        <span>${cap(r.difficulty)}</span>
        <span>Serves ${r.servings}</span>
        <span>${r.spice ? chillies(r.spice) + ' ' + h(vocab.spiceRatings[r.spice]) : 'Not spicy'}</span>
        ${(r.diet || []).map((d) => `<span class="diet">${h(cap(d))}</span>`).join('')}
      </div>
      <p class="times muted">Prep ${formatMins(r.prepMins)} · Cook ${formatMins(r.cookMins)}</p>
      ${status}
      ${spiceControl}
      <h2>Ingredients</h2>
      <ul class="ing-list">${lines}</ul>
      <h2>Method</h2>
      <ol class="steps">${r.steps.map((s) => `<li>${h(s)}</li>`).join('')}</ol>
    </article>`;
}

// =====================================================================
// TAPS & CHANGES (one listener for the whole app)
// =====================================================================
app.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const { action, id } = btn.dataset;
  switch (action) {
    case 'add': {
      addToPantry(id);
      const q = document.getElementById('q');
      if (q) { q.value = ''; renderSuggest('', 'suggest', 'add'); q.focus(); }
      toast(`Added ${name(id)}`);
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
    case 'add-staple': {
      if (!state.staples.includes(id)) toggleStaple(id);
      toast(`${name(id)} is now a staple`);
      refreshPantryParts();
      document.getElementById('sq')?.focus();
      break;
    }
    case 'clear-pantry':
      if (confirm('Remove everything from your kitchen list? (Your staples stay.)')) {
        state.pantry = [];
        persist();
        refreshPantryParts();
      }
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
      if (pick) location.hash = '#/recipe/' + encodeURIComponent(pick.recipe.id);
      else toast('Nothing to pick from yet. Add more ingredients or loosen the filters.');
      break;
    }
    case 'spice':
      state.spiceLevel = btn.dataset.level;
      persist();
      renderRecipe(decodeURIComponent(location.hash.split('/')[2] || ''));
      break;
    case 'back':
      if (state.navCount > 1) history.back(); else location.hash = '#/meals';
      break;
  }
});

app.addEventListener('change', (e) => {
  const sel = e.target.closest('[data-filter]');
  if (!sel) return;
  const key = sel.dataset.filter;
  if (key === 'spiceLevel') {
    state.spiceLevel = sel.value;
    persist();
    renderMeals();
    return;
  }
  state.filters[key] =['maxTime', 'maxSpice'].includes(key) ? Number(sel.value) : sel.value;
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
    app.innerHTML = `<section class="panel empty-state">
      <p class="big">😕</p>
      <p><b>Couldn't load the recipes.</b></p>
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
  window.addEventListener('hashchange', route);
  route();
}

init();
