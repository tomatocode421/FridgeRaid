# Works out calories per serve for every recipe (the same sums as js/nutrition.js)
# and lists anything that looks odd, so numbers can be sanity-checked.
#   powershell -ExecutionPolicy Bypass -File tools\nutrition-report.ps1          (summary + oddities)
#   powershell -ExecutionPolicy Bypass -File tools\nutrition-report.ps1 -All     (every recipe)
param([switch]$All)
$root = Split-Path $PSScriptRoot -Parent
$n = Get-Content "$root\data\nutrition.json" -Raw | ConvertFrom-Json
$per = @{}; $n.per100g.PSObject.Properties | % { $per[$_.Name] = $_.Value }
$dens = @{}; $n.density.PSObject.Properties | % { $dens[$_.Name] = [double]$_.Value }
$each = @{}; $n.each.PSObject.Properties | % { $each[$_.Name] = [double]$_.Value }
$ug = @{}; $n.unitGrams.PSObject.Properties | % { $h = @{}; $_.Value.PSObject.Properties | % { $h[$_.Name] = [double]$_.Value }; $ug[$_.Name] = $h }
$def = @{}; $n.defaults.PSObject.Properties | % { $def[$_.Name] = [double]$_.Value }
$fry = @($n.fryingOils)
$cf = @{}; $n.cookedFactor.PSObject.Properties | % { $cf[$_.Name] = [double]$_.Value }

function Grams($l) {
  if ($null -eq $l.qty -or $l.unit -eq 'to taste') { return 0 }
  $q = [double]$l.qty; $d = if ($dens.ContainsKey($l.item)) { $dens[$l.item] } else { 1 }
  switch ($l.unit) {
    'g' { return $q } 'kg' { return $q * 1000 } 'ml' { return $q * $d } 'l' { return $q * 1000 * $d }
    { $_ -in 'tsp', 'tbsp', 'cup' } { return $q * $def[$l.unit] * $d }
    'whole' { if ($each.ContainsKey($l.item)) { return $q * $each[$l.item] } else { return $q * $def['whole'] } }
    default { if ($ug.ContainsKey($l.item) -and $ug[$l.item].ContainsKey($l.unit)) { return $q * $ug[$l.item][$l.unit] } elseif ($def.ContainsKey($l.unit)) { return $q * $def[$l.unit] } else { return 0 } }
  }
}

$rows = @(); $missing = @{}
Get-ChildItem "$root\data\recipes\*.json" -Exclude index.json | % {
  foreach ($r in (Get-Content $_ -Raw | ConvertFrom-Json)) {
    $t = 0.0; $p = 0.0
    foreach ($l in $r.ingredients) {
      if ($l.optional) { continue }
      if (-not $per.ContainsKey($l.item)) { $missing[$l.item] = 1; continue }
      $g = Grams $l
      if ($fry -contains $l.item -and $g -ge 200) { $g *= 0.15 }
      if ($cf.ContainsKey($l.item) -and "$($l.note)" -match '\bcooked\b' -and "$($l.note)" -notmatch 'uncooked') { $g *= $cf[$l.item] }
      $t += $per[$l.item][0] * $g / 100; $p += $per[$l.item][1] * $g / 100
    }
    $s = [math]::Max(1, [int]$r.servings)
    $rows += [pscustomobject]@{ id = $r.id; meal = ($r.mealType -join ','); kcal = [math]::Round($t / $s); protein = [math]::Round($p / $s) }
  }
}
if ($missing.Count) { "No nutrition data for: $($missing.Keys -join ', ')" }
"$($rows.Count) recipes. Median kcal/serve: $(($rows | Sort-Object kcal)[[int]($rows.Count/2)].kcal)"
if ($All) { $rows | Sort-Object kcal | Format-Table -AutoSize | Out-String -Width 200 }
else {
  "Highest:"; $rows | Sort-Object kcal -Descending | Select-Object -First 25 | Format-Table -AutoSize | Out-String -Width 200
  "Lowest (excluding drinks):"; $rows | ? { $_.meal -notmatch 'drink' } | Sort-Object kcal | Select-Object -First 15 | Format-Table -AutoSize | Out-String -Width 200
}
