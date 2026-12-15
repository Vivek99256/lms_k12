param([string]$out, [string]$list)
$imgs = $list -split ","
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap 1920,1080
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = 'HighQualityBicubic'
for ($i=0; $i -lt $imgs.Count; $i++) {
  $im = [System.Drawing.Image]::FromFile((Resolve-Path $imgs[$i]).Path)
  $g.DrawImage($im, ($i % 2) * 960, [math]::Floor($i / 2) * 540, 960, 540)
  $im.Dispose()
}
$g.Dispose(); $bmp.Save((Join-Path (Get-Location) $out), [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
