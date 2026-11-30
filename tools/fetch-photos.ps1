# Finds free-licence food photos on Wikimedia Commons, downloads a phone-sized copy, and records the credit.
# Plan file: JSON list of { "id": "<recipe id>", "file": "Exact_Commons_File.jpg" } or { "id": ..., "query": "search words" }
# Run:  powershell -ExecutionPolicy Bypass -File tools\fetch-photos.ps1 -Plan plan.json
# Output: images/recipes/<id>.jpg (max 800 px wide) and an entry in data/photos.json with author + licence.
param([Parameter(Mandatory = $true)][string]$Plan, [int]$DelaySeconds = 15, [int]$MaxWidth = 800, [switch]$Replace)
# Wikimedia only serves certain thumbnail widths cheaply; ask for one of those and shrink locally.
$ThumbWidth = 960

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$imgDir = Join-Path $root 'images\recipes'
New-Item -ItemType Directory -Force -Path $imgDir | Out-Null
$photosPath = Join-Path $root 'data\photos.json'
$ua = 'FridgeRaidRecipeApp/1.0 (personal offline recipe app)'
$enc = New-Object System.Text.UTF8Encoding($false)

$photos = [ordered]@{}
if (Test-Path $photosPath) {
  $existing = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($photosPath, [Text.Encoding]::UTF8))
  foreach ($p in $existing.photos.PSObject.Properties) { $photos[$p.Name] = $p.Value }
}

function Get-Api([string]$url) {
  for ($try = 1; $try -le 4; $try++) {
    try { return (Invoke-WebRequest -Uri $url -UserAgent $ua -UseBasicParsing -TimeoutSec 40).Content | ConvertFrom-Json }
    catch { Start-Sleep -Seconds (10 * $try) }
  }
  return $null
}
function Strip-Html([string]$s) { if (-not $s) { return '' }; return ([regex]::Replace($s, '<[^>]+>', '')).Trim() -replace '\s+', ' ' }

function Save-Photos {
  $out = [ordered]@{ why = 'Recipe photos from Wikimedia Commons. Each entry records the photographer and licence so the app can credit them.'; photos = $photos }
  [IO.File]::WriteAllText($photosPath, ($out | ConvertTo-Json -Depth 5), $enc)
}

function Save-Resized([string]$url, [string]$dest) {
  $tmp = [IO.Path]::GetTempFileName()
  $ok = $false
  for ($try = 1; $try -le 5 -and -not $ok; $try++) {
    try { Invoke-WebRequest -Uri $url -UserAgent $ua -UseBasicParsing -OutFile $tmp -TimeoutSec 60; $ok = $true }
    catch { Write-Host "    (busy, waiting $(60 * $try)s)"; Start-Sleep -Seconds (60 * $try) }
  }
  if (-not $ok) { throw "download failed: $url" }
  $img = [System.Drawing.Image]::FromFile($tmp)
  try {
    $w = [Math]::Min($MaxWidth, $img.Width); $h = [int]($img.Height * $w / $img.Width)
    $bmp = New-Object System.Drawing.Bitmap($w, $h)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = 'HighQualityBicubic'; $g.SmoothingMode = 'HighQuality'
    $g.DrawImage($img, 0, 0, $w, $h)
    $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
    $params = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]74)
    $bmp.Save($dest, $codec, $params)
    $g.Dispose(); $bmp.Dispose()
  } finally { $img.Dispose(); Remove-Item $tmp -ErrorAction SilentlyContinue }
}

$items = @((ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($Plan, [Text.Encoding]::UTF8))) | ForEach-Object { $_ })
$n = 0
foreach ($it in $items) {
  $n++
  if ($photos.Contains($it.id) -and -not $Replace) { Write-Host "  [$n] $($it.id): already has a photo"; continue }
  $title = $null
  if ($it.file) { $title = 'File:' + $it.file }
  else {
    # Try the main search, then any backups. Score each result by how many of the dish's key words
    # its title contains, skip things that obviously aren't food, and avoid reusing another recipe's photo.
    $used = @($photos.Values | ForEach-Object { $_.title })
    $queries = @($it.query) + @($it.fallback | Where-Object { $_ })
    foreach ($query in $queries) {
      $q = [uri]::EscapeDataString($query + ' filetype:bitmap')
      $s = Get-Api "https://commons.wikimedia.org/w/api.php?action=query&list=search&srnamespace=6&srlimit=25&format=json&srsearch=$q"
      $words = @(($query.ToLower() -split '[^a-z0-9]+') | Where-Object { $_.Length -ge 3 })
      $avoid = if ($it.avoid) { $it.avoid } else { '' }
      $best = $null; $bestScore = 0
      foreach ($r in $s.query.search) {
        $t = $r.title.ToLower() -replace '[_\-,()]', ' '
        if ($t -notmatch '\.(jpe?g|png)$') { continue }
        if ($t -match '\b(logo|map|diagram|icon|label|packag|poster|stamp|coin|cover|screenshot|seeds?|plantation|flower|field|farm|menu|sign|advert|box|bottle|can|tin|jar|recipe card)\b') { continue }
        if ($avoid -and $t -match $avoid) { continue }
        if ($used -contains ($r.title -replace '^File:', '')) { continue }
        $score = @($words | Where-Object { $t.Contains($_) }).Count
        if ($score -gt $bestScore) { $best = $r; $bestScore = $score }
      }
      Start-Sleep -Seconds $DelaySeconds
      $need = [Math]::Min(2, $words.Count)
      if ($best -and $bestScore -ge $need) { $title = $best.title; break }
      if ($best -and $bestScore -ge 1 -and -not $title) { $title = $best.title; Write-Host "    (weak match for '$query': $($best.title))" }
    }
  }
  if (-not $title) { Write-Host "  [$n] $($it.id): no photo found"; continue }
  $info = Get-Api ("https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=$ThumbWidth&format=json&titles=" + [uri]::EscapeDataString($title))
  $page = $info.query.pages.PSObject.Properties | Select-Object -First 1 -ExpandProperty Value
  $ii = $page.imageinfo | Select-Object -First 1
  if (-not $ii) { Write-Host "  [$n] $($it.id): couldn't read $title"; Start-Sleep -Seconds $DelaySeconds; continue }
  if ($ii.thumburl -notmatch '/thumb/' -and $ii.width -gt 500) {
    # smaller originals come back unscaled, and full originals are rate-limited hard; ask for a standard 500px copy
    Start-Sleep -Seconds 3
    $info = Get-Api ("https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=500&format=json&titles=" + [uri]::EscapeDataString($title))
    $page = $info.query.pages.PSObject.Properties | Select-Object -First 1 -ExpandProperty Value
    $ii = $page.imageinfo | Select-Object -First 1
  }
  $meta = $ii.extmetadata
  $licence = $meta.LicenseShortName.value
  if (-not $licence -or $licence -match 'fair use|non-free') { Write-Host "  [$n] $($it.id): skipped $title (licence: $licence)"; continue }
  $dest = Join-Path $imgDir "$($it.id).jpg"
  try { Save-Resized $ii.thumburl $dest } catch { Write-Host "  [$n] $($it.id): $($_.Exception.Message)"; continue }
  $photos[$it.id] = [ordered]@{
    file = "images/recipes/$($it.id).jpg"
    title = ($title -replace '^File:', '')
    author = (Strip-Html $meta.Artist.value)
    licence = $licence
    licenceUrl = $meta.LicenseUrl.value
    source = $ii.descriptionurl
  }
  Save-Photos
  Write-Host ("  [{0}] {1}: {2}  ({3}, {4} KB)" -f $n, $it.id, ($title -replace '^File:', ''), $licence, [int]((Get-Item $dest).Length / 1024))
  Start-Sleep -Seconds $DelaySeconds
}

Save-Photos
"photos on file: $($photos.Count)"
