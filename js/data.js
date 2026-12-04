// Loads the recipe library and ingredient list that ship with the app.

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't load ${url} (${res.status})`);
  return res.json();
}

export async function loadData() {
  const [ingredients, vocab, subsFile, banned, index, collectionsFile] = await Promise.all([
    getJson('data/ingredients.json'),
    getJson('data/vocab.json'),
    getJson('data/substitutes.json'),
    getJson('data/banned.json'),
    getJson('data/recipes/index.json'),
    getJson('data/collections.json'),
  ]);
  const lists = await Promise.all(index.files.map((f) => getJson('data/recipes/' + f)));
  let photos = {};
  try { photos = (await getJson('data/photos.json')).photos || {}; } catch (e) { /* no photos yet */ }
  let nutrition = null;
  try { nutrition = await getJson('data/nutrition.json'); } catch (e) { /* calories just won't show */ }
  const recipes = lists.flat();

  const ingById = new Map(ingredients.map((i) => [i.id, i]));
  const recipeById = new Map(recipes.map((r) => [r.id, r]));
  const bannedRegexes = banned.patterns.map((p) => new RegExp(p, 'i'));

  return {
    ingredients,
    ingById,
    vocab,
    subs: subsFile.subs || {},
    bannedRegexes,
    recipes,
    recipeById,
    collections: collectionsFile.collections || [],
    photos,
    nutrition,
  };
}

/** True if the text mentions eggplant in any of its disguises. */
export function isBanned(text, bannedRegexes) {
  return bannedRegexes.some((rx) => rx.test(text));
}
