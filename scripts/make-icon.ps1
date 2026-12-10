Add-Type -AssemblyName System.Drawing

$size = 256
$bmp = New-Object System.Drawing.Bitmap($size, $size)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)

# rounded square with a diagonal gradient
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$r = 56
$rect = New-Object System.Drawing.Rectangle(8, 8, ($size - 16), ($size - 16))
$d = $r * 2
$path.AddArc($rect.X, $rect.Y, $d, $d, 180, 90)
$path.AddArc($rect.Right - $d, $rect.Y, $d, $d, 270, 90)
$path.AddArc($rect.Right - $d, $rect.Bottom - $d, $d, $d, 0, 90)
$path.AddArc($rect.X, $rect.Bottom - $d, $d, $d, 90, 90)
$path.CloseFigure()

$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  (New-Object System.Drawing.Point(8, 8)),
  (New-Object System.Drawing.Point(($size - 8), ($size - 8))),
  [System.Drawing.Color]::FromArgb(255, 63, 125, 255),
  [System.Drawing.Color]::FromArgb(255, 161, 59, 255))
$g.FillPath($brush, $path)

# play triangle
$tri = New-Object System.Drawing.Drawing2D.GraphicsPath
$tri.AddPolygon(@(
  (New-Object System.Drawing.PointF(100, 78)),
  (New-Object System.Drawing.PointF(100, 178)),
  (New-Object System.Drawing.PointF(186, 128))
))
$white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
$g.FillPath($white, $tri)

$g.Dispose()

$pngPath = Join-Path (Get-Location) "build\icon.png"
New-Item -ItemType Directory -Force (Join-Path (Get-Location) "build") | Out-Null
$bmp.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

# wrap the PNG in an ICO container
$png = [System.IO.File]::ReadAllBytes($pngPath)
$icoPath = Join-Path (Get-Location) "build\icon.ico"
$fs = [System.IO.File]::Create($icoPath)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([UInt16]0)             # reserved
$bw.Write([UInt16]1)             # type: icon
$bw.Write([UInt16]1)             # image count
$bw.Write([Byte]0)               # width 256
$bw.Write([Byte]0)               # height 256
$bw.Write([Byte]0)               # palette
$bw.Write([Byte]0)               # reserved
$bw.Write([UInt16]1)             # color planes
$bw.Write([UInt16]32)            # bpp
$bw.Write([UInt32]$png.Length)   # bytes in resource
$bw.Write([UInt32]22)            # offset
$bw.Write($png)
$bw.Flush(); $bw.Close(); $fs.Close()

Write-Output ("icon: " + $icoPath + " " + (Get-Item $icoPath).Length + " bytes")
