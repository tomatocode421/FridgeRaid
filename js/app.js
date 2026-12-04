// Fridge Raid — screens and taps. Plain JavaScript, no build step.
import { loadData, isBanned } from './data.js';
import { load, save } from './store.js';
import { buildIndex, searchIngredients, normalise } from './search.js';
import { matchRecipes, surprise, totalMins, buildHave, scoreRecipe, skippedForSpice, matchesRule } from './match.js';
import { formatQty, formatMins, escapeHtml as h } from './format.js';
import { markTimers, startTimer, initTimers, anyRunning, formatDuration } from './timers.js';
import { icon } from './icons.js';
import { dishSvg } from './illustrate.js';
import { nutritionFor } from './nutrition.js';
import { chefArt } from './art.js';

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
  openAisle: null,   // which aisle tile is open on My kitchen
  aisleAnim: false,
  staplesOpen: false,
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
  saved: [],         // recipe ids you've hearted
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
  if (p) return `<img class="photo" src="${h(p.file)}" alt="${h(r.name)}" data-rid="${h(r.id)}" ${hero ? 'data-hero="1" fetchpriority="high"' : ''} loading="${hero ? 'eager' : 'lazy'}" decoding="async">`;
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
  save('saved', state.saved);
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
  if (hash === 'welcome') return 'welcome';
  if (hash === 'meals' || hash === 'recipes' || hash === 'credits' || hash === 'saved') return hash;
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
  document.body.classList.toggle('rd-mode', view === 'recipe');
  document.body.classList.toggle('onboard', view === 'welcome');
  document.body.dataset.view = view === 'collection' || view === 'credits' ? 'recipes' : view;

  const tab = view === 'collection' || view === 'credits' ? 'recipes'
    : isDetail(view) ? (/#(recipes|collection-)/.test(state.backTo) ? 'recipes' : state.backTo === '#saved' ? 'saved' : 'meals')
    : view;
  document.querySelectorAll('.nav-pill a').forEach((a) => {
    const on = a.dataset.view === tab;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  moveNavInk();

  const cameBack = fromHash && isDetail(viewOf(fromHash)) && !isDetail(view);
  const draw = () => {
    if (view === 'meals') renderMeals();
    else if (view === 'recipes') renderRecipes();
    else if (view === 'credits') renderCredits();
    else if (view === 'saved') renderSaved();
    else if (view === 'collection') renderCollection(hash.slice('collection-'.length));
    else if (view === 'recipe') renderRecipe(hash.slice('recipe-'.length));
    else if (view === 'cook') renderCook(hash.slice('cook-'.length));
    else if (view === 'welcome') renderWelcome();
    else renderPantry();
    window.scrollTo({ top: cameBack && state.scrollFor[hash] ? state.scrollFor[hash] : 0, behavior: 'instant' });
    document.body.classList.remove('hide-top');
    afterRender();
  };
  // A smooth cross-fade between screens (skipped on the very first screen and for reduced motion)
  if (fromHash && fromHash !== hash && !reduceMotion()) {
    if (document.startViewTransition) document.startViewTransition(draw);
    else { draw(); app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter'); }
  } else draw();
  updateWake();
}

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Little touches after any screen is drawn: fade in cached photos, show the Start cooking bar only when needed. */
function afterRender() {
  markLoadedPhotos();
  wireCarousels();
  const cta = app.querySelector('.sticky-cta');
  const anchor = app.querySelector('.r-actions');
  if (stickyObserver) { stickyObserver.disconnect(); stickyObserver = null; }
  if (cta && anchor && 'IntersectionObserver' in window) {
    stickyObserver = new IntersectionObserver(([e]) => {
      // show once the main Start cooking button has scrolled up out of view
      cta.classList.toggle('show', !e.isIntersecting && e.boundingClientRect.top < 0);
    });
    stickyObserver.observe(anchor);
  } else if (cta) cta.classList.add('show');
}
let stickyObserver = null;
function markLoadedPhotos(root = app) {
  root.querySelectorAll('img.photo:not(.loaded)').forEach((img) => { if (img.complete && img.naturalWidth) img.classList.add('loaded'); });
}
// Photos already in the browser's memory show straight away (no flash when a screen redraws in place)
new MutationObserver(() => markLoadedPhotos()).observe(app, { childList: true, subtree: true });
// photos fade in as they arrive (load events don't bubble, so listen in the capture phase)
document.addEventListener('load', (e) => { if (e.target.matches?.('img.photo')) e.target.classList.add('loaded'); }, true);
// If a photo can't load (e.g. offline before it was saved), show the dish's drawing instead of a broken image
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!img.matches?.('img.photo')) return;
  const r = state.data?.recipeById.get(img.dataset.rid);
  if (r) img.outerHTML = dishSvg(r, img.dataset.hero ? { cls: 'dish dish-hero' } : undefined);
  else img.classList.add('loaded');
}, true);

// The header tucks away while you scroll down a long page, and comes back as soon as you scroll up.
let lastY = 0, scrollTick = false;
window.addEventListener('scroll', () => {
  if (scrollTick) return;
  scrollTick = true;
  requestAnimationFrame(() => {
    const y = window.scrollY;
    document.body.classList.toggle('scrolled', y > 8);
    if (y > 140 && y > lastY + 6) document.body.classList.add('hide-top');
    else if (y < lastY - 6 || y < 140) document.body.classList.remove('hide-top');
    lastY = y;
    scrollTick = false;
  });
}, { passive: true });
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

const isSaved = (id) => state.saved.includes(id);
/** The heart in the corner of a photo: tap to keep a recipe in Saved. */
function heartBtn(r, cls = '') {
  const on = isSaved(r.id);
  return `<button type="button" class="heart ${cls} ${on ? 'on' : ''}" data-action="save" data-id="${h(r.id)}" aria-pressed="${on}" aria-label="${on ? 'Remove from saved' : 'Save recipe'}">${icon('heart')}</button>`;
}
const timeChip = (r) => `<span class="time-chip">${icon('clock')} ${formatMins(totalMins(r))}</span>`;

/** How much of a recipe you already have, as a little meter: "8 of 9 ingredients". */
function haveMeter(r, m) {
  if (!m) return '';
  const need = r.ingredients.filter((l) => !l.optional).length || 1;
  const have = Math.max(0, need - m.missing.length);
  const pct = Math.round((have / need) * 100);
  return `<span class="meter ${m.missing.length === 0 ? 'full' : ''}" title="You have ${have} of ${need} ingredients">
      <span class="meter-bar"><span style="width:${pct}%"></span></span><span class="meter-txt">${have}/${need}</span></span>`;
}

/** Rough calories etc. per serve (see js/nutrition.js), or null. */
const nut = (r) => nutritionFor(r, state.data.nutrition);
const kcalText = (r) => { const n = nut(r); return n ? `${n.kcal} kcal` : ''; };
/** The little coloured chips under a card title: calories, time, difficulty. */
function cardChips(r) {
  const k = kcalText(r);
  return `<span class="pchips">
      ${k ? `<span class="pc pc-kcal">${icon('flame')} ${k}</span>` : ''}
      <span class="pc pc-time">${icon('clock')} ${formatMins(totalMins(r))}</span>
      <span class="pc pc-lvl lvl-${h(r.difficulty || 'easy')}">${h(cap(r.difficulty || 'easy'))}</span>
    </span>`;
}
const dietTag = (r) => ((r.diet || []).includes('vegan') ? 'Vegan' : (r.diet || []).includes('vegetarian') ? 'Veg' : '');

function pcard(r, m, { notes = false, meter = false } = {}) {
  let badge = '';
  if (m && m.missing.length === 0) badge = `<span class="badge ready">${icon('check')} Ready</span>`;
  else if (m && m.missing.length === 1) badge = '<span class="badge short">1 short</span>';
  else if (dietTag(r)) badge = `<span class="badge tag">${icon('leaf')} ${dietTag(r)}</span>`;
  else if (totalMins(r) <= 30) badge = `<span class="badge tag">${icon('bolt')} Quick</span>`;
  else if ((r.tags || []).includes('comfort')) badge = `<span class="badge tag">${icon('flame')} Comfort</span>`;
  else badge = `<span class="badge tag">${icon('serves')} Classic</span>`;
  return `<a class="pcard" href="${recipeHref(r.id)}" style="--tile:${tileVar(r.cuisine)}">
      <span class="ptile">
        ${picture(r)}${badge}${heartBtn(r)}
        ${r.spice ? `<span class="heat" aria-label="${h(state.data.vocab.spiceRatings[r.spice])}">${icon('chilli').repeat(r.spice)}</span>` : ''}
      </span>
      <span class="pbody">
        <span class="ptitle">${h(r.name)}</span>
        <span class="psub">${h(r.cuisine)} ${h(r.mealType[0] || '')}${r.description ? ` · ${h(r.description)}` : ''}</span>
        ${cardChips(r)}
        ${meter ? haveMeter(r, m) : ''}
        ${notes ? noteLines(m) : ''}
      </span>
    </a>`;
}

/** A tall photo card with the title written over the picture (the "magazine" card). */
function ocard(r, m) {
  const ready = m && m.missing.length === 0;
  return `<a class="ocard" href="${recipeHref(r.id)}">
      ${picture(r)}
      ${heartBtn(r, 'light')}
      <span class="ocard-text">
        ${ready ? `<span class="badge ready">${icon('check')} Ready</span>` : ''}
        <span class="ocard-kicker">${h(r.cuisine)}</span>
        <span class="ocard-title">${h(r.name)}</span>
        <span class="ocard-meta">${icon('clock')} ${formatMins(totalMins(r))}${kcalText(r) ? ` <span class="dot">·</span> ${kcalText(r)}` : ''}</span>
      </span>
    </a>`;
}

/** A numbered card for "top 10" style rows. */
function rankCard(r, n) {
  return `<a class="rank" href="${recipeHref(r.id)}">
      <span class="rank-n" aria-hidden="true">${n}</span>
      <span class="rank-img">${picture(r)}</span>
      <span class="rank-body"><span class="pkicker">${h(r.cuisine)}</span><span class="ptitle">${h(r.name)}</span>
        <span class="pmeta"><span>${icon('clock')} ${formatMins(totalMins(r))}</span></span></span>
    </a>`;
}

const photoFirst = (list) => [...list].sort((a, b) => (photoOf(b) ? 1 : 0) - (photoOf(a) ? 1 : 0));

/** A sideways-scrolling row of recipe cards with a heading and "See all", like the big recipe sites. */
function cardRow(title, href, list, statuses, n = 10, { style = 'card', kicker = '' } = {}) {
  if (!list.length) return '';
  const ordered = photoFirst(list).slice(0, n);
  const cards = style === 'tall' ? ordered.map((r) => ocard(r, statuses.get(r.id))).join('')
    : ordered.map((r) => pcard(r, statuses.get(r.id))).join('');
  return `<section class="row-sec">
      <div class="row-head"><div>${kicker ? `<span class="row-kicker">${h(kicker)}</span>` : ''}<h2>${h(title)}</h2></div>${href ? `<a href="${href}">See all ${list.length} ${icon('next')}</a>` : ''}</div>
      <div class="hscroll ${style === 'tall' ? 'tall' : ''}">${cards}</div>
    </section>`;
}

/** Recipes to feature today: change daily, always ones with real photos. */
function featuredList(n = 5) {
  const withPhotos = state.data.recipes.filter(photoOf);
  if (!withPhotos.length) return [];
  const day = Math.floor(Date.now() / 86400000);
  const step = Math.max(1, Math.floor(withPhotos.length / n));
  const out = [];
  for (let i = 0; i < n && i < withPhotos.length; i++) out.push(withPhotos[(day + i * step) % withPhotos.length]);
  return [...new Set(out)];
}
const featuredRecipe = () => featuredList(1)[0] || null;

/** Big swipeable photo slides at the top of a screen, with dots. */
function heroCarousel(list, kickers) {
  if (!list.length) return '';
  const slides = list.map((r, i) => `<a class="slide" href="${recipeHref(r.id)}">
      ${picture(r, { hero: i === 0 })}
      <span class="slide-text">
        <span class="hero-kicker">${h(kickers[i] || kickers[kickers.length - 1])}</span>
        <span class="hero-title">${h(r.name)}</span>
        <span class="hero-desc">${h(r.description || '')}</span>
        <span class="hero-meta"><span>${icon('clock')} ${formatMins(totalMins(r))}</span>${kcalText(r) ? `<span>${icon('flame')} ${kcalText(r)}</span>` : ''}<span>${h(r.cuisine)}</span></span>
      </span>
    </a>`).join('');
  return `<section class="hero-carousel" aria-label="Featured recipes">
      <div class="slides" data-carousel>${slides}</div>
      ${list.length > 1 ? `<div class="dots" aria-hidden="true">${list.map((_, i) => `<span class="${i === 0 ? 'on' : ''}"></span>`).join('')}</div>` : ''}
    </section>`;
}
/** Keep a carousel's dots in step with swiping, and give mouse users arrow buttons for every sideways row. */
function wireCarousels() {
  const arrows = (scroller, host) => {
    const wrap = document.createElement('span');
    wrap.className = 'scroll-arrows';
    wrap.innerHTML = `<button type="button" class="arrow" data-dir="-1" aria-label="Scroll left">${icon('back')}</button><button type="button" class="arrow" data-dir="1" aria-label="Scroll right">${icon('next')}</button>`;
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('.arrow');
      if (b) scroller.scrollBy({ left: Number(b.dataset.dir) * scroller.clientWidth * 0.85, behavior: reduceMotion() ? 'auto' : 'smooth' });
    });
    const sync = () => {
      const [l, r] = wrap.querySelectorAll('.arrow');
      l.disabled = scroller.scrollLeft < 4;
      r.disabled = scroller.scrollLeft + scroller.clientWidth > scroller.scrollWidth - 4;
    };
    scroller.addEventListener('scroll', sync, { passive: true });
    host.appendChild(wrap);
    requestAnimationFrame(sync);
  };
  app.querySelectorAll('[data-carousel]').forEach((el) => {
    const dots = el.parentElement.querySelectorAll('.dots span');
    if (dots.length) {
      el.addEventListener('scroll', () => {
        const i = Math.round(el.scrollLeft / el.clientWidth);
        dots.forEach((d, n) => d.classList.toggle('on', n === i));
      }, { passive: true });
      if (!el.parentElement.querySelector('.scroll-arrows')) arrows(el, el.parentElement);
    }
  });
  app.querySelectorAll('.row-sec').forEach((sec) => {
    const sc = sec.querySelector('.hscroll, .circles');
    const head = sec.querySelector('.row-head');
    if (sc && head && !head.querySelector('.scroll-arrows')) arrows(sc, head);
  });
}

/** Round photo buttons for each cuisine (like story bubbles). */
function cuisineCircles() {
  const { recipes, vocab } = state.data;
  return vocab.cuisines.map((c) => {
    const list = recipes.filter((r) => r.cuisine === c);
    if (!list.length) return '';
    return `<a class="circle" href="#collection-cuisine-${slug(c)}"><span class="circle-img">${picture(list.find(photoOf) || list[0])}</span><span class="circle-name">${h(c)}</span></a>`;
  }).join('');
}

/** A wide banner for one collection: photo collage, title and a button. */
function collectionBanner(c, list, tone = 'tomato') {
  if (!list.length) return '';
  const pics = photoFirst(list).slice(0, 3);
  return `<a class="cbanner tone-${tone}" href="#collection-${c.id}">
      <span class="cbanner-text">
        <span class="row-kicker">Collection</span>
        <span class="cbanner-title">${h(c.name)}</span>
        <span class="cbanner-blurb">${h(c.blurb || '')}</span>
        <span class="cbanner-btn">See ${list.length} recipes ${icon('next')}</span>
      </span>
      <span class="cbanner-pics">${pics.map((r) => `<span>${picture(r)}</span>`).join('')}</span>
    </a>`;
}

// =====================================================================
// WELCOME (first visit): three friendly slides, then into the kitchen
// =====================================================================
const WELCOME = [
  { title: '<span class="hl-a">Cook</span> <span class="hl-b">smarter</span> <span class="hl-c">not</span> <span class="hl-d">harder</span>', text: () => `Quick and easy recipes from ${state.data.vocab.cuisines.length} cuisines, many ready in under 30 minutes.` },
  { title: 'Raid <span class="hl-b">your</span> <span class="hl-a">fridge</span>', text: () => "Tell me what's in the fridge and I'll show you what you can cook right now, or what's one ingredient short." },
  { title: 'Know <span class="hl-c">what</span> <span class="hl-d">you eat</span>', text: () => `Every one of the ${state.data.recipes.length} recipes shows calories, protein, fat and carbs per serve.` },
];
function renderWelcome() {
  document.title = 'Welcome · Fridge Raid';
  const i = Math.min(state.welcomeStep || 0, WELCOME.length - 1);
  const s = WELCOME[i];
  app.innerHTML = `
    <section class="welcome" aria-label="Welcome">
      <button type="button" class="welcome-skip" data-action="welcome-done">Skip</button>
      <div class="welcome-art">${chefArt()}</div>
      <div class="welcome-text" ${state.welcomeAnim ? 'data-anim="1"' : ''}>
        <h1>${s.title}</h1>
        <p>${h(s.text())}</p>
      </div>
      <footer class="welcome-foot">
        <span class="welcome-dots" aria-hidden="true">${WELCOME.map((_, n) => `<span class="${n === i ? 'on' : ''}"></span>`).join('')}</span>
        <button type="button" class="welcome-next" data-action="${i === WELCOME.length - 1 ? 'welcome-done' : 'welcome-next'}">${i === WELCOME.length - 1 ? "let's cook" : 'next'} <span aria-hidden="true">→</span></button>
      </footer>
    </section>`;
  state.welcomeAnim = false;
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
  const ask = m.meal === 'dinner' ? `What's for <span class="hl-a">dinner</span> tonight${who}?` : `${m.hello}${who}! What's in the <span class="hl-c">fridge?</span>`;
  app.innerHTML = `
    <div class="narrow">
      <section class="kitchen-hero kh-art">
        <div class="kh-illo" aria-hidden="true">${chefArt()}</div>
        <div class="kh-text">
          <span class="date-kicker">${h(new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }))}</span>
          <h1>${ask}</h1>
          <p>Tell me what you've got and I'll find something good to cook.
            ${state.cook ? `<button class="link-btn" data-action="edit-name">Not ${h(state.cook)}?</button>` : ''}</p>
          <div class="search-wrap">
            <label class="sr-only" for="q">Search for an ingredient to add</label>
            <input id="q" class="search-input" type="search" enterkeyhint="done" autocomplete="off"
              autocapitalize="none" spellcheck="false" placeholder="Add an ingredient, e.g. chicken">
            <ul id="suggest" class="suggest" aria-live="polite"></ul>
          </div>
        </div>
      </section>
      <div id="name-slot">${nameCardHtml()}</div>
      <section class="card-paper" id="mine"></section>
      <div id="ready-row"></div>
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
  // Already on the home screen, or you've said "not now": stay out of the way.
  if (isInstalled() || load('hideInstall', false)) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  const offline = state.offlineReady
    ? `<p class="hint">${icon('check')} Saved on this device, so it works with no internet.</p>`
    : '';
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
  el.innerHTML = `<div class="section-head"><h2>${icon('phone')} Keep it on your phone</h2>
      <button type="button" class="link-btn" data-action="hide-install">Not now</button></div>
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
        : `<p class="empty">The bench is empty. Search above, or tap an aisle below and pick what you've got.</p>`}`;
  }

  const quick = document.getElementById('quick');
  if (quick) {
    // Aisle tiles in a grid; the open aisle's ingredients slide open right under its row.
    const cols = window.innerWidth >= 700 ? 6 : 3;
    const aisles = Object.entries(vocab.categories).map(([cat, label]) => {
      const items = ingredients
        .filter((i) => i.category === cat && !i.always && !state.staples.includes(i.id))
        .sort((a, b) => a.name.localeCompare(b.name));
      return { cat, label, items, picked: items.filter((i) => state.pantry.includes(i.id)).length };
    }).filter((a) => a.items.length);
    const openIdx = aisles.findIndex((a) => a.cat === state.openAisle);
    const panelAfter = openIdx < 0 ? -1 : Math.min(aisles.length - 1, Math.ceil((openIdx + 1) / cols) * cols - 1);
    const tiles = aisles.map((a, i) => {
      const open = i === openIdx;
      let html = `<button type="button" class="aisle ${open ? 'open' : ''}" data-action="aisle" data-cat="${a.cat}" aria-expanded="${open}">
          <span class="aisle-ic" aria-hidden="true">${icon(CAT_EMOJI[a.cat] || 'jar')}</span>
          <span class="aisle-name">${h(a.label)}</span>
          ${a.picked ? `<span class="aisle-count">${a.picked}</span>` : ''}
        </button>`;
      if (i === panelAfter) {
        const o = aisles[openIdx];
        html += `<div class="aisle-panel ${state.aisleAnim ? 'anim' : ''}" role="region" aria-label="${h(o.label)}">
            <div class="chips">${o.items.map((it) => {
              const on = state.pantry.includes(it.id);
              return `<button class="chip ${on ? 'chip-on' : ''} ${it.id === state.freshId ? 'fresh' : ''}" data-action="toggle" data-id="${h(it.id)}" aria-pressed="${on}">${on ? icon('check') + ' ' : ''}${h(it.name)}</button>`;
            }).join('')}</div>
          </div>`;
      }
      return html;
    }).join('');
    state.aisleAnim = false;
    // The search box is drawn once and kept, so typing (and the phone keyboard) isn't interrupted when results change.
    if (!document.getElementById('aisle-q')) {
      quick.innerHTML = `<div class="section-head"><h2>Raid the shelves</h2></div>
        <div class="search-wrap small aisle-search">
          <label class="sr-only" for="aisle-q">Find an ingredient in any aisle</label>
          <input id="aisle-q" class="search-input" type="search" autocomplete="off" autocapitalize="none" spellcheck="false"
            enterkeyhint="search" placeholder="Find any ingredient, e.g. feta" value="${h(state.aisleQuery || '')}">
        </div>
        <div id="aisle-body"></div>`;
      const aq = document.getElementById('aisle-q');
      aq.addEventListener('input', () => { state.aisleQuery = aq.value; refreshPantryParts(); });
      aq.addEventListener('keydown', (e) => { if (e.key === 'Escape') { aq.value = ''; state.aisleQuery = ''; refreshPantryParts(); } });
    }
    const body = document.getElementById('aisle-body');
    const query = (state.aisleQuery || '').trim();
    if (query) {
      // Searching: matching ingredients from every aisle, ready to tap on and off
      const found = isBanned(query, state.data.bannedRegexes) ? null : searchIngredients(query, state.index, 40).map((r) => ingById.get(r.id)).filter((i) => i && !i.always);
      body.innerHTML = found === null
        ? `<p class="hint">${icon('close')} Not in this kitchen. Eggplant is banned for good.</p>`
        : found.length
          ? `<p class="hint" style="margin-top:0">Tap what you've got. ${state.staples.length ? 'Staples are already counted.' : ''}</p>
             <div class="chips">${found.map((it) => {
               const on = state.pantry.includes(it.id) || state.staples.includes(it.id);
               const staple = state.staples.includes(it.id);
               return `<button class="chip ${on ? 'chip-on' : ''}" data-action="${staple ? 'noop' : 'toggle'}" data-id="${h(it.id)}" aria-pressed="${on}">${on ? icon('check') + ' ' : ''}${h(it.name)}${staple ? ' <span class="muted">(staple)</span>' : ''}<span class="chip-aisle">${h(vocab.categories[it.category] || '')}</span></button>`;
             }).join('')}</div>`
          : `<p class="hint">No ingredient called “${h(query)}”. Try another name.</p>`;
    } else {
      body.innerHTML = `<p class="hint" style="margin-top:0">Or tap an aisle, then tap what you've got.</p>
        <div class="aisles" style="--cols:${cols}">${tiles}</div>`;
    }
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
  const readyRow = document.getElementById('ready-row');
  if (readyRow) {
    const st = allStatuses();
    readyRow.innerHTML = g.now.length
      ? cardRow('You could make these now', '#meals', g.now.map((x) => x.recipe), st, 8, { style: 'tall', kicker: 'Ready to cook' })
      : g.one.length ? cardRow('Just one thing short', '#meals', g.one.map((x) => x.recipe), st, 8, { kicker: 'So close' }) : '';
    wireCarousels();
  }
  state.freshId = null;
}

// =====================================================================
// COOK NOW (RESULTS) SCREEN
// =====================================================================
function filterCount() {
  return Object.entries(state.filters).filter(([k, v]) => v !== DEFAULT_FILTERS[k]).length;
}

// ---------- the filter sheet (slides up from the bottom; lives outside #app so results can refresh behind it) ----------
function filterGroups() {
  const { vocab, recipes } = state.data;
  return [
    { key: 'meal', label: 'Meal', opts: [['', 'Any'], ...vocab.mealTypes.map((m) => [m, cap(m), MEAL_ICON[m]])] },
    { key: 'maxTime', label: 'Ready in', opts: [[0, 'Any time'], [15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 hour'], [120, '2 hours']] },
    { key: 'diet', label: 'Diet', opts: [['', 'Any'], ...vocab.diets.map((d) => [d, cap(d)])] },
    { key: 'difficulty', label: 'Difficulty', opts: [['', 'Any'], ...vocab.difficulties.map((d) => [d, cap(d)])] },
    { key: 'scale', label: 'Serves', opts: [['', 'Any'], ...vocab.scales.map((s) => [s.id, s.label])] },
    { key: 'maxSpice', label: 'Heat', opts: [[-1, 'Any'], [0, 'Not spicy'], [1, 'Mild at most'], [2, 'Medium at most']] },
    { key: 'spiceLevel', label: 'My chilli level', note: 'Adjusts the chilli amounts in every recipe.', opts: vocab.spiceLevels.map((l) => [l.id, l.label]) },
    { key: 'cuisine', label: 'Cuisine', opts: [['', 'Any'], ...vocab.cuisines.filter((c) => recipes.some((r) => r.cuisine === c)).map((c) => [c, c])] },
  ];
}
const filterValue = (key) => (key === 'spiceLevel' ? state.spiceLevel : state.filters[key]);

function sheetBody() {
  return filterGroups().map((g) => `<div class="fgroup" role="group" aria-label="${h(g.label)}">
      <h3 class="flabel">${h(g.label)}</h3>
      ${g.note ? `<p class="hint">${h(g.note)}</p>` : ''}
      <div class="fchips">${g.opts.map(([v, t, ic]) => {
        const on = String(filterValue(g.key)) === String(v);
        return `<button type="button" class="fchip" data-set="${g.key}" data-value="${h(v)}" aria-pressed="${on}">${ic ? icon(ic) + ' ' : ''}${h(t)}</button>`;
      }).join('')}</div>
    </div>`).join('');
}

function ideaCount() {
  const g = matchRecipes(state.data.recipes, matchCtx(), state.filters);
  return g.now.length + g.one.length + g.few.length;
}

function openFilterSheet() {
  if (document.getElementById('filter-sheet')) return;
  const wrap = document.createElement('div');
  wrap.id = 'filter-sheet';
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-backdrop" data-sheet="close"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">
      <div class="sheet-grip" aria-hidden="true"></div>
      <header class="sheet-head"><h2 id="sheet-title">Filters</h2><button type="button" class="link-btn" data-sheet="reset">Reset</button></header>
      <div class="sheet-body">${sheetBody()}</div>
      <footer class="sheet-foot"><button type="button" class="btn btn-primary" data-sheet="close"></button></footer>
    </section>`;
  document.body.appendChild(wrap);
  document.documentElement.classList.add('sheet-lock');
  updateSheet();
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
  wrap.querySelector('.sheet').focus({ preventScroll: true });

  wrap.addEventListener('click', (e) => {
    const t = e.target.closest('[data-set], [data-sheet]');
    if (!t) return;
    if (t.dataset.sheet === 'close') return closeFilterSheet();
    if (t.dataset.sheet === 'reset') {
      state.filters = { ...DEFAULT_FILTERS };
      state.spiceLevel = 'normal';
    } else {
      const key = t.dataset.set;
      const raw = t.dataset.value;
      if (key === 'spiceLevel') state.spiceLevel = raw;
      else state.filters[key] = ['maxTime', 'maxSpice'].includes(key) ? Number(raw) : raw;
    }
    persist();
    updateSheet();
    buzz(6);
    if (viewOf(state.hash) === 'meals') renderMeals();
  });

  // drag the sheet down to close it
  const sheet = wrap.querySelector('.sheet');
  let y0 = null, dy = 0;
  sheet.addEventListener('touchstart', (e) => {
    const inBody = e.target.closest('.sheet-body');
    if (inBody && inBody.scrollTop > 0) return; // let the list scroll first
    y0 = e.touches[0].clientY; dy = 0; sheet.style.transition = 'none';
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    sheet.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  sheet.addEventListener('touchend', () => {
    if (y0 == null) return;
    y0 = null; sheet.style.transition = ''; sheet.style.transform = '';
    if (dy > 90) closeFilterSheet();
  });
}

function updateSheet() {
  const wrap = document.getElementById('filter-sheet');
  if (!wrap) return;
  wrap.querySelectorAll('[data-set]').forEach((b) => b.setAttribute('aria-pressed', String(String(filterValue(b.dataset.set)) === b.dataset.value)));
  const n = ideaCount();
  wrap.querySelector('.sheet-foot .btn').textContent = n ? `Show ${plural(n, 'idea')}` : 'No ideas yet – try fewer filters';
}

function closeFilterSheet() {
  const wrap = document.getElementById('filter-sheet');
  if (!wrap) return;
  wrap.classList.remove('open');
  document.documentElement.classList.remove('sheet-lock');
  setTimeout(() => wrap.remove(), reduceMotion() ? 0 : 320);
  if (viewOf(state.hash) === 'meals') document.querySelector('[data-action="toggle-filters"]')?.focus({ preventScroll: true });
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.getElementById('filter-sheet')) closeFilterSheet(); });
window.addEventListener('hashchange', () => closeFilterSheet());

function pickCard(m, label) {
  const r = m.recipe;
  return `<a class="slide pick-hero" href="${recipeHref(r.id)}">
      ${picture(r, { hero: true })}
      ${heartBtn(r, 'light')}
      <span class="slide-text">
        <span class="hero-kicker">${h(label)}</span>
        <span class="hero-title">${h(r.name)}</span>
        <span class="hero-desc">${h(r.description || '')}</span>
        <span class="hero-meta"><span class="ready-pill">${icon('check')} You've got everything</span><span>${icon('clock')} ${formatMins(totalMins(r))}</span><span>${icon('serves')} Serves ${r.servings}</span></span>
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

  const stats = state.pantry.length ? `<div class="stat-strip">
      <button type="button" data-action="jump" data-target="ready-now" class="stat good"><b>${g.now.length}</b><span>ready now</span></button>
      <button type="button" data-action="jump" data-target="one-short" class="stat warm"><b>${g.one.length}</b><span>one item short</span></button>
      <a href="#kitchen" class="stat"><b>${state.pantry.length}</b><span>on the bench</span></a>
    </div>` : '';
  app.innerHTML = `
    <div class="greeting page-head">
      <span class="date-kicker">${h(moment.hello === 'Evening' ? 'Tonight' : moment.hello)} · ${h(new Date().toLocaleDateString('en-AU', { weekday: 'long' }))}</span>
      <h1>${title}</h1>
      <p>Using ${plural(state.pantry.length, 'thing')} on the bench and ${plural(state.staples.length, 'staple')} · <a href="#kitchen">Edit</a></p>
    </div>
    ${stats}
    <div class="quick-row" role="group" aria-label="Quick filters">
      <button class="qtile" data-action="surprise"><span class="qi" style="--tile:var(--t5)" aria-hidden="true">${icon('dice')}</span>Surprise</button>
      ${quick}
      <button class="qtile" data-action="toggle-filters" aria-haspopup="dialog" aria-pressed="${fc > 0}"><span class="qi" style="--tile:var(--t7)" aria-hidden="true">${icon('sliders')}</span>Filters${fc ? ` <span class="qcount">${fc}</span>` : ''}</button>
    </div>
    ${!state.pantry.length && !nothing ? `<a class="nudge" href="#kitchen">
        <span class="nudge-ic" aria-hidden="true">${icon('basket')}</span>
        <span><b>Your bench is empty</b><span>Add what's in your fridge and these ideas get much better.</span></span>
        ${icon('next')}
      </a>` : ''}

    ${nothing ? `<section class="card-paper empty-state">
        <p class="big">${icon('carrot')}</p>
        <p class="hand">${state.pantry.length ? 'Nothing matches those filters yet.' : 'Pop a few things on the bench and ideas will appear here.'}</p>
        ${fc ? `<button class="btn" data-action="reset-filters">Reset filters</button>` : `<a class="btn btn-primary" href="#kitchen">Add ingredients</a>`}
      </section>` : ''}

    ${pick ? pickCard(pick, moment.pick) : ''}
    ${rest.length ? `<section class="group" id="ready-now"><div class="row-head"><div><span class="row-kicker">You've got everything</span><h2>Ready to cook</h2></div></div><div class="pgrid">${rest.map((m) => pcard(m.recipe, m, { notes: true, meter: true })).join('')}</div></section>` : ''}
    ${g.one.length ? `<section class="group" id="one-short"><div class="row-head"><div><span class="row-kicker">Grab it on the way home</span><h2>Just one thing short</h2></div></div><div class="pgrid">${g.one.map((m) => pcard(m.recipe, m, { notes: true, meter: true })).join('')}</div></section>` : ''}
    ${g.few.length ? `<section class="group"><details><summary><div class="row-head" style="margin:0"><div><span class="row-kicker">Worth a shopping trip</span><h2>A few things short <span class="count">${g.few.length}</span></h2></div></div></summary><div class="pgrid" style="margin-top:12px">${g.few.map((m) => pcard(m.recipe, m, { notes: true, meter: true })).join('')}</div></details></section>` : ''}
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
    light: (a, b) => (nut(a)?.kcal ?? 9999) - (nut(b)?.kcal ?? 9999) || a.name.localeCompare(b.name),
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
    <div class="greeting page-head">
      <span class="date-kicker">${h(new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }))}</span>
      <h1>Cook <span class="hl-a">smarter</span> <span class="hl-b">not</span> <span class="hl-c">harder</span></h1>
      <p>${recipes.length} recipes from ${cuisineCount} cuisines · <a href="#credits">Credits</a></p>
    </div>
    ${mealBubbles()}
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
  let rqTimer;
  rq.addEventListener('input', () => {
    clearTimeout(rqTimer);
    rqTimer = setTimeout(() => { state.rq = rq.value; renderRecipesBody(); markLoadedPhotos(); }, 140);
  });
  renderRecipesBody();
}

/** Round photo buttons for each kind of meal along the top of Recipes (tap one to see just those). */
const BUBBLES = [['', 'All'], ['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['dessert', 'Desserts'], ['baking', 'Baking'], ['snack', 'Snacks'], ['side', 'Sides'], ['drink', 'Drinks']];
function mealBubbles() {
  const { recipes } = state.data;
  const day = Math.floor(Date.now() / 86400000);
  return `<div class="bubbles" role="group" aria-label="Kind of meal">${BUBBLES.map(([m, label], i) => {
    const pool = recipes.filter((r) => photoOf(r) && (!m || r.mealType[0] === m));
    const pic = pool.length ? pool[(day + i * 7) % pool.length] : null;
    const on = state.rtab === 'all' && state.rmeal === m;
    return `<button type="button" class="bubble" data-action="rmeal" data-meal="${m}" aria-pressed="${on}">
        <span class="bubble-img" style="--tile:var(--t${i % 8})">${pic ? picture(pic) : icon(MEAL_ICON[m] || 'bowl')}</span>
        <span class="bubble-name">${label}</span>
      </button>`;
  }).join('')}</div>`;
}

const MEAL_PLURAL = { breakfast: 'breakfasts', lunch: 'lunches', dinner: 'dinners', dessert: 'desserts', baking: 'bakes', snack: 'snacks', side: 'sides', drink: 'drinks' };
function sortBar(count, noun = 'recipes') {
  return `<div class="count-head">
      <h2><b>${count}</b> ${count === 1 ? noun.replace(/(ches|s)$/, (s) => (s === 'ches' ? 'ch' : '')) : noun}</h2>
      <span class="layout-btns" role="group" aria-label="Layout">
        <button type="button" data-action="layout" data-layout="grid" aria-pressed="${state.layout === 'grid'}" aria-label="Grid">${icon('grid')}</button>
        <button type="button" data-action="layout" data-layout="list" aria-pressed="${state.layout !== 'grid'}" aria-label="Big cards">${icon('list')}</button>
      </span>
    </div>
    <div class="toolbar">
      <label class="sr-only" for="rsort">Sort recipes</label>
      <select id="rsort" class="sort-select" data-rsort>
        ${[['ready', 'Ready to cook first'], ['az', 'A to Z'], ['quick', 'Quickest first'], ['light', 'Fewest calories'], ['cuisine', 'By cuisine']]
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
    const listOf = (id) => { const c = collections.find((x) => x.id === id); return c ? recipes.filter((r) => matchesRule(r, c.rule)) : []; };
    const coll = (id) => collections.find((x) => x.id === id);
    const pills = collections.map((c) => `<a class="pill" href="#collection-${c.id}">${icon(c.icon || 'bowl')} ${h(c.name)}</a>`).join('');
    const feats = featuredList(5);
    // "Top 10": quick, easy dinners, photos first
    const top = photoFirst(recipes.filter((r) => r.mealType.includes('dinner') && totalMins(r) <= 45))
      .sort((a, b) => (photoOf(b) ? 1 : 0) - (photoOf(a) ? 1 : 0) || totalMins(a) - totalMins(b)).slice(0, 10);
    const row = (id, opts) => { const c = coll(id); return c ? cardRow(c.name, `#collection-${c.id}`, listOf(id), statuses, 10, opts) : ''; };
    const banner = (id, tone) => { const c = coll(id); return c ? collectionBanner(c, listOf(id), tone) : ''; };
    const shown = new Set(['speedy', 'comfort', 'mornings', 'sweet', 'meat-free', 'spicy']);
    const others = collections.filter((c) => !shown.has(c.id)).map((c) => row(c.id)).join('');
    body.innerHTML = `
      ${heroCarousel(feats, ['Recipe of the day', 'Editor’s pick', 'Try something new', 'Weekend favourite', 'Worth the wait'])}
      <section class="row-sec circles-sec">
        <div class="row-head"><div><span class="row-kicker">Around the world</span><h2>Cuisines</h2></div></div>
        <div class="circles">${cuisineCircles()}</div>
      </section>
      ${row('speedy', { style: 'tall', kicker: '30 minutes or less' })}
      ${top.length >= 5 ? `<section class="row-sec"><div class="row-head"><div><span class="row-kicker">Weeknight winners</span><h2>Top 10 easy dinners</h2></div></div>
        <div class="hscroll ranks">${top.map((r, i) => rankCard(r, i + 1)).join('')}</div></section>` : ''}
      ${banner('comfort', 'tomato')}
      ${row('mornings', { kicker: 'Brekkie & brunch' })}
      ${row('sweet', { style: 'tall', kicker: 'Bake something' })}
      ${banner('meat-free', 'basil')}
      ${row('spicy', { kicker: 'Turn up the heat' })}
      ${others}
      <section class="row-sec"><div class="row-head"><div><span class="row-kicker">Browse</span><h2>All collections</h2></div></div>
        <div class="pill-row wrap" role="list">${pills}</div></section>`;
    wireCarousels();
    return;
  }

  // Every recipe
  const list = sortRecipes(state.rmeal ? recipes.filter((r) => r.mealType.includes(state.rmeal)) : recipes, statuses);
  body.innerHTML = `
    ${sortBar(list.length, state.rmeal ? MEAL_PLURAL[state.rmeal] : 'recipes')}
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
  const cover = photoFirst(list)[0];
  app.innerHTML = `
    <header class="coll-banner">
      ${cover ? picture(cover, { hero: true }) : ''}
      <a class="float-btn" href="#recipes" aria-label="All recipes">${icon('back')}</a>
      <div class="coll-banner-text">
        <span class="row-kicker">${id.startsWith('cuisine-') ? 'Cuisine' : 'Collection'}</span>
        <h1>${h(info.name)}</h1>
        <p>${h(info.blurb || '')}</p>
        <p class="coll-stats"><span>${plural(list.length, 'recipe')}</span>${ready ? `<span>${icon('check')} ${ready} ready to cook</span>` : ''}</p>
      </div>
    </header>
    ${sortBar(list.length)}
    <div class="pgrid">${sorted.map((r) => pcard(r, statuses.get(r.id))).join('')}</div>`;
}

function renderSaved() {
  document.title = 'Saved · Fridge Raid';
  const statuses = allStatuses();
  const list = state.saved.map((id) => state.data.recipeById.get(id)).filter(Boolean);
  app.innerHTML = `
    <div class="greeting page-head">
      <span class="date-kicker">Your recipe box</span>
      <h1>Saved</h1>
      <p>${list.length ? `${plural(list.length, 'recipe')} you've hearted` : 'Tap the heart on any recipe to keep it here.'}</p>
    </div>
    ${list.length
      ? `<div class="pgrid">${list.map((r) => pcard(r, statuses.get(r.id))).join('')}</div>`
      : `<section class="empty-hero">
          <span class="empty-heart">${icon('heart')}</span>
          <h2>Nothing saved yet</h2>
          <p>Found something you like the look of? Tap ${icon('heart')} on its photo and it'll wait for you here, even offline.</p>
          <a class="btn btn-primary" href="#recipes">Browse recipes</a>
        </section>
        ${cardRow('Start with these', '', featuredList(8), statuses, 8, { style: 'tall', kicker: 'Today’s picks' })}`}`;
}

// =====================================================================
// RECIPE SCREEN
// =====================================================================
function heatFactor(ing) {
  const lvl = state.data.vocab.spiceLevels.find((l) => l.id === state.spiceLevel) || { pure: 1, base: 1 };
  return ing.heat ? lvl[ing.heat] : 1;
}

const servingsOf = (r) => state.servingsFor[r.id] || r.servings;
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

    let cls = 'have', status = 'You have this', extra = '';
    if (leaveOut) { cls = 'opt'; status = 'Leave out'; }
    else if (l.optional && !have.has(l.item)) { cls = 'opt'; status = 'Optional'; }
    else if (swapFor.has(l.item)) {
      cls = 'swap'; status = 'Swap';
      extra = `<span class="subline">${icon('swap')} Use <b>${h(name(swapFor.get(l.item)))}</b> instead. You have it.</span>`;
    } else if (missFor.has(l.item)) {
      cls = 'miss'; status = 'Need to buy';
      const opts = missFor.get(l.item);
      extra = `<span class="subline">${icon('cart')} Need to buy${opts.length ? `, or use ${opts.map((o) => `<b>${h(name(o))}</b>`).join(' / ')}` : ''}</span>`;
    }
    if (compact) extra = '';
    const dietFlags = l.optional && !compact ? (r.diet || []).filter((d) => !dietOk(d, l.item)).map((d) => `<span class="flag">skip for ${h(d)}</span>`).join('') : '';
    const ticked = ticks.has(i);
    return `<li class="ing ${cls} ${leaveOut ? 'struck' : ''} ${ticked ? 'ticked' : ''}">
        <button type="button" class="ing-row" data-action="tick" data-i="${i}" aria-pressed="${ticked}">
          <span class="ing-dot" title="${status}"><span class="sr-only">${status}: </span></span>
          <span class="ing-text">
            <span class="ing-line"><span class="ing-amt">${h(amt)}</span> <span class="ing-name">${h(ing.name || l.item)}</span>${l.note ? ` <span class="ing-note">${h(l.note)}</span>` : ''}${l.optional ? ' <em class="ing-opt">optional</em>' : ''}${dietFlags}</span>
            ${extra}
          </span>
          <span class="ing-tick" aria-hidden="true">${icon('check')}</span>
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

  const need = r.ingredients.filter((l) => !l.optional).length || 1;
  const haveN = Math.max(0, need - m.missing.length);
  const matchBar = `<div class="match-card ${m.missing.length ? '' : 'full'}">
      <div class="match-top"><b>${m.missing.length ? `You have ${haveN} of ${need} ingredients` : `You've got all ${need} ingredients`}</b>
        <span>${Math.round((haveN / need) * 100)}%</span></div>
      <div class="meter-bar big"><span style="width:${(haveN / need) * 100}%"></span></div>
      <p>${m.missing.length ? `${icon('cart')} Still need: ${m.missing.map((x) => h(name(x.item))).join(', ')}` : `${icon('check')} ${m.swaps.length ? `With ${plural(m.swaps.length, 'easy swap')}. ` : ''}Let's cook!`}</p>
    </div>`;
  app.innerHTML = `
    <article class="rd" data-rid="${h(r.id)}">
      <figure class="rd-hero">
        ${picture(r, { hero: true })}
        <button class="rd-float left" data-action="back" aria-label="Back">${icon('back')}</button>
        ${heartBtn(r, 'rd-float right')}
      </figure>
      <div class="rd-body">
        <header class="rd-head">
          <h1>${h(r.name)}${kcalText(r) ? `<span class="rd-kcal">, ${kcalText(r)}</span>` : ''}</h1>
          <p class="rd-byline"><a href="#collection-cuisine-${slug(r.cuisine)}">${h(r.cuisine)}</a> • ${r.source ? h(r.source.site || 'Wikibooks Cookbook') : 'Fridge Raid kitchen'}</p>
        </header>
        <div class="rd-stats">
          <div><span>Total time</span><b>${formatMins(totalMins(r))}</b></div>
          <div><span>Cook time</span><b>${formatMins(r.cookMins)}</b></div>
          <div><span>Serves</span><b>${serves}</b></div>
        </div>
        <div class="rd-actions r-actions">
          <a class="rd-btn" href="#cook-${encodeURIComponent(r.id)}">${icon('chef')}<span>Cook</span></a>
          <button type="button" class="rd-btn heart ${isSaved(r.id) ? 'on' : ''}" data-action="save" data-id="${h(r.id)}" aria-pressed="${isSaved(r.id)}" aria-label="${isSaved(r.id) ? 'Remove from saved' : 'Save recipe'}">${icon('bookmark')}<span>Save</span></button>
          <button type="button" class="rd-btn" data-action="share">${icon('share')}<span>Share</span></button>
        </div>
        ${nutritionCard(r, serves)}
        ${r.description ? `<p class="rd-desc">${h(r.description)}</p>` : ''}
        <div class="rd-tags">
          <span>${icon('chef')} ${h(cap(r.difficulty || 'easy'))}</span>
          <span>${icon('clock')} Prep ${formatMins(r.prepMins)}</span>
          ${r.spice ? `<span>${icon('chilli')} ${h(vocab.spiceRatings[r.spice])}</span>` : ''}
          ${(r.diet || []).map((d) => `<span>${icon('leaf')} ${h(cap(d))}</span>`).join('')}
        </div>
        ${matchBar}
        <div class="recipe-layout">
          <section class="rd-card r-ingredients">
            <h2>Ingredients</h2>
            ${scaler}
            ${spiceControl}
            <p class="hint" style="margin:4px 0 6px">Tick ingredients off as you get them out.
              ${tickCount ? `<button class="link-btn" data-action="untick" style="min-height:auto">Untick all</button>` : ''}</p>
            <ul class="ing-list">${ingredientLines(r, info)}</ul>
          </section>
          <section class="rd-card r-method" id="method">
            <h2>Method</h2>
            ${scale !== 1 ? `<p class="hint" style="margin-top:0">Amounts written in the steps are for the original ${r.servings} serves. Use the ingredient list for your ${serves}.</p>` : ''}
            <ol class="steps">${r.steps.map((s, i) => `<li><span class="step-n" aria-hidden="true">${i + 1}</span><div><h3>Step ${i + 1}</h3><span>${stepHtml(r, s, i)}</span></div></li>`).join('')}</ol>
            ${r.tip ? `<aside class="tip"><b>${icon('sparkle')} Recipe tip</b>${h(r.tip)}</aside>` : ''}
          </section>
        </div>
        ${photoCredit(r)}
        ${sourceCredit(r)}
        ${related.length ? `<section class="row-sec related"><div class="row-head"><div><span class="row-kicker">More like this</span><h2>You might also like</h2></div></div><div class="hscroll tall">${related.map((x) => ocard(x, statuses.get(x.id))).join('')}</div></section>` : ''}
      </div>
      <div class="sticky-cta">
        <div><b>${h(r.name)}</b><span>${formatMins(totalMins(r))}${kcalText(r) ? ` · ${kcalText(r)}` : ''}</span></div>
        <a class="btn btn-primary" href="#cook-${encodeURIComponent(r.id)}">${icon('chef')} Cook</a>
      </div>
    </article>`;
  afterRender();
  tintRecipe(r);
}

/** The "520 kcal" card with protein / fat / carbs boxes (per serve, rough estimate). */
function nutritionCard(r) {
  const n = nut(r);
  if (!n) return '';
  return `<section class="rd-nutri" aria-label="Nutrition per serve">
      <div class="rd-nutri-top"><b>${n.kcal}<small> kcal</small></b><span>per serve · estimate</span></div>
      <div class="rd-nutri-boxes">
        <div><span>protein</span><b>${n.protein} g</b></div>
        <div><span>fat</span><b>${n.fat} g</b></div>
        <div><span>carbs</span><b>${n.carbs} g</b></div>
      </div>
    </section>`;
}

/** Colour the recipe page from its photo (like a magazine app): a deep tint of the dish's main colour. */
const tintCache = new Map();
function tintRecipe(r) {
  const el = app.querySelector('.rd');
  if (!el) return;
  const apply = (c) => { if (c) { el.style.setProperty('--rd-h', c.h); el.style.setProperty('--rd-s', c.s + '%'); document.body.style.setProperty('--rd-h', c.h); document.body.style.setProperty('--rd-s', c.s + '%'); } };
  if (tintCache.has(r.id)) return apply(tintCache.get(r.id));
  const img = el.querySelector('.rd-hero img.photo');
  if (!img) return apply({ h: 28, s: 30 });
  const read = () => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 24;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, 24, 24);
      const d = g.getImageData(0, 0, 24, 24).data;
      let x = 0, y = 0, wsum = 0;
      for (let i = 0; i < d.length; i += 4) {
        const R = d[i] / 255, G = d[i + 1] / 255, B = d[i + 2] / 255;
        const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2, ch = max - min;
        if (ch < 0.08 || l < 0.1 || l > 0.92) continue; // skip greys, shadows and highlights
        let hue = max === R ? ((G - B) / ch) % 6 : max === G ? (B - R) / ch + 2 : (R - G) / ch + 4;
        hue *= 60;
        const w = ch; // vivid pixels count more
        x += Math.cos(hue * Math.PI / 180) * w; y += Math.sin(hue * Math.PI / 180) * w; wsum += w;
      }
      const hue = wsum ? Math.round(((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360) : 28;
      const sat = wsum ? Math.round(Math.min(45, 18 + (Math.hypot(x, y) / wsum) * 40)) : 20;
      const col = { h: hue, s: sat };
      tintCache.set(r.id, col);
      apply(col);
    } catch (e) { apply({ h: 28, s: 30 }); }
  };
  if (img.complete && img.naturalWidth) read(); else img.addEventListener('load', read, { once: true });
}

// ---------- credits (required by the recipe and photo licences) ----------
const link = (url, text) => `<a href="${h(url)}" target="_blank" rel="noopener">${h(text)}</a>`;

function photoCredit(r) {
  const p = photoOf(r);
  if (!p) return '';
  const who = p.author ? p.author.slice(0, 80) : 'Unknown photographer';
  return `<p class="photo-credit">Photo: ${h(who)}, ${p.licenceUrl ? link(p.licenceUrl, p.licence) : h(p.licence)}, via ${link(p.source, p.site || 'Wikimedia Commons')}</p>`;
}

function sourceCredit(r) {
  const s = r.source;
  if (!s) return '';
  return `<footer class="source-credit">
      <p>Recipe adapted from “${link(s.url, s.title)}”, ${h(s.site)}, by ${h(s.authors || 'its contributors')}, licensed ${h(s.licence || '')}.</p>
      <p>Changes: converted to metric and Australian ingredient names, with amounts scaled or filled in where needed${s.extra ? `. ${h(s.extra)}.` : '.'}</p>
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
        Photos come from ${link('https://commons.wikimedia.org/', 'Wikimedia Commons')} and, for a few dishes, Creative Commons photos on ${link('https://www.flickr.com/creativecommons/', 'Flickr')} (found through Openverse), each under the licence shown.</p>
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
         <div class="finish-photo" aria-hidden="true">${picture(r)}<span class="finish-badge">${icon('check')}</span></div>
         <p class="cook-text">All done${state.cook ? `, ${h(state.cook)}` : ''}! Time to eat.</p>
         <button type="button" class="btn finish-save ${isSaved(r.id) ? 'on' : ''}" data-action="save" data-id="${h(r.id)}" aria-pressed="${isSaved(r.id)}">${icon('heart')}<span>${isSaved(r.id) ? 'Saved to your recipes' : 'Loved it? Save it'}</span></button>
         ${r.tip ? `<aside class="tip"><b>Cook's tip</b>${h(r.tip)}</aside>` : ''}
       </div>`
    : `<div class="cook-step ${state.cookDir > 0 ? 'from-right' : state.cookDir < 0 ? 'from-left' : ''}">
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
      ${finished ? '' : `<div class="cook-photo" aria-hidden="true">${picture(r)}</div>`}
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
  const next = Math.max(0, Math.min(r.steps.length, state.cookStep + d));
  if (next === state.cookStep) return;
  state.cookStep = next;
  state.cookDir = d;
  renderCook(r.id);
  state.cookDir = 0;
  window.scrollTo({ top: 0, behavior: 'instant' });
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
// SURPRISE (the "Surprise" chip on Cook now)
// =====================================================================
function rollTheDice(btn) {
  btn?.classList.add('rolling'); // the dice icon gives a quick spin
  let pick = surprise(matchRecipes(state.data.recipes, matchCtx(), state.filters))?.recipe;
  if (!pick) {
    const all = state.data.recipes;
    pick = all[Math.floor(Math.random() * all.length)];
    toast("Nothing's ready yet, so here's a random idea!");
  }
  setTimeout(() => { location.hash = recipeHref(pick.id); }, reduceMotion() ? 0 : 380);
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
      if (btn.classList.contains('leaving')) break;
      btn.classList.add('leaving'); // shrink away first, then tidy up
      setTimeout(() => { removeFromPantry(id); refreshPantryParts(); }, reduceMotion() ? 0 : 170);
      break;
    case 'toggle':
      if (state.pantry.includes(id)) removeFromPantry(id); else addToPantry(id);
      buzz(8);
      refreshPantryParts();
      break;
    case 'hide-install': {
      save('hideInstall', true);
      const card = document.getElementById('install');
      card.classList.add('leaving');
      setTimeout(() => renderInstallCard(), reduceMotion() ? 0 : 220);
      break;
    }
    case 'aisle':
      state.openAisle = state.openAisle === btn.dataset.cat ? null : btn.dataset.cat;
      state.aisleAnim = !!state.openAisle;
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
      openFilterSheet();
      break;
    case 'reset-filters':
      state.filters = { ...DEFAULT_FILTERS };
      persist();
      renderMeals();
      break;
    case 'surprise':
      rollTheDice(btn);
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
      app.querySelectorAll('.stepper output, .ing-amt').forEach((el) => el.classList.add(Number(btn.dataset.d) > 0 ? 'bump-up' : 'bump-down'));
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
      buzz(set.has(i) ? 10 : 5);
      btn.setAttribute('aria-pressed', String(set.has(i)));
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
    case 'jump':
      document.getElementById(btn.dataset.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
      document.querySelectorAll('[data-action="rmeal"]').forEach((b) => b.setAttribute('aria-pressed', String(state.rtab === 'all' && b.dataset.meal === state.rmeal)));
      renderRecipesBody(); fadeIn("rbody");
      break;
    case 'rmeal':
      state.rmeal = btn.dataset.meal;
      state.rtab = 'all';
      persist();
      document.querySelectorAll('[data-action="rmeal"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.meal === state.rmeal)));
      document.querySelectorAll('[data-action="rtab"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === state.rtab)));
      renderRecipesBody(); fadeIn("rbody");
      break;
    case 'spice':
      state.spiceLevel = btn.dataset.level;
      persist();
      renderRecipe(state.currentRecipe);
      break;
    case 'save': {
      e.preventDefault(); // the heart sits inside a card link: don't open the recipe
      e.stopPropagation();
      const on = !isSaved(id);
      state.saved = on ? [id, ...state.saved] : state.saved.filter((x) => x !== id);
      buzz(on ? 12 : 6);
      if (btn.classList.contains('finish-save')) {
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-pressed', String(on));
        btn.querySelector('span').textContent = on ? 'Saved to your recipes' : 'Loved it? Save it';
      }
      persist();
      document.querySelectorAll(`.heart[data-id="${CSS.escape(id)}"]`).forEach((b) => {
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', on ? 'Remove from saved' : 'Save recipe');
        if (on) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
      });
      if (viewOf(state.hash) === 'saved') {
        const card = btn.closest('.pcard, .ocard');
        if (!on && card && !reduceMotion()) { card.classList.add('leaving'); setTimeout(() => { renderSaved(); afterRender(); }, 240); }
        else { renderSaved(); afterRender(); }
      }
      break;
    }
    case 'welcome-next':
      state.welcomeStep = (state.welcomeStep || 0) + 1;
      state.welcomeAnim = true;
      buzz(6);
      renderWelcome();
      break;
    case 'welcome-done':
      save('welcomed', true);
      state.welcomeStep = 0;
      location.hash = '#kitchen';
      break;
    case 'layout':
      state.layout = btn.dataset.layout;
      save('layout', state.layout);
      document.body.classList.toggle('layout-grid', state.layout === 'grid');
      document.querySelectorAll('[data-action="layout"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.layout === state.layout)));
      buzz(6);
      break;
    case 'share': {
      const r = state.data.recipeById.get(state.currentRecipe);
      const url = location.href;
      if (navigator.share) navigator.share({ title: r.name, text: `${r.name}, a recipe from Fridge Raid`, url }).catch(() => {});
      else navigator.clipboard?.writeText(url).then(() => toast('Link copied'), () => toast("Couldn't copy the link"));
      break;
    }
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
  if (d.id === 'staples-details') state.staplesOpen = d.open;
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
  if (rv && ['ready', 'az', 'quick', 'light', 'cuisine'].includes(rv.rsort)) state.rsort = rv.rsort;
  // old-style links (#/meals) from the first version still work
  if (location.hash.startsWith('#/')) {
    const [, v, p] = location.hash.split('/');
    history.replaceState(null, '', v === 'recipe' && p ? recipeHref(decodeURIComponent(p)) : v === 'meals' ? '#meals' : '#kitchen');
  }
  state.servingsFor = load('servingsFor', {}) || {};
  state.ticks = load('ticks', {}) || {};
  const sv = load('saved', []);
  state.saved = Array.isArray(sv) ? sv.filter((id) => state.data.recipeById.has(id)) : [];
  initTimers(document.getElementById('timers'), {
    changed: () => updateWake(),
    done: (t) => { toast(`⏰ Time's up: ${t.label}`); buzz([200, 100, 200, 100, 300]); },
  });
  // arrow keys / Escape in cook mode on a PC
  document.addEventListener('keydown', (e) => {
    if (viewOf(state.hash) !== 'cook' || e.target.closest?.('input, select, textarea')) return;
    if (e.key === 'ArrowRight') cookMove(1);
    else if (e.key === 'ArrowLeft') cookMove(-1);
    else if (e.key === 'Escape') location.hash = recipeHref(state.cookRecipe);
  });
  state.layout = load('layout', 'list') === 'grid' ? 'grid' : 'list';
  document.body.classList.toggle('layout-grid', state.layout === 'grid');
  // first visit: say hello before showing the kitchen
  if (!load('welcomed', false) && !location.hash.slice(1)) history.replaceState(null, '', '#welcome');
  registerOffline();
  document.fonts?.ready.then(() => moveNavInk()); // fonts can shift the tab widths slightly
  renderKitchenOf();
  window.addEventListener('hashchange', route);
  route();
}

init();

/** A quick fade for part of a screen that has just been swapped (tabs, filters). */
function fadeIn(id) {
  const el = document.getElementById(id);
  if (!el || reduceMotion()) return;
  el.classList.remove('fade-in'); void el.offsetWidth; el.classList.add('fade-in');
}

/** The tab bar's highlight glides to the active tab instead of jumping. */
function moveNavInk() {
  const ink = document.querySelector('.nav-ink');
  const icon = document.querySelector('.nav-pill a.active .nav-icon');
  if (!ink) return;
  if (!icon) { ink.style.opacity = '0'; return; }
  const pill = ink.parentElement.getBoundingClientRect();
  const r = icon.getBoundingClientRect();
  ink.style.width = r.width + 'px';
  ink.style.height = r.height + 'px';
  ink.style.transform = `translate(${r.left - pill.left}px, ${r.top - pill.top}px)`;
  ink.style.opacity = '1';
  if (!ink.classList.contains('ready')) requestAnimationFrame(() => ink.classList.add('ready')); // no slide on first paint
}
window.addEventListener('resize', () => { requestAnimationFrame(moveNavInk); });

// ---------- light / dark mode (button in the top bar: Auto → Light → Dark) ----------
const THEMES = {
  auto: { icon: 'contrast', label: 'Matches your phone', next: 'light' },
  light: { icon: 'sun', label: 'Light mode', next: 'dark' },
  dark: { icon: 'moon', label: 'Dark mode', next: 'auto' },
};
function currentTheme() { const t = load('theme', 'auto'); return THEMES[t] ? t : 'auto'; }
function applyTheme(t = currentTheme()) {
  const root = document.documentElement;
  if (t === 'auto') root.removeAttribute('data-theme'); else root.dataset.theme = t;
  const dark = t === 'dark' || (t === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#131211' : '#f6f3ee');
  const btn = document.getElementById('theme-btn');
  if (btn) {
    btn.innerHTML = icon(THEMES[t].icon);
    btn.setAttribute('aria-label', `Colour theme: ${THEMES[t].label}. Tap to change.`);
    btn.title = THEMES[t].label;
  }
}
applyTheme();
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme());
document.getElementById('theme-btn')?.addEventListener('click', () => {
  const next = THEMES[currentTheme()].next;
  save('theme', next);
  applyTheme(next);
  buzz(8);
  toast(THEMES[next].label);
});

/** A tiny buzz on phones that support it (Android), for taps that change something. */
function buzz(pattern = 8) {
  try { navigator.vibrate?.(pattern); } catch (e) { /* not supported */ }
}
