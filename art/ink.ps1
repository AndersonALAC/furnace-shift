# Build only typeset numbers, column headings and the mod's small UI marks.
# Player-provided theme artwork is loaded from the local theme, never cooked.
param([Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$inkFolder=Join-Path $Destination 'Ink'
[IO.Directory]::CreateDirectory($inkFolder) | Out-Null
function New-InkTile([string]$Key,[int]$Width,[int]$Height,[scriptblock]$Paint){
 $bmp=[Drawing.Bitmap]::new($Width,$Height,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
 $g=[Drawing.Graphics]::FromImage($bmp)
 $g.SmoothingMode='AntiAlias'
 $g.PixelOffsetMode='HighQuality'
 try{
  & $Paint
  $bmp.Save((Join-Path $inkFolder ($Key+'.png')),[Drawing.Imaging.ImageFormat]::Png)
 }finally{$g.Dispose();$bmp.Dispose()}
}
$white=[Drawing.Brushes]::White
$face=[Drawing.FontFamily]::new('Times New Roman')
function Write-ScoreType([string]$Key,[string]$Label,[int]$Width,[int]$Height){
 New-InkTile $Key $Width $Height {
  $p=[Drawing.Drawing2D.GraphicsPath]::new()
  $m=[Drawing.Drawing2D.Matrix]::new()
  $pen=[Drawing.Pen]::new([Drawing.Color]::White,1.62)
  $pen.LineJoin='Round'
  try{
   $p.AddString($Label,$face,1,252,[Drawing.PointF]::Empty,[Drawing.StringFormat]::GenericTypographic)
   $bounds=$p.GetBounds()
   $sx=($Width-10)/$bounds.Width
   if($Label -eq '1'){$sx*=.68}
   $m.Translate(($Width-$sx*$bounds.Width)*.5,5)
   $m.Scale($sx,($Height-10)/$bounds.Height)
   $m.Translate(-$bounds.Left,-$bounds.Top)
   $p.Transform($m)
   $g.FillPath($white,$p)
   $g.DrawPath($pen,$p)
  }finally{$m.Dispose();$p.Dispose();$pen.Dispose()}
 }
}
try{
 foreach($n in 0..9){Write-ScoreType "D$n" "$n" 160 252}
 foreach($k in 'Guest','House','Amber','Lloyd'){Write-ScoreType $k $k.ToUpperInvariant() 352 82}
 Write-ScoreType 'You' 'YOU' 211 82
}finally{$face.Dispose()}
# Brush hook and diamond dot for the concealed cup.
New-InkTile 'Query' 226 344 {
 $p=[Drawing.Drawing2D.GraphicsPath]::new()
 $edge=[Drawing.Pen]::new([Drawing.Color]::Black,17)
 $edge.LineJoin='Round'
 try{
  $p.StartFigure()
  $p.AddBezier(21,64,36,32,80,11,119,12)
  $p.AddBezier(119,12,159,11,192,24,208,53)
  $p.AddBezier(208,53,221,87,211,116,177,143)
  $p.AddLine(177,143,138,176)
  $p.AddBezier(138,176,117,197,101,215,100,237)
  $p.AddLine(100,237,65,244)
  $p.AddBezier(65,244,62,212,73,180,96,152)
  $p.AddBezier(96,152,125,114,148,94,145,66)
  $p.AddBezier(145,66,142,44,120,39,101,46)
  $p.AddBezier(101,46,76,55,52,81,37,108)
  $p.AddLine(37,108,14,93)
  $p.AddLine(14,93,21,64)
  $p.CloseFigure()
  $p.StartFigure()
  $p.AddLines([Drawing.PointF[]]@([Drawing.PointF]::new(79,266),[Drawing.PointF]::new(116,293),[Drawing.PointF]::new(79,332),[Drawing.PointF]::new(44,302),[Drawing.PointF]::new(63,272)))
  $p.CloseFigure()
  $g.DrawPath($edge,$p)
  $g.FillPath($white,$p)
 }finally{$p.Dispose();$edge.Dispose()}
}
New-InkTile 'Rule' 432 44 {
 $p=[Drawing.Drawing2D.GraphicsPath]::new()
 try{
  $p.AddPolygon([Drawing.PointF[]]@(
   [Drawing.PointF]::new(2,22),[Drawing.PointF]::new(190,19),[Drawing.PointF]::new(204,16),
   [Drawing.PointF]::new(216,2),[Drawing.PointF]::new(228,16),[Drawing.PointF]::new(242,19),
   [Drawing.PointF]::new(430,22),[Drawing.PointF]::new(242,25),[Drawing.PointF]::new(228,28),
   [Drawing.PointF]::new(216,42),[Drawing.PointF]::new(204,28),[Drawing.PointF]::new(190,25)))
  $g.FillPath($white,$p)
 }finally{$p.Dispose()}
}
New-InkTile 'Redraw' 256 256 {
 $pen=[Drawing.Pen]::new([Drawing.Color]::White,12)
 try{
  $g.TranslateTransform(128,128)
  foreach($k in 0..1){
   $g.DrawArc($pen,-87,-87,174,174,4,132)
   $g.FillPolygon($white,[Drawing.PointF[]]@([Drawing.PointF]::new(-35,50),[Drawing.PointF]::new(-86,26),[Drawing.PointF]::new(-74,84)))
   $g.RotateTransform(180)
  }
  $g.FillPolygon($white,[Drawing.PointF[]]@([Drawing.PointF]::new(-22,0),[Drawing.PointF]::new(0,-41),[Drawing.PointF]::new(22,0),[Drawing.PointF]::new(0,41)))
 }finally{$pen.Dispose()}
}
