# Proves the eggplant ban works: copies the data to a temp folder, sneaks eggplant in
# a few different ways, and checks the validator FAILS every time.
# Run:  powershell -ExecutionPolicy Bypass -File tools\test-eggplant-ban.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$sneaky = @(
  @{ label = 'eggplant as a step word';   find = 'Toast the sourdough'; replace = 'Grill some eggplant, then toast the sourdough' },
  @{ label = 'aubergine in a description'; find = 'at home in ten minutes'; replace = 'with Aubergine, at home in ten minutes' },
  @{ label = 'brinjal as a note';          find = '"note": "whites only'; replace = '"note": "brinjal, whites only' },
  @{ label = 'baba ganoush in a name';     find = '"name": "Anzac Biscuits"'; replace = '"name": "Baba Ganoush Biscuits"' }
)
$allCaught = $true
foreach ($case in $sneaky) {
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('fridgeraid-test-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tmp | Out-Null
  Copy-Item (Join-Path $root 'data') (Join-Path $tmp 'data') -Recurse
  Copy-Item (Join-Path $root 'tools') (Join-Path $tmp 'tools') -Recurse
  $file = Join-Path $tmp 'data\recipes\australian.json'
  $text = [IO.File]::ReadAllText($file, [Text.Encoding]::UTF8)
  if ($text.IndexOf($case.find) -lt 0) { Write-Host ("  ? test setup broken for: " + $case.label) -ForegroundColor Yellow; $allCaught = $false; continue }
  $text = $text.Replace($case.find, $case.replace)
  [IO.File]::WriteAllText($file, $text, (New-Object System.Text.UTF8Encoding($false)))
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $tmp 'tools\validate.ps1') *> $null
  $code = $LASTEXITCODE
  Remove-Item $tmp -Recurse -Force
  if ($code -eq 1) { Write-Host ("  caught: " + $case.label) -ForegroundColor Green }
  else { Write-Host ("  MISSED: " + $case.label) -ForegroundColor Red; $allCaught = $false }
}
if ($allCaught) { Write-Host "Eggplant ban test PASSED." -ForegroundColor Green; exit 0 }
Write-Host "Eggplant ban test FAILED." -ForegroundColor Red; exit 1
