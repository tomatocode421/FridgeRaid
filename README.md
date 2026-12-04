# Fridge Raid

Tell it what's in your fridge, and it suggests meals you can make. Works offline, with no accounts and no servers. Eggplant is banned for good.

## Use it on your phone

Live at **https://tomatocode421.github.io/FridgeRaid/**. Open it once with internet, add it to your home screen, and it works offline from then on (flight-mode tested).

**Publishing an update:** commit, then `git push`. GitHub Pages republishes within a minute or two. Phones pick up the new version quietly the next time the app is opened with internet, and show it the time after. If you rename or delete files, also bump `VERSION` in `sw.js`, and add any new `js/` file to its offline list (the validator checks this).

## Calories

Every recipe shows estimated calories, protein, fat and carbs per serve. They are worked out in the app from the ingredient list using rough per-100 g values in `data/nutrition.json` (optional ingredients are left out, deep-frying oil is mostly ignored). Check the sums with `tools
utrition-report.ps1`.

## Recipe and photo sources

The library has 792 recipes across 37 cuisines. 646 are adapted from the **Wikibooks Cookbook** (CC BY-SA 4.0), and the
rest are being moved over to open-licence versions bit by bit. Photos come from **Wikimedia Commons** and Creative Commons photos on Flickr (found through Openverse). See [CREDITS.md](CREDITS.md). To add more:

```powershell
powershell -ExecutionPolicy Bypass -File tools\fetch-wikibooks.ps1 -TitlesFile titles.txt -Out wb-batch
```
Convert the fetched text into recipe JSON (with a `source` entry, plus `"replaces"` to retire an older version), then add them:
```powershell
powershell -ExecutionPolicy Bypass -File tools\add-recipes.ps1 -From wb-batch-json
```
And fetch their photos (a JSON plan of `{ "id", "file" | "query" }`):
```powershell
powershell -ExecutionPolicy Bypass -File tools\fetch-photos.ps1 -Plan photos.json
```
Both fetch tools go slowly on purpose: Wikimedia limits how fast anyone can download.

## Start it on your PC

Double-click **`Start Fridge Raid.cmd`** in this folder. A black window opens and your browser shows the app.
Leave the black window open while you use the app, and close it when you're done.

Or, in PowerShell inside this folder:

```powershell
powershell -ExecutionPolicy Bypass -File tools\serve.ps1
```

## Check the recipes

```powershell
powershell -ExecutionPolicy Bypass -File tools\validate.ps1
```
This checks every recipe: required fields, every ingredient is in the master list, the diet labels are honest, and the **eggplant ban**. It prints `PASSED`, or lists each problem and fails.

```powershell
powershell -ExecutionPolicy Bypass -File tools\test-eggplant-ban.ps1
```
Proves the eggplant ban works by sneaking eggplant into a copy of the data and checking the validator catches it.

```powershell
powershell -ExecutionPolicy Bypass -File tools\coverage.ps1
```
Shows how balanced the library is (cuisines, meal types, serving sizes, difficulty, time, spice, diet).

## What's where

| Path | What it is |
|---|---|
| `index.html`, `css/`, `js/` | The app itself (plain HTML/CSS/JavaScript, no build step) |
| `data/recipes/*.json` | Recipes, one file per cuisine. New files must be listed in `data/recipes/index.json` |
| `data/ingredients.json` | Master ingredient list: ids, names, aliases, categories, staples, chilli heat |
| `data/substitutes.json` | General "use this instead" swaps (each recipe can also have its own `swaps`) |
| `data/vocab.json` | Allowed cuisines, meal types, units, diet rules, spice levels |
| `data/banned.json` | The eggplant ban word list (used by the validator and the app) |
| `tools/` | Local server, validator, eggplant test, coverage report |

## Recipe format

```json
{
  "id": "chicken-teriyaki-bowl",
  "name": "Sticky Chicken Teriyaki Bowl",
  "description": "One-line summary.",
  "cuisine": "Japanese",
  "mealType": ["dinner", "lunch"],
  "servings": 2,
  "prepMins": 10,
  "cookMins": 15,
  "difficulty": "easy",
  "spice": 0,
  "tags": ["quick"],
  "diet": ["dairy-free"],
  "ingredients": [
    { "item": "chicken-thigh", "qty": 400, "unit": "g" },
    { "item": "salt", "unit": "to taste" },
    { "item": "sesame-seeds", "qty": 1, "unit": "tsp", "optional": true, "note": "toasted" }
  ],
  "swaps": { "chicken-thigh": ["chicken-breast", "firm-tofu"] },
  "steps": ["...", "..."]
}
```
`spice` is 0 (none) to 3 (hot). Diet labels apply to the required ingredients; optional ones that break a label get flagged in the app ("skip for vegan").
