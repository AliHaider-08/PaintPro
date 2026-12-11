Add-Type -AssemblyName System.Drawing
$assetPath = Join-Path (Get-Location) 'assets'
[System.IO.Directory]::CreateDirectory($assetPath) | Out-Null
$bitmap = New-Object System.Drawing.Bitmap 256,256
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.Clear([System.Drawing.ColorTranslator]::FromHtml('#214247'))
$brush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#44A1A4'))
$whiteBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#EAF8F7'))
$pen = New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml('#EAF8F7')),10
$graphics.DrawArc($pen,76,43,104,109,180,180)
$graphics.FillRectangle($brush,64,97,128,16)
$polygon = [System.Drawing.Point[]] @([System.Drawing.Point]::new(73,121),[System.Drawing.Point]::new(183,121),[System.Drawing.Point]::new(169,210),[System.Drawing.Point]::new(87,210))
$graphics.FillPolygon($whiteBrush,$polygon)
$graphics.FillRectangle($brush,104,142,48,11)
$graphics.FillRectangle($brush,104,164,48,11)
$bitmap.Save((Join-Path $assetPath 'icon.png'),[System.Drawing.Imaging.ImageFormat]::Png)
$memory = New-Object System.IO.MemoryStream
$bitmap.Save($memory,[System.Drawing.Imaging.ImageFormat]::Png)
$png = $memory.ToArray()
$stream = [System.IO.File]::Create((Join-Path $assetPath 'icon.ico'))
$writer = New-Object System.IO.BinaryWriter $stream
$writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]1)
$writer.Write([byte]0); $writer.Write([byte]0); $writer.Write([byte]0); $writer.Write([byte]0)
$writer.Write([uint16]1); $writer.Write([uint16]32); $writer.Write([uint32]$png.Length); $writer.Write([uint32]22); $writer.Write($png)
$writer.Close(); $stream.Dispose(); $memory.Dispose(); $graphics.Dispose(); $bitmap.Dispose(); $brush.Dispose(); $whiteBrush.Dispose(); $pen.Dispose()
