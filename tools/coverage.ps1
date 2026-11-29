# Fridge Raid - recipe coverage report
# Run:  powershell -ExecutionPolicy Bypass -File tools\coverage.ps1
# Shows how balanced the library is across cuisines, meal types, sizes, difficulty, time, spice and diet.

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dataDir = Join-Path $root 'data'
function Read-JsonFile([string]$path) { return (ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($path, [Text.Encoding]::UTF8))) }

$vocab = Read-JsonFile (Join-Path $dataDir 'vocab.json')
$index = Read-JsonFile (Join-Path $dataDir 'recipes\index.json')
$recipes = @()
foreach ($f in @($index.files)) { $recipes += @(Read-JsonFile (Join-Path $dataDir ('recipes\' + $f))) }
$total = $recipes.Count

function Show-Section([string]$title, [string[]]$keys, [scriptblock]$counter) {
  Write-Host ""
  Write-Host $title -ForegroundColor Cyan
  $max = 1
  $counts = [ordered]@{}
  foreach ($k in $keys) { $c = & $counter $k; $counts[$k] = $c; if ($c -gt $max) { $max = $c } }
  foreach ($k in $counts.Keys) {
    $c = $counts[$k]
    $bar = ''.PadLeft([int][math]::Ceiling(30 * $c / $max), [char]0x2588)
    if ($c -eq 0) { $bar = '-' }
    $colour = 'Gray'; if ($c -eq 0) { $colour = 'DarkYellow' }
    Write-Host ("  {0,-18} {1,4}  {2}" -f $k, $c, $bar) -ForegroundColor $colour
  }
}

Write-Host ("Fridge Raid recipe coverage - " + $total + " recipes") -ForegroundColor Green

Show-Section 'Cuisine' $vocab.cuisines { param($k) @($recipes | Where-Object { $_.cuisine -eq $k }).Count }
Show-Section 'Meal type (a recipe can count in several)' $vocab.mealTypes { param($k) @($recipes | Where-Object { @($_.mealType) -contains $k }).Count }
$scaleLabels = @($vocab.scales | ForEach-Object { $_.id })
Show-Section 'Serves' $scaleLabels { param($k) $s = $vocab.scales | Where-Object { $_.id -eq $k }; @($recipes | Where-Object { $_.servings -ge $s.min -and $_.servings -le $s.max }).Count }
Show-Section 'Difficulty' $vocab.difficulties { param($k) @($recipes | Where-Object { $_.difficulty -eq $k }).Count }
$bands = @('15 min or less', '16-30 min', '31-60 min', 'over 1 hour')
Show-Section 'Total time' $bands { param($k)
  @($recipes | Where-Object {
    $t = $_.prepMins + $_.cookMins
    switch ($k) { '15 min or less' { $t -le 15 } '16-30 min' { $t -gt 15 -and $t -le 30 } '31-60 min' { $t -gt 30 -and $t -le 60 } default { $t -gt 60 } }
  }).Count }
$spiceKeys = @(0, 1, 2, 3 | ForEach-Object { $vocab.spiceRatings[$_] })
Show-Section 'Spice' $spiceKeys { param($k) $lvl = [array]::IndexOf(@($vocab.spiceRatings), $k); @($recipes | Where-Object { $_.spice -eq $lvl }).Count }
Show-Section 'Diet labels' $vocab.diets { param($k) @($recipes | Where-Object { @($_.diet) -contains $k }).Count }

$missing = @($vocab.cuisines | Where-Object { $c = $_; -not ($recipes | Where-Object { $_.cuisine -eq $c }) })
Write-Host ""
if ($missing.Count -gt 0) { Write-Host ("Cuisines with no recipes yet: " + ($missing -join ', ')) -ForegroundColor DarkYellow }
