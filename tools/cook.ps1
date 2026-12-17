param([string]$UE=$env:FURNACE_UE_PATH,[string]$SdkRoot=$env:UE_SDKS_ROOT)
$ErrorActionPreference='Stop'
if(!$UE){
 $programFiles=[Environment]::GetEnvironmentVariable('ProgramFiles')
 if($programFiles){
  $defaultUe=Join-Path $programFiles 'Epic Games\UE_4.27'
  if(Test-Path -LiteralPath (Join-Path $defaultUe 'Engine\Binaries\Win64\UE4Editor-Cmd.exe') -PathType Leaf){$UE=$defaultUe}
 }
}
if(!$UE){throw 'Unreal Engine 4.27 was not found. Run cook.ps1 with -UE and the UE 4.27 installation directory.'}
$base=Split-Path -Parent $PSScriptRoot
$root=Split-Path -Parent $base
$work=Join-Path $root 'native\build\furnace'
$proj=Join-Path $work 'FurnaceKit.uproject'
$content=Join-Path $work 'Content\FurnaceShift'
$bin=Join-Path $UE 'Engine\Binaries'
$editor=Join-Path $bin 'Win64\UE4Editor-Cmd.exe'
$pak=Join-Path $bin 'Win64\UnrealPak.exe'
$opts=@('-unattended','-nosplash','-nullrhi','-NoSound','-nop4','-NoLogTimes','-stdout','-FullStdOutLogOutput','-NoCrashDialog','-NoCompile','-NoLiveCoding','-NoSteam','-NoAnalytics')
function Invoke-ForgeTool([string]$stage,[string]$program,[string[]]$arguments){
 $file=Join-Path $work "$stage.log"
 & $program @arguments 2>&1 | Out-File -FilePath $file -Encoding utf8
 if($LASTEXITCODE){
   Get-Content -LiteralPath $file | Select-String 'fatal|failed|error|assertion|Table checked' | Select-Object -Last 14 | ForEach-Object Line
   throw "$stage failed ($LASTEXITCODE) see $file"
 }
 Write-Host "Passed $stage"
}
[IO.Directory]::CreateDirectory($content) | Out-Null
Copy-Item -LiteralPath "$base\art\Guest.png" -Destination "$work\Guest.png" -Force
Copy-Item -LiteralPath "$base\ue\FurnaceKit.uproject","$base\ue\Source","$base\ue\Config" -Destination $work -Recurse -Force
& "$base\art\ink.ps1" -Destination $work
& node "$base\tools\geometry.mjs" "$work\models.json"
if($LASTEXITCODE){throw 'Geometry failed'}
$old=$env:UE_SDKS_ROOT
try {
 if(!$SdkRoot -and (Test-Path "$root\native\build\hub\SDK\HostWin64")){ $SdkRoot="$root\native\build\hub\SDK" }
 if($SdkRoot){$env:UE_SDKS_ROOT=$SdkRoot}
 Invoke-ForgeTool 'compile' "$bin\DotNET\UnrealBuildTool.exe" @('FurnaceKitEditor','Win64','Development',"-Project=$proj",'-2022','-NoHotReload','-NoEngineChanges','-NoUBTMakefiles','-NoXGE','-MaxParallelActions=4')
}finally{$env:UE_SDKS_ROOT=$old}
$expected=@('BP_BarScore','InitSpacerig','M_Enamel','M_Guest','M_RoseBar','SM_Board','SM_Card','SM_Till','SC_ShiftMix','ATT_Counter','ATT_Floor') + @(0..5|ForEach-Object {"T_Guest_$_"})
$expected+=@('Guest','You','Lloyd','Amber','House','Rule','Redraw','Query' | ForEach-Object {"T_Ink_$_"}) + @(0..9 | ForEach-Object {"T_Ink_D$_"})
foreach($asset in $expected){
 $file=Join-Path $content "$asset.uasset"
 if(Test-Path -LiteralPath $file){Remove-Item -LiteralPath $file}
}
Invoke-ForgeTool 'generate' $editor (@($proj,'-run=TapForge','-NoShaderCompile')+$opts)
Invoke-ForgeTool 'cook' $editor (@($proj,'-run=Cook','-TargetPlatform=WindowsNoEditor',"-CookDir=$content",'-Map=/Engine/Maps/Entry','-unversioned','-SkipCookingEditorContent','-NoDefaultMaps')+$opts)
$build=Join-Path $work 'Saved\Cooked\WindowsNoEditor\FurnaceKit\Content\FurnaceShift'
$rows=foreach($name in $expected){
 foreach($ext in 'uasset','uexp','ubulk'){
 $file=Join-Path $build "$name.$ext"
 if($ext -eq 'ubulk' -and !(Test-Path -LiteralPath $file)){continue}
 if((Get-Item -LiteralPath $file).Length -lt 4){throw "Missing $name.$ext"}
 '"{0}" "../../../FSD/Content/FurnaceShift/{1}.{2}"' -f $file,$name,$ext
 }
}
[IO.File]::WriteAllLines("$work\pack.txt",[string[]]$rows,[Text.UTF8Encoding]::new($false))
foreach($key in 'M_Enamel','M_Guest','M_RoseBar'){
 $shader=[Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes("$build\$key.uexp"))
 if(!$shader.Contains("DXBC")){throw "Expected inline SM5 shaders for $key"}
}
$out="$work\FurnaceShift.pak"
Invoke-ForgeTool 'pack' $pak @($out,"-Create=$work\pack.txt",'-unattended','-stdout')
Invoke-ForgeTool 'verify' $pak @($out,'-Test','-unattended','-stdout')
if(Test-Path -LiteralPath "$work\verified-board"){
 Remove-Item -LiteralPath "$work\verified-board" -Recurse -Force
}
Invoke-ForgeTool 'unpack' $pak @($out,'-Extract',"$work\verified-board",'-unattended','-stdout')
if((Get-ChildItem -LiteralPath "$work\verified-board" -File -Recurse).Count -ne $rows.Count){throw 'Unexpected files in extracted PAK'}
foreach($asset in $expected){
 foreach($ext in 'uasset','uexp'){
 if((Get-FileHash "$build\$asset.$ext").Hash -ne (Get-FileHash "$work\verified-board\$asset.$ext").Hash){throw "Check $asset.$ext"}
 }
}
Invoke-ForgeTool 'smoke' $editor (@($proj,'-run=TapForge',"-CookedDir=$work\verified-board",'-NoShaderCompile')+$opts)
if(Select-String -Path "$work\cook.log" -Pattern 'Failed to compile Material.*/FurnaceShift/' -Quiet){throw 'Shader compilation failed'}
Get-Content "$work\smoke.log" | Select-String 'Table checked|Guest checked|Lighting checked|Hand checked|Music checked|Clinks checked|Floor checked|Radio checked|Playlist checked'
