$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$assets = Join-Path $PSScriptRoot '../assets'

# Use the emblem to the left of the divider in the same logo used on invoices.
# The white tile keeps the navy and red visible on dark Windows themes.
$logo = [System.Drawing.Image]::FromFile((Join-Path $assets 'adnan-paint-store.png'))
$tile = [System.Drawing.Bitmap]::new(768, 768)
$canvas = [System.Drawing.Graphics]::FromImage($tile)
$outline = [System.Drawing.Drawing2D.GraphicsPath]::new()
$edge = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(222, 227, 238), 5)
try {
    $outline.AddArc(3, 3, 320, 320, 180, 90)
    $outline.AddArc(444, 3, 320, 320, 270, 90)
    $outline.AddArc(444, 444, 320, 320, 0, 90)
    $outline.AddArc(3, 444, 320, 320, 90, 90)
    $outline.CloseFigure()
    $canvas.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $canvas.FillPath([System.Drawing.Brushes]::White, $outline)
    $canvas.DrawImage($logo, [System.Drawing.Rectangle]::new(4, 110, 760, 560),
        36, 100, 760, 560, [System.Drawing.GraphicsUnit]::Pixel)
    $canvas.DrawPath($edge, $outline)
} finally {
    $canvas.Dispose()
    $outline.Dispose()
    $edge.Dispose()
    $logo.Dispose()
}

# Windows selects the closest frame for each display scale and shortcut size.
$sizes = 16, 20, 24, 32, 40, 48, 64, 96, 128, 256
$frames = @{}
try {
    foreach ($size in $sizes) {
        $frame = [System.Drawing.Bitmap]::new($size, $size)
        $graphics = [System.Drawing.Graphics]::FromImage($frame)
        $png = [System.IO.MemoryStream]::new()
        try {
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
            $graphics.DrawImage($tile, 0, 0, $size, $size)
            $frame.Save($png, [System.Drawing.Imaging.ImageFormat]::Png)
            $frames[$size] = $png.ToArray()
        } finally {
            $png.Dispose()
            $graphics.Dispose()
            $frame.Dispose()
        }
    }
} finally {
    $tile.Dispose()
}

# ICO directory entries are 16 bytes each. A zero dimension encodes 256 px.
$writer = [System.IO.BinaryWriter]::new([System.IO.MemoryStream]::new())
try {
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]$sizes.Count)
    $offset = 6 + 16 * $sizes.Count
    foreach ($size in $sizes) {
        $writer.Write([byte]($size % 256))
        $writer.Write([byte]($size % 256))
        $writer.Write([uint16]0)
        $writer.Write([uint16]1)
        $writer.Write([uint16]32)
        $writer.Write([uint32]$frames[$size].Length)
        $writer.Write([uint32]$offset)
        $offset += $frames[$size].Length
    }
    foreach ($size in $sizes) { $writer.Write([byte[]]$frames[$size]) }
    [System.IO.File]::WriteAllBytes((Join-Path $assets 'icon.ico'), $writer.BaseStream.ToArray())
    [System.IO.File]::WriteAllBytes((Join-Path $assets 'icon.png'), $frames[256])
} finally {
    $writer.Dispose()
}
