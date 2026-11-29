# Draws the Fridge Raid app icons (a fried egg on a tomato-red tile) using what comes with Windows.
# Run:  powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'icons'
New-Item -ItemType Directory -Force -Path $out | Out-Null

function New-RoundedPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

function Draw-Icon([int]$size, [string]$file, [bool]$fullBleed, [float]$eggScale) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::Transparent)
  $s = [float]$size

  # tile
  $tomato = [System.Drawing.Color]::FromArgb(255, 210, 83, 58)
  $tileBrush = New-Object System.Drawing.SolidBrush($tomato)
  if ($fullBleed) { $g.FillRectangle($tileBrush, 0, 0, $s, $s) }
  else { $tile = New-RoundedPath 0 0 $s $s ($s * 0.22); $g.FillPath($tileBrush, $tile) }

  # tea-towel check band along the top
  $check = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(70, 255, 255, 255))
  $band = $s * 0.075; $sq = $band / 2
  $top = if ($fullBleed) { $s * 0.12 } else { $s * 0.10 }
  for ($x = 0; $x -lt $s; $x += $sq * 2) {
    $g.FillRectangle($check, $x, $top, $sq, $sq)
    $g.FillRectangle($check, $x + $sq, $top + $sq, $sq, $sq)
  }

  # plate
  $cx = $s / 2; $cy = $s * 0.56; $pr = $s * 0.30 * $eggScale
  $plateShadow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(60, 60, 20, 10))
  $g.FillEllipse($plateShadow, $cx - $pr, $cy - $pr + $s * 0.02, $pr * 2, $pr * 2)
  $plate = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 108, 168, 196))
  $g.FillEllipse($plate, $cx - $pr, $cy - $pr, $pr * 2, $pr * 2)
  $rim = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 150, 196, 216), [float]($s * 0.014))
  $g.DrawEllipse($rim, $cx - $pr * 0.8, $cy - $pr * 0.8, $pr * 1.6, $pr * 1.6)

  # egg white (a few overlapping blobs for a wobbly fried-egg edge)
  $white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 255, 255))
  $er = $pr * 0.62
  $blobs = @(@(0, 0, 1.0), @(-0.35, -0.18, 0.7), @(0.38, -0.1, 0.68), @(0.15, 0.35, 0.66), @(-0.3, 0.28, 0.6))
  foreach ($b in $blobs) {
    $bx = $cx + $b[0] * $er; $by = $cy + $b[1] * $er; $br = $er * $b[2]
    $g.FillEllipse($white, $bx - $br, $by - $br, $br * 2, $br * 2)
  }
  # yolk
  $yr = $er * 0.42; $yx = $cx - $er * 0.08; $yy = $cy - $er * 0.06
  $yolk = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 246, 178, 40))
  $g.FillEllipse($yolk, $yx - $yr, $yy - $yr, $yr * 2, $yr * 2)
  $shine = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(200, 255, 236, 170))
  $g.FillEllipse($shine, $yx - $yr * 0.55, $yy - $yr * 0.6, $yr * 0.6, $yr * 0.45)

  $bmp.Save((Join-Path $out $file), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  "made icons/$file"
}

Draw-Icon 512 'icon-512.png' $false 1.0
Draw-Icon 192 'icon-192.png' $false 1.0
Draw-Icon 512 'icon-maskable-512.png' $true 0.8   # extra margin so phones can crop it to a circle
Draw-Icon 180 'apple-touch-icon.png' $true 0.9    # iPhones round the corners themselves
Draw-Icon 32 'favicon-32.png' $false 1.1
