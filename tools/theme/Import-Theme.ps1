#Requires -Version 5.1
<#
.SYNOPSIS
Build a Furnace Shift local theme from a Theme Pack folder.
.DESCRIPTION
Installs into the Deep Rock Galactic FSD directory by default. The Deep Rock
Galactic Steam library is found through Steam's installation and
libraryfolders.vdf; use -SteamApps or -Fsd to override an installation that
cannot be found automatically, or -Output to export without locating FSD.

The source folder is a Theme Pack: loose media files named after the compact
cue roles (idle, pour, select, and so on) plus an optional theme-pack.json
manifest. A manifest with a performance object adds the complete local
presentation and requires the Show.mjs Node.js converter. Audio conversion
needs FFmpeg.
.EXAMPLE
.\Import-Theme.ps1 -Source '.\MyThemePack'
.EXAMPLE
.\Import-Theme.ps1 -Source '.\MyThemePack' -Name 'Guest'
.EXAMPLE
.\Import-Theme.ps1 -Source '.\MyThemePack' -Output '.\ThemePreview'
#>
[CmdletBinding(DefaultParameterSetName='Install')]
param(
 [string]$Source,
 [Parameter(ParameterSetName='Install')][string]$Fsd,
 [Parameter(Mandatory=$true,ParameterSetName='Export')][string]$Output,
 [ValidateLength(1,10)][string]$Name='Guest',
 [ValidateRange(1,30)][int]$Fps=12,
 [switch]$KeepBarLights,
 [string]$SteamApps,
 [string]$Encoder='ffmpeg.exe'
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version 2

function Get-FurnaceFolder([string]$Literal) {
 $item=Get-Item -LiteralPath $Literal
 if(!$item.PSIsContainer -or $item.PSProvider.Name -ne 'FileSystem' -or $item.FullName.StartsWith('\\')){
  throw "Choose an existing local folder: $Literal"
 }
 $item.FullName
}
function Get-FurnaceValue($Object,[string]$Key,$Default) {
 if($null -eq $Object){return $Default}
 $prop=$Object.PSObject.Properties[$Key]
 if($null -eq $prop){return $Default}
 $prop.Value
}
function Get-FurnaceFlag($Object,[string]$Key,[bool]$Default) {
 if($null -eq $Object -or $null -eq $Object.PSObject.Properties[$Key]){return $Default}
 $value=$Object.PSObject.Properties[$Key].Value
 if($value -isnot [bool]){throw "theme-pack.json '$Key' must be true or false."}
 $value
}
# Find every Steam library on this machine. Only reads Steam's own
# configuration files; it does not launch a game or inspect an account.
function Get-FurnaceSteamLibraries {
 $reg=$null
 try{$reg=Get-ItemProperty -LiteralPath 'HKCU:\Software\Valve\Steam' -Name SteamPath -ErrorAction Stop}catch{}
 $initial=@()
 if($reg -and $reg.SteamPath){$initial+=[string]$reg.SteamPath}
 foreach($envName in 'ProgramFiles(x86)','ProgramFiles'){
  $programFiles=[Environment]::GetEnvironmentVariable($envName)
  if($programFiles){
   $defaultSteam=Join-Path $programFiles 'Steam'
   if(Test-Path -LiteralPath $defaultSteam -PathType Container){$initial+=$defaultSteam}
  }
 }
 $roots=New-Object 'System.Collections.Generic.List[string]'
 $rootSeen=@{}
 foreach($candidate in $initial){
  if(!$candidate){continue}
  try{$full=[IO.Path]::GetFullPath(([string]$candidate).Trim().Replace('/','\'))}catch{continue}
  if(!$rootSeen.ContainsKey($full)){$rootSeen[$full]=$true;[void]$roots.Add($full)}
 }
 $extra=@()
 foreach($root in @($roots)){
  $vdf=Join-Path $root 'steamapps\libraryfolders.vdf'
  if(!(Test-Path -LiteralPath $vdf -PathType Leaf)){continue}
  $text=Get-Content -LiteralPath $vdf -Raw -Encoding UTF8
  foreach($match in [regex]::Matches($text,'(?mi)^[ \t]*"path"[ \t]+"([^"]+)"')){
   $extra+=[string]$match.Groups[1].Value
  }
 }
 foreach($candidate in $extra){
  if(!$candidate){continue}
  $decoded=$candidate.Replace('\\','\')
  if(!$decoded){continue}
  try{$full=[IO.Path]::GetFullPath($decoded)}catch{continue}
  if(!$rootSeen.ContainsKey($full)){$rootSeen[$full]=$true;[void]$roots.Add($full)}
 }
 $libraries=New-Object 'System.Collections.Generic.List[string]'
 $librarySeen=@{}
 foreach($root in @($roots)){
  $steamApps=Join-Path $root 'steamapps'
  if(!(Test-Path -LiteralPath $steamApps -PathType Container)){continue}
  try{$steamApps=[IO.Path]::GetFullPath($steamApps)}catch{continue}
  if(!$librarySeen.ContainsKey($steamApps)){$librarySeen[$steamApps]=$true;[void]$libraries.Add($steamApps)}
 }
 return @($libraries)
}
function Get-FurnaceAppInstall {
 param([string]$SteamApps,[string]$AppId,[string]$FallbackName)
 $marker=Join-Path $SteamApps ('appmanifest_'+$AppId+'.acf')
 if(!(Test-Path -LiteralPath $marker -PathType Leaf)){return $null}
 $text=Get-Content -LiteralPath $marker -Raw -Encoding UTF8
 if($text -notmatch ('(?mi)^[ \t]*"appid"[ \t]+"'+[regex]::Escape($AppId)+'"')){return $null}
 $install=$FallbackName
 $match=[regex]::Match($text,'(?mi)^[ \t]*"installdir"[ \t]+"((?:[^"\\]|\\.)*)"')
 if($match.Success){$install=$match.Groups[1].Value.Replace('\\','\')}
 if(!$install){return $null}
 $folder=Join-Path $SteamApps ('common\'+$install)
 if(Test-Path -LiteralPath $folder -PathType Container){return (Get-Item -LiteralPath $folder).FullName}
 return $null
}
function Find-FurnaceDrgFsd([string]$Preferred) {
 $libraries=@()
 if($Preferred){$libraries+=$Preferred}
 $libraries+=@(Get-FurnaceSteamLibraries)
 $seen=@{}
 foreach($steamApps in $libraries){
  if(!$steamApps){continue}
  try{$steamApps=[IO.Path]::GetFullPath($steamApps)}catch{continue}
  if($seen.ContainsKey($steamApps)){continue}
  $seen[$steamApps]=$true
  $install=Get-FurnaceAppInstall $steamApps '548430' 'Deep Rock Galactic'
  if(!$install){continue}
  $fsd=Join-Path $install 'FSD'
  if(Test-Path -LiteralPath (Join-Path $fsd 'Binaries\Win64\FSD-Win64-Shipping.exe') -PathType Leaf){
   return (Get-Item -LiteralPath $fsd).FullName
  }
 }
 return $null
}

if(!$Source){throw 'Select a Theme Pack folder with -Source.'}
$media=Get-FurnaceFolder $Source
$manifestPath=Join-Path $media 'theme-pack.json'
$manifest=$null
if(Test-Path -LiteralPath $manifestPath -PathType Leaf){
 try{$manifest=Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8|ConvertFrom-Json}catch{throw 'theme-pack.json is not valid JSON.'}
 if($manifest -isnot [System.Management.Automation.PSCustomObject]){throw 'theme-pack.json must be an object.'}
 if($manifest.version -ne 1){throw 'theme-pack.json must use version 1.'}
}
$performanceValue=Get-FurnaceValue $manifest 'performance' $null
$performance=$null -ne $performanceValue
if($performance -and $performanceValue -isnot [System.Management.Automation.PSCustomObject]){throw 'theme-pack.json performance must be an object.'}

if(!$PSBoundParameters.ContainsKey('Name')){
 $manifestName=Get-FurnaceValue $manifest 'name' $null
 if($null -ne $manifestName){
  if($manifestName -isnot [string]){throw 'theme-pack.json name must be text.'}
  $Name=$manifestName
 }
}
$Name=([string]$Name).Trim()
if(!$Name -or $Name.Length -gt 10 -or $Name -match '[\x00-\x1f<>]'){throw 'Invalid display name (1-10 characters, no control or angle brackets).'}

$layout=if($performance){'wide'}else{'square'}
$manifestLayout=Get-FurnaceValue $manifest 'layout' $null
if($null -ne $manifestLayout){
 if($manifestLayout -notin @('square','wide')){throw "theme-pack.json layout must be 'square' or 'wide'."}
 $layout=$manifestLayout
}
$lighting=if($performance){'rose'}else{'stock'}
$manifestLighting=Get-FurnaceValue $manifest 'lighting' $null
if($null -ne $manifestLighting){
 if($manifestLighting -notin @('rose','stock')){throw "theme-pack.json lighting must be 'rose' or 'stock'."}
 $lighting=$manifestLighting
}
if($KeepBarLights){$lighting='stock'}
$portraits=Get-FurnaceFlag $manifest 'portraits' ([bool]$performance)
$preferred=Get-FurnaceFlag $manifest 'preferred' ([bool]$performance)
$duelIcons=Get-FurnaceFlag $manifest 'duelIcons' $false

if($PSCmdlet.ParameterSetName -eq 'Install'){
 if(!$Fsd){
  $Fsd=Find-FurnaceDrgFsd -Preferred $SteamApps
  if(!$Fsd){throw 'Deep Rock Galactic was not found. Install it from Steam, or specify its FSD directory with -Fsd.'}
  Write-Verbose "Deep Rock Galactic: $Fsd"
 }
 $base=Get-FurnaceFolder $Fsd
 if(!(Test-Path -LiteralPath (Join-Path $base 'Binaries\Win64\FSD-Win64-Shipping.exe') -PathType Leaf)){
  throw 'Select the FSD directory inside Deep Rock Galactic.'
 }
 $destination=Join-Path $base 'Saved\Mods\FurnaceShift\Theme'
}else{
 $destination=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
 if($destination.StartsWith('\\')){throw 'Choose a local output folder.'}
}
$src=$media.TrimEnd('\')+'\'
$dst=$destination.TrimEnd('\')+'\'
if($dst.StartsWith($src,[StringComparison]::OrdinalIgnoreCase) -or $src.StartsWith($dst,[StringComparison]::OrdinalIgnoreCase)){
 throw 'The source and output folders must be separate.'
}

$ff=Get-Command -Name $Encoder -CommandType Application -ErrorAction SilentlyContinue|Select-Object -First 1
if(!$ff){throw 'FFmpeg is required. Install FFmpeg or pass -Encoder with the path to ffmpeg.exe.'}
$exe=$ff.Source
$node=$null
if($performance){
 $node=Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue|Select-Object -First 1
 if(!$node){throw 'The complete Theme Pack needs Node.js 22.15 or later; install it, or use a pack without performance.'}
 & $node.Source -e "const [v,m]=process.versions.node.split('.').map(Number); if(v<22||v===22&&m<15||!require('node:zlib').crc32)process.exit(1)"
 if($LASTEXITCODE){throw 'Use Node.js 22.15 or later for a complete Theme Pack.'}
}
$roles=[ordered]@{idle=3000;pour=2950;select=2000;cheers=2000;drink=1620;tipsy=2000;card=790;win=1650;loss=1650;draw=1650;welcome=1450;selectTipsy=2000;drinkTipsy=1620;cheersTipsy=2000;pourTipsy=2950}
$ends=[ordered]@{idle='loop';pour='idle';select='hold';cheers='hold';drink='hold';tipsy='hold';card='idle';win='hold';loss='hold';draw='hold';welcome='idle';selectTipsy='hold';drinkTipsy='hold';cheersTipsy='hold';pourTipsy='idle'}
$beers=@('smart','ice','fire','flint','lager','worm','giant')
$pictures=@('png','jpg','jpeg','gif','webm','mov','mp4','apng')
$sounds=@('wav','mp3','flac','ogg','m4a')
function Get-FurnaceMedia([string]$Stem,[string[]]$Extensions) {
 $found=@(foreach($ext in $Extensions){
   $file=Join-Path $media ($Stem+'.'+$ext)
   if(Test-Path -LiteralPath $file -PathType Leaf){
    $entry=Get-Item -LiteralPath $file
    if(($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $entry.Length -gt 256MB -or !$entry.Length){
     throw "Invalid file, link or file over 256 MiB: $file"
    }
    $entry.FullName
   }
 })
 if($found.Count -gt 1){throw "Keep one file for $Stem. Multiple versions found."}
 if($found.Count){$found[0]}
}
function Invoke-FurnaceEncoder([string[]]$Arguments) {
 & $exe -nostdin -hide_banner -loglevel error -n @Arguments
 if($LASTEXITCODE){throw "FFmpeg failed. Check the media in $media. Exit code $LASTEXITCODE."}
}
function Get-FurnaceInput([string]$File) {
 '-protocol_whitelist'
 'file'
 if($File.EndsWith('.gif',[StringComparison]::OrdinalIgnoreCase)){'-ignore_loop';'1'}
 '-i';$File
}
function Write-FurnaceFrames([string]$File,[string]$Stem,[int]$Duration,[switch]$Icon) {
 $still=$Icon -or $File -match '\.(png|jpe?g)$'
 if($Icon){$w=256;$h=256}
 elseif($layout -eq 'wide'){$w=640;$h=480}
 else{$w=512;$h=512}
 $count=if($still){1}else{[int][Math]::Ceiling($Duration*$Fps/1000)}
 $filter=if($still){''}else{'fps=fps={0}:round=up,' -f $Fps}
 $filter+=('scale={0}:{1}:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba,pad={0}:{1}:(ow-iw)/2:oh-ih:color=black@0' -f $w,$h)
 $outputName=if($Icon){$Stem+'.png'}else{$Stem+'-%02d.png'}
 $argv=@(Get-FurnaceInput $File)+@('-map','0:v:0','-an','-sn','-vf',$filter,'-frames:v',"$count",'-threads','1','-start_number','0',(Join-Path $setPath $outputName))
 Invoke-FurnaceEncoder $argv
 $i=0
 while($i -lt $count){
  $leaf=if($Icon){$outputName}else{'{0}-{1:d2}.png' -f $Stem,$i}
  $frame=Join-Path $setPath $leaf
  if(!(Test-Path -LiteralPath $frame -PathType Leaf)){break}
  if((Get-Item -LiteralPath $frame).Length -lt 32){throw "Invalid output image: $leaf"}
  $i++
 }
 if(!$i){throw "Empty video or image: $File"}
 $i
}
function Write-FurnaceSound([string[]]$Tracks,[string]$Stem,[int]$Duration){
 $argv=@()
 foreach($track in $Tracks){$argv+=@(Get-FurnaceInput $track)}
 $fade='afade=t=out:st={0}ms:d=45ms' -f ($Duration-45)
 if($Tracks.Count -eq 2){
  $mix='[0:a:0][1:a:0]amix=inputs=2:duration=longest:weights=1 0.65:normalize=1,'+$fade+'[m]'
  $argv+=@('-filter_complex',$mix,'-map','[m]')
 }else{
  $argv+=@('-map','0:a:0','-af',$fade)
 }
 $wav=Join-Path $setPath ($Stem+'.wav')
 $argv+=@('-vn','-sn','-t',($Duration.ToString()+'ms'),'-ar','44100','-ac','1','-c:a','pcm_s16le',$wav)
 Invoke-FurnaceEncoder $argv
 if((Get-Item -LiteralPath $wav).Length -lt 100){throw "Audio contained no samples: $Stem"}
}

$setId='set-'+[guid]::NewGuid().ToString('N').Substring(0,12)
$setPath=Join-Path $destination $setId
if(Test-Path -LiteralPath $setPath){throw 'Output already exists. Retry with a new set.'}
[IO.Directory]::CreateDirectory($setPath)|Out-Null
$theme=[ordered]@{version=1;name=$Name;set=$setId;clips=[ordered]@{};icons=[ordered]@{}}
if($layout -eq 'wide'){$theme['layout']='wide'}
if($performance){$theme['performance']=1}
if($portraits){$theme['portraits']=$true}
if($preferred){$theme['preferred']=$true}
if($duelIcons){$theme['duelIcons']=1}
if($lighting -eq 'rose'){$theme['lighting']='rose'}

$jobs=[ordered]@{}
foreach($role in $roles.Keys){
 $file=Get-FurnaceMedia $role $pictures
 if(!$file -and $role -eq 'idle'){throw 'Supply at least one idle.png, idle.gif or another supported idle clip.'}
 $mix=Get-FurnaceMedia $role $sounds
 $voice=Get-FurnaceMedia ($role+'.voice') $sounds
 $effect=Get-FurnaceMedia ($role+'.sfx') $sounds
 if($mix -and ($voice -or $effect)){throw "Supply either a mix or separate tracks for $role."}
 $tracks=@(@($mix,$voice,$effect)|Where-Object {$_})
 if($file -or $tracks.Count){$jobs[$role]=@{file=$file;tracks=$tracks}}
}
$labels=[ordered]@{}
foreach($beer in $beers){
 $file=Get-FurnaceMedia ('icon-'+$beer) $pictures
 if($file){$labels[$beer]=$file}
}
$blackout=Get-FurnaceMedia 'icon-blackout' $pictures
$digits=[ordered]@{}
$digitNames=@('digit-0','digit-1','digit-2','digit-3','digit-4','digit-5','digit-6','digit-7','digit-8','digit-9','focus-0','focus-1','focus-2','focus-3','focus-4','focus-5','focus-6','focus-7','focus-8','focus-9')
foreach($stem in $digitNames){
 $file=Get-FurnaceMedia $stem @('png')
 if($file){$digits[$stem]=$file}
}
if($digits.Count -gt 0 -and $digits.Count -ne $digitNames.Count){
 $digits.Clear()
 Write-Warning 'Incomplete numeral set (digit-0..9 and focus-0..9). Using the built-in digits.'
}

foreach($role in $jobs.Keys){
 $job=$jobs[$role]
 $ms=$roles[$role]
 if($job.file){
  $frames=Write-FurnaceFrames $job.file $role $ms
 }else{
  Copy-Item -LiteralPath (Join-Path $setPath 'idle-00.png') -Destination (Join-Path $setPath ($role+'-00.png'))
  $frames=1
 }
 $audio=$job.tracks.Count -gt 0
 if($audio){Write-FurnaceSound $job.tracks $role $ms}
 $theme.clips[$role]=[ordered]@{frames=$frames;fps=$Fps;sound=$audio}
 if($performance){$theme.clips[$role]['end']=$ends[$role]}
 Write-Host ('{0,-12} {1,2} frame(s)  audio={2}' -f $role,$frames,$audio)
}
foreach($beer in $labels.Keys){
 Write-FurnaceFrames $labels[$beer] ('icon-'+$beer) 1 -Icon|Out-Null
 $theme.icons[$beer]=$true
}
if($blackout){
 Write-FurnaceFrames $blackout 'icon-blackout' 1 -Icon|Out-Null
 $theme.icons['blackout']=$true
}
if($digits.Count -eq $digitNames.Count){
 foreach($name in $digits.Keys){
  $file=Join-Path $setPath ($name+'.png')
  Copy-Item -LiteralPath $digits[$name] -Destination $file
 }
 $theme['numerals']='brush'
 Write-Host 'Installed 10 normal and 10 focused numerals.'
}

$pak=$null
$hasDuel=$false
$hasSound=$false
if($performance){
 & $node.Source (Join-Path $PSScriptRoot 'Show.mjs') $media $setPath $exe
 if($LASTEXITCODE -or !(Test-Path -LiteralPath (Join-Path $setPath 'show.json') -PathType Leaf)){
  throw 'Complete theme conversion failed. The previous theme is unchanged.'
 }
 $pakDir=if($PSCmdlet.ParameterSetName -eq 'Install'){Join-Path $base 'Content\Paks'}else{$destination}
 [IO.Directory]::CreateDirectory($pakDir)|Out-Null
 $pak=Join-Path $pakDir 'FurnaceThemeLocal_P.pak'
 $duelPack=Join-Path $pakDir 'FurnaceDuelLocal_P.pak'
 $duelPending=Join-Path $setPath 'duel.pending'
 $duelBackup=Join-Path $setPath 'previous-duel.bak'
 $pending=Join-Path $setPath 'theme.pending'
 $backup=Join-Path $setPath 'previous-pak.bak'
 $hasSound=Test-Path -LiteralPath $pending -PathType Leaf
 $indexData=Get-Content -LiteralPath (Join-Path $setPath 'show.json') -Raw -Encoding UTF8|ConvertFrom-Json
 if(!$hasSound -and ($indexData.voices.Count -or $indexData.music.Count -or $indexData.effects.Count)){
   throw 'Audio is listed but the theme produced no audio package.'
 }
 $hasDuel=Test-Path -LiteralPath $duelPending -PathType Leaf
}

$index=Join-Path $destination 'theme.json'
$tmp=Join-Path $setPath 'pending.json'
[IO.File]::WriteAllText($tmp,($theme|ConvertTo-Json -Depth 6 -Compress),[Text.UTF8Encoding]::new($false))
$replaced=$false
$duelReplaced=$false
try{
 if($performance){
  if($hasSound){
   if(Test-Path -LiteralPath $pak){
    $old=Get-Item -LiteralPath $pak
    if($old.PSIsContainer -or ($old.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Cannot replace a linked sound package.'}
    [IO.File]::Replace($pending,$pak,$backup)
   }else{[IO.File]::Move($pending,$pak)}
   $replaced=$true
  }
  if($hasDuel){
   if(Test-Path -LiteralPath $duelPack){
    $old=Get-Item -LiteralPath $duelPack
    if($old.PSIsContainer -or ($old.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Cannot replace a linked duel package.'}
    [IO.File]::Replace($duelPending,$duelPack,$duelBackup)
   }else{[IO.File]::Move($duelPending,$duelPack)}
   $duelReplaced=$true
  }
 }
 if(Test-Path -LiteralPath $index -PathType Leaf){
  [IO.File]::Replace($tmp,$index,(Join-Path $setPath 'previous.json'))
 }else{[IO.File]::Move($tmp,$index)}
}catch{
 if($duelReplaced){
  if(Test-Path -LiteralPath $duelBackup -PathType Leaf){[IO.File]::Replace($duelBackup,$duelPack,$duelPending)}
  else{[IO.File]::Move($duelPack,$duelPending)}
 }
 if($replaced){
  if(Test-Path -LiteralPath $backup -PathType Leaf){[IO.File]::Replace($backup,$pak,$pending)}
  else{[IO.File]::Move($pak,$pending)}
 }
 throw
}
if($performance){
 if($hasSound){Write-Host "Local sound package: $pak"}
 if($hasDuel){Write-Host "Local duel sound package: $duelPack"}
 if($Output){Write-Host 'Copy only the sound packages listed above to FSD\Content\Paks and theme.json + its selected set to FSD\Saved\Mods\FurnaceShift\Theme.'}
}
Write-Host ("Saved {0} in {1} ({2} card icons)." -f $Name,$index,$theme.icons.Count)
Write-Output $index
