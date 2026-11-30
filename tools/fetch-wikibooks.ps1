# Downloads the text (and lead photo name) of Wikibooks Cookbook recipes, slowly and politely.
# Wikibooks text is CC BY-SA 4.0: anything adapted from it must credit the page and keep the same licence.
# Run:  powershell -ExecutionPolicy Bypass -File tools\fetch-wikibooks.ps1 -TitlesFile titles.txt -Out <folder>
#       (titles.txt: one Wikibooks recipe name per line, without the "Cookbook:" prefix)
param([Parameter(Mandatory = $true)][string]$TitlesFile, [Parameter(Mandatory = $true)][string]$Out, [int]$DelaySeconds = 3)

$ErrorActionPreference = 'Stop'
$Titles = @([IO.File]::ReadAllLines($TitlesFile, [Text.Encoding]::UTF8) | Where-Object { $_.Trim() })
New-Item -ItemType Directory -Force -Path $Out | Out-Null
$ua = 'FridgeRaidRecipeApp/1.0 (personal offline recipe app)'
$i = 0
foreach ($t in $Titles) {
  $i++
  $page = 'Cookbook:' + $t
  $url = 'https://en.wikibooks.org/w/api.php?action=query&prop=extracts|pageimages|info&inprop=url&explaintext=1&exsectionformat=wiki&piprop=name&redirects=1&format=json&titles=' + [uri]::EscapeDataString($page)
  $tries = 0
  while ($true) {
    try {
      $res = Invoke-WebRequest -Uri $url -UserAgent $ua -UseBasicParsing -TimeoutSec 30
      $json = $res.Content | ConvertFrom-Json
      break
    } catch {
      $tries++
      if ($tries -ge 4) { Write-Host "  gave up on $t"; $json = $null; break }
      Start-Sleep -Seconds (10 * $tries)
    }
  }
  if ($json) {
    $p = $json.query.pages.PSObject.Properties | Select-Object -First 1 -ExpandProperty Value
    $safe = ($t -replace '[^A-Za-z0-9]+', '-').Trim('-').ToLower()
    $body = "TITLE: $($p.title)`nURL: $($p.fullurl)`nREVISION: $($p.lastrevid)`nIMAGE: $($p.pageimage)`n`n$($p.extract)"
    [IO.File]::WriteAllText((Join-Path $Out "$safe.txt"), $body, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host ("  [{0}/{1}] {2}  ({3} chars, image: {4})" -f $i, $Titles.Count, $t, $p.extract.Length, $p.pageimage)
  }
  Start-Sleep -Seconds $DelaySeconds
}
