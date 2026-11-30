# Fridge Raid - recipe checker
# Run:  powershell -ExecutionPolicy Bypass -File tools\validate.ps1
# Exits with code 1 (and prints the problems) if anything is wrong.

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dataDir = Join-Path $root 'data'
$recipeDir = Join-Path $dataDir 'recipes'

$errors = New-Object System.Collections.Generic.List[string]
$warnings = New-Object System.Collections.Generic.List[string]
function Add-Problem([string]$msg) { $errors.Add($msg) }
function Add-Warning([string]$msg) { $warnings.Add($msg) }

function Read-JsonFile([string]$path) {
  try {
    $text = [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8)
    # Arrays come back unrolled; callers wrap list files in @( ) to get them back as a list.
    $obj = ConvertFrom-Json -InputObject $text
    return $obj
  } catch {
    Add-Problem ("Can't read " + $path + " - it's not valid JSON: " + $_.Exception.Message)
    return $null
  }
}
function Test-Has($obj, [string]$name) { return ($null -ne $obj) -and ($obj.PSObject.Properties.Name -contains $name) }
function Test-Number($v) { return ($v -is [int]) -or ($v -is [long]) -or ($v -is [double]) -or ($v -is [decimal]) }

# ---------- 1. EGGPLANT BAN (checked first, on the raw text of every data file) ----------
$banned = Read-JsonFile (Join-Path $dataDir 'banned.json')
$bannedRegexes = @()
foreach ($p in @($banned.patterns)) {
  $bannedRegexes += New-Object System.Text.RegularExpressions.Regex($p, [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
}
$eggplantHits = 0
Get-ChildItem $dataDir -Recurse -Filter *.json | Where-Object { $_.Name -ne 'banned.json' } | ForEach-Object {
  $lines = [IO.File]::ReadAllLines($_.FullName, [Text.Encoding]::UTF8)
  for ($i = 0; $i -lt $lines.Length; $i++) {
    foreach ($rx in $bannedRegexes) {
      $m = $rx.Match($lines[$i])
      if ($m.Success) {
        $eggplantHits++
        Add-Problem ("EGGPLANT BAN: '" + $m.Value + "' found in " + $_.Name + " line " + ($i + 1))
      }
    }
  }
}

# ---------- 2. Vocabulary ----------
$vocab = Read-JsonFile (Join-Path $dataDir 'vocab.json')
$cuisines = @($vocab.cuisines)
$mealTypes = @($vocab.mealTypes)
$difficulties = @($vocab.difficulties)
$diets = @($vocab.diets)
$units = @($vocab.units)
$unitlessOk = @($vocab.unitlessOk)
$categories = @($vocab.categories.PSObject.Properties.Name)

# ---------- 3. Ingredient master list ----------
$ingredients = @(Read-JsonFile (Join-Path $dataDir 'ingredients.json'))
$ingById = @{}
$aliasOwner = @{}
foreach ($ing in $ingredients) {
  $id = $ing.id
  if (-not $id -or $id -notmatch '^[a-z0-9]+(-[a-z0-9]+)*$') { Add-Problem ("Ingredient has a bad id: '" + $id + "'"); continue }
  if ($ingById.ContainsKey($id)) { Add-Problem ("Ingredient id used twice: " + $id) }
  $ingById[$id] = $ing
  if (-not $ing.name) { Add-Problem ("Ingredient " + $id + " has no name") }
  if ($categories -notcontains $ing.category) { Add-Problem ("Ingredient " + $id + " has unknown category '" + $ing.category + "'") }
  if (-not (Test-Has $ing 'staple') -or ($ing.staple -isnot [bool])) { Add-Problem ("Ingredient " + $id + " needs staple: true/false") }
  if ((Test-Has $ing 'heat') -and (@('pure', 'base') -notcontains $ing.heat)) { Add-Problem ("Ingredient " + $id + " heat must be 'pure' or 'base'") }
  $names = @($ing.name.ToLower()) + @($ing.aliases | ForEach-Object { $_.ToLower() })
  foreach ($n in $names) {
    if ($aliasOwner.ContainsKey($n) -and $aliasOwner[$n] -ne $id) {
      Add-Problem ("The name/alias '" + $n + "' is used by both " + $aliasOwner[$n] + " and " + $id)
    }
    $aliasOwner[$n] = $id
  }
}

# ---------- 4. Substitutes ----------
$subsFile = Read-JsonFile (Join-Path $dataDir 'substitutes.json')
foreach ($prop in $subsFile.subs.PSObject.Properties) {
  if (-not $ingById.ContainsKey($prop.Name)) { Add-Problem ("substitutes.json: unknown ingredient '" + $prop.Name + "'") }
  foreach ($s in @($prop.Value)) {
    if (-not $ingById.ContainsKey($s)) { Add-Problem ("substitutes.json: '" + $prop.Name + "' lists unknown substitute '" + $s + "'") }
    if ($s -eq $prop.Name) { Add-Problem ("substitutes.json: '" + $s + "' lists itself") }
  }
}

# ---------- 5. Recipe file index ----------
$index = Read-JsonFile (Join-Path $recipeDir 'index.json')
$listed = @($index.files)
$onDisk = @(Get-ChildItem $recipeDir -Filter *.json | Where-Object { $_.Name -ne 'index.json' } | ForEach-Object { $_.Name })
foreach ($f in $onDisk) { if ($listed -notcontains $f) { Add-Problem ("Recipe file " + $f + " exists but isn't listed in data/recipes/index.json") } }
foreach ($f in $listed) { if ($onDisk -notcontains $f) { Add-Problem ("data/recipes/index.json lists " + $f + " but that file doesn't exist") } }

# ---------- 5b. Offline file list in sw.js ----------
$swPath = Join-Path $root 'sw.js'
if (Test-Path $swPath) {
  $sw = [IO.File]::ReadAllText($swPath, [Text.Encoding]::UTF8)
  $m = [regex]::Match($sw, 'BEGIN CORE FILES([\s\S]*?)END CORE FILES')
  if (-not $m.Success) { Add-Problem "sw.js: can't find the BEGIN/END CORE FILES markers" }
  else {
    foreach ($f in [regex]::Matches($m.Groups[1].Value, "'([^']+)'")) {
      $p = $f.Groups[1].Value
      if ($p -eq './') { continue }
      if (-not (Test-Path (Join-Path $root $p))) { Add-Problem ("sw.js lists '" + $p + "' for offline use, but that file doesn't exist") }
    }
    foreach ($js in Get-ChildItem (Join-Path $root 'js') -Filter *.js) {
      if ($m.Groups[1].Value -notmatch [regex]::Escape("'js/" + $js.Name + "'")) { Add-Problem ("js/" + $js.Name + " isn't in sw.js's offline list, so the app would break offline") }
    }
  }
}

# ---------- 5c. Photos: every one needs its file and a credit ----------
$photosPath = Join-Path $dataDir 'photos.json'
$photoIds = @()
if (Test-Path $photosPath) {
  $photosFile = Read-JsonFile $photosPath
  foreach ($p in $photosFile.photos.PSObject.Properties) {
    $photoIds += $p.Name
    $v = $p.Value
    if (-not $v.file -or -not (Test-Path (Join-Path $root $v.file))) { Add-Problem ("photos.json: photo for '" + $p.Name + "' is missing its image file") }
    if (-not $v.licence) { Add-Problem ("photos.json: photo for '" + $p.Name + "' has no licence") }
    if (-not $v.source) { Add-Problem ("photos.json: photo for '" + $p.Name + "' has no source link") }
  }
}

# ---------- 6. Recipes ----------
function Test-DietRule($dietName, $ingId) {
  $rule = $vocab.dietRules.$dietName
  if ($null -eq $rule) { return $true }
  if (@($rule.exceptItems) -contains $ingId) { return $true }
  if (@($rule.items) -contains $ingId) { return $false }
  $cat = $ingById[$ingId].category
  if (@($rule.categories) -contains $cat) { return $false }
  return $true
}

$recipeIds = @{}
$recipeCount = 0
foreach ($file in $listed) {
  $path = Join-Path $recipeDir $file
  if (-not (Test-Path $path)) { continue }
  $recipes = @(Read-JsonFile $path)
  foreach ($r in $recipes) {
    $recipeCount++
    $rid = $r.id
    $where = $file + " > " + $rid
    if (-not $rid -or $rid -notmatch '^[a-z0-9]+(-[a-z0-9]+)*$') { Add-Problem ($file + ": recipe has a bad id '" + $rid + "'"); continue }
    if ($recipeIds.ContainsKey($rid)) { Add-Problem ("Recipe id used twice: " + $rid + " (" + $recipeIds[$rid] + " and " + $file + ")") }
    $recipeIds[$rid] = $file

    foreach ($field in @('name', 'description', 'cuisine', 'mealType', 'servings', 'prepMins', 'cookMins', 'difficulty', 'spice', 'tags', 'diet', 'ingredients', 'steps')) {
      if (-not (Test-Has $r $field)) { Add-Problem ($where + ": missing '" + $field + "'") }
    }
    if ($cuisines -notcontains $r.cuisine) { Add-Problem ($where + ": unknown cuisine '" + $r.cuisine + "'") }
    $mt = @($r.mealType)
    if ($mt.Count -eq 0) { Add-Problem ($where + ": needs at least one mealType") }
    foreach ($m in $mt) { if ($mealTypes -notcontains $m) { Add-Problem ($where + ": unknown mealType '" + $m + "'") } }
    if (-not ($r.servings -is [int]) -or $r.servings -lt 1) { Add-Problem ($where + ": servings must be a whole number of 1 or more") }
    foreach ($t in @('prepMins', 'cookMins')) {
      $v = $r.$t
      if (-not (Test-Number $v) -or $v -lt 0) { Add-Problem ($where + ": " + $t + " must be 0 or more") }
    }
    if ($difficulties -notcontains $r.difficulty) { Add-Problem ($where + ": unknown difficulty '" + $r.difficulty + "'") }
    if (-not ($r.spice -is [int]) -or $r.spice -lt 0 -or $r.spice -gt 3) { Add-Problem ($where + ": spice must be 0, 1, 2 or 3") }
    foreach ($d in @($r.diet)) { if ($diets -notcontains $d) { Add-Problem ($where + ": unknown diet '" + $d + "'") } }
    if ((Test-Has $r 'emoji') -and (-not ($r.emoji -is [string]) -or $r.emoji.Length -gt 12)) { Add-Problem ($where + ": emoji should be a single emoji") }
    if (-not (Test-Has $r 'emoji')) { Add-Warning ($where + ": no emoji (the app will use a generic plate)") }
    if ((Test-Has $r 'tip') -and (-not ($r.tip -is [string]) -or $r.tip.Trim().Length -lt 5)) { Add-Problem ($where + ": tip is empty or too short") }

    $ings = @($r.ingredients)
    if ($ings.Count -lt 2) { Add-Problem ($where + ": needs at least 2 ingredients") }
    $used = @{}
    $hasHeat = $false
    foreach ($ing in $ings) {
      $item = $ing.item
      if (-not $ingById.ContainsKey($item)) { Add-Problem ($where + ": ingredient '" + $item + "' isn't in data/ingredients.json"); continue }
      if ($used.ContainsKey($item)) { Add-Problem ($where + ": ingredient '" + $item + "' is listed twice") }
      $used[$item] = $true
      if ($units -notcontains $ing.unit) { Add-Problem ($where + ": '" + $item + "' has unknown unit '" + $ing.unit + "'") }
      if (Test-Has $ing 'qty') {
        if (-not (Test-Number $ing.qty) -or $ing.qty -le 0) { Add-Problem ($where + ": '" + $item + "' qty must be a number above 0") }
      } elseif ($unitlessOk -notcontains $ing.unit) {
        Add-Problem ($where + ": '" + $item + "' needs a qty (only 'to taste' or 'pinch' can skip it)")
      }
      if ((Test-Has $ing 'optional') -and ($ing.optional -isnot [bool])) { Add-Problem ($where + ": '" + $item + "' optional must be true/false") }
      if (Test-Has $ingById[$item] 'heat') { $hasHeat = $true }
      foreach ($d in @($r.diet)) {
        if (-not (Test-DietRule $d $item)) {
          if ($ing.optional -eq $true) { Add-Warning ($where + ": optional '" + $item + "' isn't " + $d + " (the app will flag it)") }
          else { Add-Problem ($where + ": labelled " + $d + " but uses '" + $item + "'") }
        }
      }
    }
    if ($r.spice -ge 2 -and -not $hasHeat) { Add-Warning ($where + ": rated spicy but has no chilli-type ingredient for the spice control to adjust") }

    if (Test-Has $r 'swaps') {
      foreach ($sp in $r.swaps.PSObject.Properties) {
        if (-not $used.ContainsKey($sp.Name)) { Add-Problem ($where + ": swap for '" + $sp.Name + "' but the recipe doesn't use it") }
        foreach ($alt in @($sp.Value)) {
          if (-not $ingById.ContainsKey($alt)) { Add-Problem ($where + ": swap option '" + $alt + "' isn't in data/ingredients.json") }
          if ($alt -eq $sp.Name) { Add-Problem ($where + ": '" + $alt + "' is listed as a swap for itself") }
        }
      }
    }
    if (Test-Has $r 'source') {
      foreach ($k in @('site', 'title', 'url', 'licence')) { if (-not $r.source.$k) { Add-Problem ($where + ": source is missing '" + $k + "'") } }
    }
    $steps = @($r.steps)
    if ($steps.Count -lt 1) { Add-Problem ($where + ": needs at least one step") }
    foreach ($s in $steps) { if (-not ($s -is [string]) -or $s.Trim().Length -lt 5) { Add-Problem ($where + ": has an empty or very short step") } }
  }
}

foreach ($photoId in $photoIds) { if (-not $recipeIds.ContainsKey($photoId)) { Add-Problem ("photos.json has a photo for '" + $photoId + "' but there's no recipe with that id") } }

# ---------- Report ----------
Write-Host ""
Write-Host ("Checked " + $recipeCount + " recipes and " + $ingredients.Count + " ingredients.")
if ($eggplantHits -eq 0) { Write-Host "Eggplant check: none found. Good." -ForegroundColor Green }
foreach ($w in $warnings) { Write-Host ("  note: " + $w) -ForegroundColor DarkYellow }
if ($errors.Count -gt 0) {
  Write-Host ""
  Write-Host ("FAILED - " + $errors.Count + " problem(s):") -ForegroundColor Red
  foreach ($e in $errors) { Write-Host ("  x " + $e) -ForegroundColor Red }
  exit 1
}
Write-Host "PASSED - all recipes look good." -ForegroundColor Green
exit 0
