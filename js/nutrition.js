// Estimates calories, protein, fat and carbs per serve from a recipe's ingredient list.
// Uses data/nutrition.json (rough averages per 100 g). Optional ingredients and "to taste" lines are left out.
// tools/nutrition-report.ps1 does the same sums, so the numbers can be checked without opening the app.

/** Grams of one ingredient line, or null if it can't be worked out. */
function gramsOf(line, n) {
  const { qty, unit, item } = line;
  if (qty == null || unit === 'to taste') return 0;
  const density = n.density[item] ?? 1;
  const d = n.defaults;
  switch (unit) {
    case 'g': return qty;
    case 'kg': return qty * 1000;
    case 'ml': return qty * density;
    case 'l': return qty * 1000 * density;
    case 'tsp': case 'tbsp': case 'cup': return qty * d[unit] * density;
    case 'whole': return qty * (n.each[item] ?? d.whole);
    default: return qty * (n.unitGrams[item]?.[unit] ?? d[unit] ?? 0);
  }
}

const cache = new Map();

/**
 * { kcal, protein, fat, carbs } per serve (rounded), plus `partial: true` if an ingredient had no data.
 * Returns null if the recipe has nothing to count.
 */
export function nutritionFor(r, n) {
  if (!n || !n.per100g) return null;
  if (cache.has(r.id)) return cache.get(r.id);
  const total = [0, 0, 0, 0];
  let partial = false;
  for (const line of r.ingredients) {
    if (line.optional) continue;
    const per = n.per100g[line.item];
    if (!per) { partial = true; continue; }
    let g = gramsOf(line, n);
    // A pot of oil for deep-frying: only a little ends up in the food
    if (n.fryingOils.includes(line.item) && g >= 200) g *= 0.15;
    // "3 cups cooked rice" weighs far less, dry, than 3 cups of raw rice
    if (n.cookedFactor[line.item] && /\bcooked\b/i.test(line.note || '') && !/uncooked/i.test(line.note || '')) g *= n.cookedFactor[line.item];
    for (let i = 0; i < 4; i++) total[i] += (per[i] * g) / 100;
  }
  const s = Math.max(1, r.servings || 1);
  const out = total[0] > 0 ? {
    kcal: Math.round(total[0] / s / 5) * 5,
    protein: Math.round(total[1] / s),
    fat: Math.round(total[2] / s),
    carbs: Math.round(total[3] / s),
    partial,
  } : null;
  cache.set(r.id, out);
  return out;
}
