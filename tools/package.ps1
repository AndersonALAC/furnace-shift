param([switch]$Cook,[string]$UE=$env:FURNACE_UE_PATH,[string]$SdkRoot=$env:UE_SDKS_ROOT)
$ErrorActionPreference='Stop'
$base=Split-Path -Parent $PSScriptRoot
$root=Split-Path -Parent $base
$work=Join-Path $root 'native\build\furnace'
if($Cook){& "$PSScriptRoot\cook.ps1" -UE $UE -SdkRoot $SdkRoot}
Push-Location $base
try{
 & node --test tests/*.test.mjs
 if($LASTEXITCODE){throw "Rules test failed"}
}finally{Pop-Location}
if(!(Select-String -Path "$work\smoke.log" -SimpleMatch 'Table checked: 8 meshes, 14 widgets, 6 cards' -Quiet)){throw "Cook and verify the physical board first."}
foreach($check in "Hand checked: 6 attached faces, 1 hidden tip","Lighting checked: 4 lamps, 1 local grade, all off","Guest checked: DefaultLit, masked, normals, no emission","Music checked: 3 synchronized wave inputs, 3 independent gains","Clinks checked: spatial, 210 cm radius, 510 cm falloff","Floor checked: spatial speech, 325-510 cm crossfade to 380-3400 Hz radio","Radio checked: continuous gain through the equipment preview","Playlist checked: soft references, unique addition, original order preserved"){
 if(!(Select-String -Path "$work\smoke.log" -SimpleMatch $check -Quiet)){throw "Guest, lighting or music check missing. Rebuild the PAK."}
}
$pak="$work\FurnaceShift.pak"
$managed=[ordered]@{'FurnaceShift_P.pak'=$pak}
$manual=[ordered]@{'Content/Paks/FurnaceShift_P.pak'=$pak}
foreach($k in 'main','screen','game','balance','controls','session','ledger','guest','stage','show','sound','service','radio','playlist','variants','duel','menu','counter','hud','rig','exchange','shuffle'){
 $file="$base\js\$k.js"
 & node --check $file
 if($LASTEXITCODE){throw "Check $file"}
 $managed["js/$k.js"]=$file
 $manual["Binaries/Win64/ue4ss/Mods/FurnaceShift/js/$k.js"]=$file
}
$folder=Join-Path $base 'release'
$parts=Join-Path $work 'release-parts'
[IO.Directory]::CreateDirectory($folder)|Out-Null
[IO.Directory]::CreateDirectory($parts)|Out-Null
$version=(Get-Content -Raw -LiteralPath "$base\package.json" | ConvertFrom-Json).version
function Write-FurnaceArchive([string]$filename,[System.Collections.IDictionary]$items) {
$stage="$work\release-$([guid]::NewGuid()).zip"
$zip=[IO.Compression.ZipFile]::Open($stage,'Create')
try{ foreach($e in $items.GetEnumerator()){
 [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$e.Value,$e.Key) | Out-Null
} }finally{$zip.Dispose()}
$zip=[IO.Compression.ZipFile]::OpenRead($stage)
try{
 if($zip.Entries.Count -ne $items.Count){throw 'Unexpected files'}
 foreach($e in $zip.Entries){
  $s=$e.Open()
  try{
   if((Get-FileHash -InputStream $s).Hash -ne (Get-FileHash -LiteralPath $items[$e.FullName]).Hash){throw "Hash mismatch for $($e.FullName)"}
  }finally{$s.Dispose()}
 }
}finally{$zip.Dispose()}
Move-Item -LiteralPath $stage -Destination $filename -Force
Get-FileHash -LiteralPath $filename
}
Write-FurnaceArchive "$parts\Furnace Shift v$version.zip" $managed
Write-FurnaceArchive "$parts\FurnaceShift-Win64.zip" $manual
$kit=[ordered]@{
 'Import-Theme.ps1'="$PSScriptRoot\theme\Import-Theme.ps1"
 'Show.mjs'="$PSScriptRoot\theme\Show.mjs"
 'ShowSlots.mjs'="$PSScriptRoot\theme\ShowSlots.mjs"
 'Starter/theme-pack.json'="$PSScriptRoot\theme\Starter\theme-pack.json"
 'Starter/captions.json'="$PSScriptRoot\theme\Starter\captions.json"
 'theme-pack.example.json'="$PSScriptRoot\theme\theme-pack.example.json"
 'soundpack.mjs'="$PSScriptRoot\theme\soundpack.mjs"
 'SoundWave.header'="$PSScriptRoot\theme\SoundWave.header"
 'README.md'="$PSScriptRoot\theme\README.md"
 'LICENSE'="$base\LICENSE"
}
$quickstart=Join-Path $PSScriptRoot 'release\QUICKSTART.txt'
if(!(Test-Path -LiteralPath $quickstart -PathType Leaf)){throw "Release quick start is missing."}
$guideText=(Get-Content -Raw -LiteralPath $quickstart -Encoding UTF8).Replace('{{VERSION}}',$version)
$guide=Join-Path $work 'FurnaceShift-QUICKSTART.txt'
[IO.File]::WriteAllText($guide,$guideText,[Text.UTF8Encoding]::new($false))
$releaseRoot="FurnaceShift-v$version"
$bundle=[ordered]@{}
foreach($e in $kit.GetEnumerator()){$bundle["$releaseRoot/ThemeKit/$($e.Key)"]=$e.Value}
$bundle["$releaseRoot/Furnace Shift v$version.zip"]="$parts\Furnace Shift v$version.zip"
$bundle["$releaseRoot/FurnaceShift-Win64.zip"]="$parts\FurnaceShift-Win64.zip"
$bundle["$releaseRoot/使用说明.txt"]=$guide
$bundle["$releaseRoot/LICENSE"]="$base\LICENSE"
Write-FurnaceArchive "$folder\FurnaceShift-Release-v$version.zip" $bundle
