// Fast ingredient search with aliases ("scallion" finds Spring onion, "mince" finds Beef mince).

export function normalise(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function buildIndex(ingredients) {
  const entries = [];
  for (const ing of ingredients) {
    if (ing.always) continue; // nobody needs to add water
    entries.push({ id: ing.id, text: normalise(ing.name), alias: null });
    for (const a of ing.aliases || []) entries.push({ id: ing.id, text: normalise(a), alias: a });
  }
  return entries;
}

/** Returns up to `limit` results: [{ id, alias }] where alias is the matched alias (or null). */
export function searchIngredients(query, index, limit = 8) {
  const q = normalise(query);
  if (!q) return [];
  const best = new Map();
  for (const e of index) {
    let score = -1;
    if (e.text === q) score = e.alias ? 1 : 0;
    else if (e.text.startsWith(q)) score = e.alias ? 3 : 2;
    else if (e.text.split(' ').some((w) => w.startsWith(q))) score = e.alias ? 5 : 4;
    else if (q.length >= 3 && e.text.includes(q)) score = 6;
    if (score < 0) continue;
    const prev = best.get(e.id);
    if (!prev || score < prev.score || (score === prev.score && e.text.length < prev.len)) {
      best.set(e.id, { id: e.id, alias: e.alias, score, len: e.text.length });
    }
  }
  return [...best.values()]
    .sort((a, b) => a.score - b.score || a.len - b.len)
    .slice(0, limit)
    .map(({ id, alias }) => ({ id, alias }));
}
