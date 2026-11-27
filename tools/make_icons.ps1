# NiDu uygulama simgeleri (PWA): public/icons/ içine PNG üretir. Windows System.Drawing ile, ek paket yok.
# Kullanım: powershell -ExecutionPolicy Bypass -File tools/make_icons.ps1
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'public\icons'
New-Item -ItemType Directory -Force $out | Out-Null

function New-Icon([int]$size, [string]$file, [double]$safe) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'; $g.InterpolationMode = 'HighQualityBicubic'
  $rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
  # arka plan: koyu mor → pembe çapraz geçiş (oyun salonu renkleri)
  $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, [System.Drawing.Color]::FromArgb(255, 32, 12, 70), [System.Drawing.Color]::FromArgb(255, 150, 30, 120), 45.0)
  $g.FillRectangle($bg, $rect)
  # ortada futbol topu (beyaz top + beşgenler)
  $r = $size * 0.21 * $safe
  $cx = $size * 0.5; $cy = $size * (0.5 + 0.17 * $safe)
  $glow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(45, 94, 231, 255))
  $g.FillEllipse($glow, $cx - $r * 1.35, $cy - $r * 1.35, $r * 2.7, $r * 2.7)
  $g.FillEllipse((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)), $cx - $r, $cy - $r, $r * 2, $r * 2)
  $dark = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 40, 20, 70))
  function Pent($x, $y, $rad, $rot) {
    $pts = for ($k = 0; $k -lt 5; $k++) { $a = $rot + $k * 2 * [Math]::PI / 5; New-Object System.Drawing.PointF([single]($x + $rad * [Math]::Sin($a)), [single]($y - $rad * [Math]::Cos($a))) }
    $g.FillPolygon($dark, [System.Drawing.PointF[]]$pts)
  }
  # kenardaki beşgenler topun dışına taşmasın
  $clip = New-Object System.Drawing.Drawing2D.GraphicsPath; $clip.AddEllipse([single]($cx - $r), [single]($cy - $r), [single]($r * 2), [single]($r * 2)); $g.SetClip($clip)
  Pent $cx $cy ($r * 0.36) 0
  for ($k = 0; $k -lt 5; $k++) { $a = $k * 2 * [Math]::PI / 5; Pent ($cx + $r * 0.86 * [Math]::Sin($a)) ($cy - $r * 0.86 * [Math]::Cos($a)) ($r * 0.24) ([Math]::PI) }
  $g.SetClip((New-Object System.Drawing.Rectangle(0, 0, $size, $size)))
  $ring = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 40, 20, 70), [single]($size * 0.012))
  $g.DrawEllipse($ring, $cx - $r, $cy - $r, $r * 2, $r * 2)
  # "NiDu" yazısı: Ni pembe-beyaz, Du açık mavi
  $fontSize = [single]($size * 0.27 * $safe)
  $font = New-Object System.Drawing.Font('Trebuchet MS', $fontSize, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $fmt = [System.Drawing.StringFormat]::GenericTypographic.Clone(); $fmt.LineAlignment = 'Center'
  $w1 = $g.MeasureString('Ni', $font, 10000, $fmt).Width; $w2 = $g.MeasureString('Du', $font, 10000, $fmt).Width
  $tx = ($size - ($w1 + $w2)) / 2; $ty = $size * (0.5 - 0.2 * $safe)
  $shadow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(120, 0, 0, 0))
  $g.DrawString('Ni', $font, $shadow, $tx + $size * 0.008, $ty + $size * 0.012, $fmt)
  $g.DrawString('Du', $font, $shadow, $tx + $w1 + $size * 0.008, $ty + $size * 0.012, $fmt)
  $g.DrawString('Ni', $font, (New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 182, 230))), $tx, $ty, $fmt)
  $g.DrawString('Du', $font, (New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 150, 240, 255))), $tx + $w1, $ty, $fmt)
  $g.Dispose()
  $bmp.Save((Join-Path $out $file), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}
New-Icon 512 'icon-512.png' 1.0
New-Icon 192 'icon-192.png' 1.0
New-Icon 180 'apple-touch-icon.png' 1.0
# "maskable": telefon simgeyi daire/yuvarlak kare kesebilir; içerik ortadaki güvenli alanda kalsın
New-Icon 512 'icon-maskable-512.png' 0.78
Get-ChildItem $out | Select-Object Name, Length
