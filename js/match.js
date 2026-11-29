// The matching brain: compares each recipe with what you've got.
// Pure functions only (no screen code), so it's easy to test.

/** Everything you count as "having": pantry + staples + always-there things like water. */
export function buildHave(pantry, staples, ingById) {
  const have = new Set([...pantry, ...staples]);
  for (const ing of ingById.values()) if (ing.always) have.add(ing.id);
  return have;
}

/**
 * Checks one recipe. For each required (non-optional) ingredient:
 *  - you have it                      -> fine
 *  - you have a swap for it           -> counts as covered, but we tell you the swap
 *  - you have neither                 -> missing (with ideas for what could stand in)
 * The recipe's own swaps are tried first, then the general substitutes list.
 */
export function scoreRecipe(recipe, have, pantrySet, subs, skipIds = new Set()) {
  const missing = [];
  const swaps = [];
  let fromPantry = 0;
  for (const line of recipe.ingredients) {
    if (line.optional) continue;
    const id = line.item;
    if (skipIds.has(id)) continue; // e.g. chilli when you've chosen "No chilli"
    if (have.has(id)) {
      if (pantrySet.has(id)) fromPantry++;
      continue;
    }
    const own = (recipe.swaps && recipe.swaps[id]) || [];
    const general = (subs[id] || []).filter((g) => !own.includes(g));
    const candidates = [...own, ...general];
    const use = candidates.find((c) => have.has(c));
    if (use) {
      swaps.push({ item: id, use });
      if (pantrySet.has(use)) fromPantry++;
    } else {
      missing.push({ item: id, options: candidates.slice(0, 3) });
    }
  }
  return { recipe, missing, swaps, fromPantry };
}

export function totalMins(recipe) {
  return (recipe.prepMins || 0) + (recipe.cookMins || 0);
}

export function scaleOf(recipe, vocab) {
  const s = vocab.scales.find((x) => recipe.servings >= x.min && recipe.servings <= x.max);
  return s ? s.id : '';
}

export function passesFilters(recipe, f, vocab) {
  if (f.meal && !recipe.mealType.includes(f.meal)) return false;
  if (f.cuisine && recipe.cuisine !== f.cuisine) return false;
  if (f.maxTime && totalMins(recipe) > f.maxTime) return false;
  if (f.difficulty && recipe.difficulty !== f.difficulty) return false;
  if (f.scale && scaleOf(recipe, vocab) !== f.scale) return false;
  if (f.diet && !(recipe.diet || []).includes(f.diet)) return false;
  if (f.maxSpice != null && f.maxSpice !== '' && f.maxSpice >= 0 && (recipe.spice || 0) > f.maxSpice) return false;
  return true;
}

function compare(a, b) {
  return (
    a.missing.length - b.missing.length ||
    a.swaps.length - b.swaps.length ||
    b.fromPantry - a.fromPantry ||
    totalMins(a.recipe) - totalMins(b.recipe) ||
    a.recipe.name.localeCompare(b.recipe.name)
  );
}

/** Groups: now (missing nothing), one (missing 1), few (missing 2–3). */
/** Ingredients you don't need at your chosen spice level (pure chilli when set to "No chilli"). */
export function skippedForSpice(spiceLevel, ingById, vocab) {
  const lvl = vocab.spiceLevels.find((l) => l.id === spiceLevel);
  const skip = new Set();
  if (!lvl) return skip;
  for (const ing of ingById.values()) if (ing.heat && lvl[ing.heat] === 0) skip.add(ing.id);
  return skip;
}

export function matchRecipes(recipes, { pantry, staples, ingById, subs, vocab, spiceLevel }, filters) {
  const pantrySet = new Set(pantry);
  const have = buildHave(pantry, staples, ingById);
  const skip = skippedForSpice(spiceLevel, ingById, vocab);
  const now = [], one = [], few = [];
  let considered = 0;
  for (const r of recipes) {
    if (!passesFilters(r, filters, vocab)) continue;
    considered++;
    const m = scoreRecipe(r, have, pantrySet, subs, skip);
    const n = m.missing.length;
    if (n === 0) now.push(m);
    else if (n === 1) one.push(m);
    else if (n <= 3) few.push(m);
  }
  now.sort(compare); one.sort(compare); few.sort(compare);
  return { now, one, few, considered };
}

/** Does a recipe belong on a themed shelf? (rules live in data/collections.json) */
export function matchesRule(r, rule) {
  const any = [];
  if (rule.mealType) any.push(rule.mealType.some((m) => r.mealType.includes(m)));
  if (rule.tags) any.push(rule.tags.some((t) => (r.tags || []).includes(t)));
  if (rule.orMinServings) any.push(r.servings >= rule.orMinServings);
  if (rule.orMinTime) any.push(totalMins(r) >= rule.orMinTime);
  if (any.length && !any.some(Boolean)) return false;
  if (rule.maxTime && totalMins(r) > rule.maxTime) return false;
  if (rule.minSpice && (r.spice || 0) < rule.minSpice) return false;
  if (rule.diet && !(r.diet || []).includes(rule.diet)) return false;
  return true;
}

/** Picks a random good match: something you can make now, otherwise something missing just 1. */
export function surprise(groups, rand = Math.random) {
  const pool = groups.now.length ? groups.now : groups.one;
  if (!pool.length) return null;
  return pool[Math.floor(rand() * pool.length)];
}
