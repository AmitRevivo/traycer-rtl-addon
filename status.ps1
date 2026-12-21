<#
.SYNOPSIS
  Tells you whether the Traycer RTL add-on is active, and if not, why.

.DESCRIPTION
  Read-only. Answers the question "did an update wipe it?".
#>
[CmdletBinding()]
param([string]$TraycerDir = "")
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $here "lib.ps1")

$dir = Resolve-TraycerDir $TraycerDir
$renderer = Join-Path $dir "resources\renderer"
$index = Join-Path $renderer "index.html"
$version = Get-TraycerVersion $dir

$block = ([IO.File]::ReadAllText($index)) -match [regex]::Escape($BeginMarker)
$jsPath = Join-Path $renderer "rtl-addon.js"
$cssPath = Join-Path $renderer "rtl-addon.css"
$jsThere = Test-Path $jsPath
$cssThere = Test-Path $cssPath
$jsCurrent = $jsThere -and ((Get-FileHash $jsPath).Hash -eq (Get-FileHash (Join-Path $here "src\rtl-addon.js")).Hash)
$cssCurrent = $cssThere -and ((Get-FileHash $cssPath).Hash -eq (Get-FileHash (Join-Path $here "src\rtl-addon.css")).Hash)

$last = $null
$lastPath = Join-Path $here "last-install.json"
if (Test-Path $lastPath) { $last = Get-Content $lastPath -Raw | ConvertFrom-Json }

Write-Host "Traycer folder        : $dir"
Write-Host "Traycer version now   : $version"
if ($last) {
  Write-Host "Add-on installed on   : $($last.traycerVersion)  ($($last.installedAt))"
}
Write-Host "index.html has block  : $block"
Write-Host "rtl-addon.js present  : $jsThere  (matches src: $jsCurrent)"
Write-Host "rtl-addon.css present : $cssThere  (matches src: $cssCurrent)"
Write-Host ""

if ($block -and $jsCurrent -and $cssCurrent) {
  Write-Host "ACTIVE. If text still looks wrong, reload the Traycer window (Ctrl+R)." -ForegroundColor Green
} elseif (-not $block -and -not $jsThere -and $last) {
  Write-Host "WIPED (most likely a Traycer update replaced the app files)." -ForegroundColor Yellow
  Write-Host "Fix: powershell -ExecutionPolicy Bypass -File `"$here\install.ps1`""
} elseif (-not $block -and -not $jsThere) {
  Write-Host "NOT INSTALLED." -ForegroundColor Yellow
  Write-Host "Install: powershell -ExecutionPolicy Bypass -File `"$here\install.ps1`""
} else {
  Write-Host "PARTIAL or OUT OF DATE. Re-run install.ps1." -ForegroundColor Yellow
}
