# Adds a batch of new recipes to the library.
# Put new recipes in a folder as <cuisine>.json files (each a JSON list of recipes, e.g. thai.json),
# then run:  powershell -ExecutionPolicy Bypass -File tools\add-recipes.ps1 -From <folder>
# Recipes are appended to the matching file in data/recipes (created if new), index.json is updated,
# and the validator runs at the end.
param([Parameter(Mandatory = $true)][string]$From)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$recipeDir = Join-Path $root 'data\recipes'
$enc = New-Object System.Text.UTF8Encoding($false)
$added = 0

# A new recipe can say "replaces": ["old-id", ...] to retire older versions of the same dish.
function Remove-RecipeById([string]$id) {
  foreach ($file in Get-ChildItem $recipeDir -Filter *.json | Where-Object { $_.Name -ne 'index.json' }) {
    $text = [IO.File]::ReadAllText($file.FullName, [Text.Encoding]::UTF8).Replace("`r`n", "`n")
    $rx = New-Object System.Text.RegularExpressions.Regex('(?ms)^  \{\s*\n\s*"id": "' + [regex]::Escape($id) + '",.*?^  \}(,[ \t]*\n)?')
    if ($rx.IsMatch($text)) {
      $text = $rx.Replace($text, '', 1)
      $text = [regex]::Replace($text, ',\s*\n\]', "`n]")
      if ($text -match '^\s*\[\s*\]\s*$') { Remove-Item $file.FullName; "  - removed $id (and its now-empty $($file.Name))" }
      else { [IO.File]::WriteAllText($file.FullName, $text, $enc); "  - retired $id from $($file.Name)" }
      return
    }
  }
  "  ! couldn't find $id to retire"
}

Get-ChildItem $From -Filter *.json | Sort-Object Name | ForEach-Object {
  $newText = [IO.File]::ReadAllText($_.FullName, [Text.Encoding]::UTF8).Trim()
  foreach ($m in [regex]::Matches($newText, '"replaces":\s*\[([^\]]*)\]')) {
    foreach ($old in [regex]::Matches($m.Groups[1].Value, '"([^"]+)"')) { Remove-RecipeById $old.Groups[1].Value }
  }
  $newText = [regex]::Replace($newText, '"replaces":\s*\[[^\]]*\],\s*', '')
  # every Wikibooks-based recipe carries its licence and authorship with it
  $newText = $newText.Replace('"source": { "site": "Wikibooks Cookbook",', '"source": { "site": "Wikibooks Cookbook", "authors": "Wikibooks contributors", "licence": "CC BY-SA 4.0",')
  ConvertFrom-Json -InputObject $newText | Out-Null   # stop early if the batch file isn't valid JSON
  if (-not $newText.StartsWith('[') -or -not $newText.EndsWith(']')) { throw "$($_.Name) must be a JSON list: [ ... ]" }
  $count = ([regex]::Matches($newText, '"id":')).Count
  $added += $count
  $target = Join-Path $recipeDir $_.Name
  if (Test-Path $target) {
    $old = [IO.File]::ReadAllText($target, [Text.Encoding]::UTF8).TrimEnd()
    $old = $old.Substring(0, $old.Length - 1).TrimEnd()      # drop the closing ]
    $inner = $newText.Substring(1).TrimStart()               # drop the opening [
    [IO.File]::WriteAllText($target, $old + ",`n  " + $inner + "`n", $enc)
    "  + $count  $($_.Name)"
  } else {
    [IO.File]::WriteAllText($target, $newText + "`n", $enc)
    "  + $count  $($_.Name) (new cuisine file)"
  }
}

# keep index.json in step with the files on disk (existing order first, new files after)
$indexPath = Join-Path $recipeDir 'index.json'
$index = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($indexPath, [Text.Encoding]::UTF8))
$files = New-Object System.Collections.Generic.List[string]
foreach ($f in $index.files) { if (Test-Path (Join-Path $recipeDir $f)) { $files.Add($f) } }
Get-ChildItem $recipeDir -Filter *.json | Where-Object { $_.Name -ne 'index.json' } | Sort-Object Name | ForEach-Object { if (-not $files.Contains($_.Name)) { $files.Add($_.Name) } }
$lines = ($files | ForEach-Object { '    "' + $_ + '"' }) -join ",`n"
$json = "{`n  `"why`": `"$($index.why)`",`n  `"files`": [`n$lines`n  ]`n}`n"
[IO.File]::WriteAllText($indexPath, $json, $enc)

"Added $added recipes."
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'validate.ps1')
exit $LASTEXITCODE
