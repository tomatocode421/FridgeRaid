# Draws the Fridge Raid app icons: a real dish photo (the pavlova's fruit topping, cropped round like a plate)
# with a white rim, on a warm glossy orange tile. Uses only what comes with Windows.
# Photo: "Pavlova" by William Brawley, CC BY 2.0 (credited in CREDITS.md).
# Run:  powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'icons'
$photo = [System.Drawing.Image]::FromFile((Join-Path $root 'images\recipes\pavlova-wb.jpg'))
# the part of the photo to show inside the plate (centre and radius, in photo pixels)
$cx = 420; $cy = 225; $cr = 215

function New-RoundedPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90); $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90); $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure(); return $p
}

function Draw-Icon([int]$size, [string]$file, [bool]$fullBleed, [float]$plateScale) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
  $g.Clear([System.Drawing.Color]::Transparent)
  $s = [float]$size
  $tile = if ($fullBleed) { $p = New-Object System.Drawing.Drawing2D.GraphicsPath; $p.AddRectangle((New-Object System.Drawing.RectangleF 0, 0, $s, $s)); $p } else { New-RoundedPath 0 0 $s $s ($s * 0.225) }

  # warm orange-to-golden gradient tile
  $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush((New-Object System.Drawing.PointF 0, 0), (New-Object System.Drawing.PointF 0, $s),
    [System.Drawing.Color]::FromArgb(255, 255, 138, 61), [System.Drawing.Color]::FromArgb(255, 255, 200, 67))
  $g.FillPath($grad, $tile)
  # soft glossy highlight across the top
  $g.SetClip($tile)
  $shine = New-Object System.Drawing.Drawing2D.GraphicsPath
  $shine.AddEllipse(-$s * 0.25, -$s * 0.62, $s * 1.5, $s * 1.05)
  $sb = New-Object System.Drawing.Drawing2D.LinearGradientBrush((New-Object System.Drawing.PointF 0, 0), (New-Object System.Drawing.PointF 0, ($s * 0.45)),
    [System.Drawing.Color]::FromArgb(70, 255, 255, 255), [System.Drawing.Color]::FromArgb(0, 255, 255, 255))
  $g.FillPath($sb, $shine)

  # plate: soft shadow, white rim, then the photo cropped round
  $d = $s * $plateScale; $x = ($s - $d) / 2; $y = ($s - $d) / 2 - $s * 0.01
  for ($i = 6; $i -ge 1; $i--) {
    $o = $s * 0.006 * $i
    $shb = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(14, 120, 50, 0))
    $g.FillEllipse($shb, $x - $o * 0.4, $y + $o * 1.4, $d + $o * 0.8, $d + $o * 0.8)
  }
  $g.FillEllipse([System.Drawing.Brushes]::White, $x, $y, $d, $d)
  $rim = $d * 0.075
  $inner = New-Object System.Drawing.Drawing2D.GraphicsPath
  $inner.AddEllipse($x + $rim, $y + $rim, $d - 2 * $rim, $d - 2 * $rim)
  $g.SetClip($inner)
  $dest = New-Object System.Drawing.RectangleF ([float]($x + $rim)), ([float]($y + $rim)), ([float]($d - 2 * $rim)), ([float]($d - 2 * $rim))
  $src = New-Object System.Drawing.RectangleF ([float]($cx - $cr)), ([float]($cy - $cr)), ([float](2 * $cr)), ([float](2 * $cr))
  $g.DrawImage($photo, $dest, $src, [System.Drawing.GraphicsUnit]::Pixel)
  $g.ResetClip()
  # thin inner edge so the photo looks set into the plate
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(40, 0, 0, 0), [Math]::Max(1, $s * 0.004))
  $g.DrawEllipse($pen, $x + $rim, $y + $rim, $d - 2 * $rim, $d - 2 * $rim)

  $bmp.Save((Join-Path $out $file), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

Draw-Icon 512 'icon-512-v2.png' $false 0.74
Draw-Icon 192 'icon-192-v2.png' $false 0.74
Draw-Icon 512 'icon-maskable-512-v2.png' $true 0.6     # Android crops maskable icons, so keep the plate inside the safe zone
Draw-Icon 180 'apple-touch-icon-v2.png' $true 0.72     # iOS rounds the corners itself
Draw-Icon 32 'favicon-32-v2.png' $false 0.86
$photo.Dispose()
"icons written to $out"
