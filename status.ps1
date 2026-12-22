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

$t = Get-TraycerPaths $TraycerDir

$block = Get-BlockState ([IO.File]::ReadAllText($t.Index))
$anyFile = $false
$allCurrent = $true
$rows = @()
foreach ($name in $AddonFiles) {
  $p = Join-Path $t.Renderer $name
  $there = Test-Path $p
  $current = $there -and ((Get-FileHash $p).Hash -eq (Get-FileHash (Join-Path $here "src\$name")).Hash)
  if ($there) { $anyFile = $true }
  if (-not $current) { $allCurrent = $false }
  $rows += ("{0,-22}: {1}  (matches src: {2})" -f "$name present", $there, $current)
}

$last = $null
$lastPath = Join-Path $here "last-install.json"
if (Test-Path $lastPath) { $last = Get-Content $lastPath -Raw | ConvertFrom-Json }

Write-Host "Traycer folder        : $($t.Dir)"
Write-Host "Traycer version now   : $($t.Version)"
if ($last) {
  Write-Host "Add-on installed on   : $($last.traycerVersion)  ($($last.installedAt))"
}
Write-Host "index.html block      : $block"
$rows | ForEach-Object { Write-Host $_ }
Write-Host ""

$install = "powershell -ExecutionPolicy Bypass -File `"$here\install.ps1`""
if ($block -eq "ok" -and $allCurrent) {
  Write-Host "ACTIVE. If text still looks wrong, reload the Traycer window (Ctrl+R)." -ForegroundColor Green
} elseif ($block -eq "broken") {
  Write-Host "DAMAGED. index.html has only part of the add-on block; see Troubleshooting in README.md." -ForegroundColor Red
} elseif ($block -eq "none" -and -not $anyFile) {
  if ($last -and "$($last.traycerVersion)" -ne "$($t.Version)") {
    Write-Host "WIPED by the Traycer update from $($last.traycerVersion) to $($t.Version)." -ForegroundColor Yellow
    Write-Host "Fix: $install"
  } elseif ($last) {
    Write-Host "MISSING. Installed on this same version, but the files are gone (Traycer repaired or reinstalled?)." -ForegroundColor Yellow
    Write-Host "Fix: $install"
  } else {
    Write-Host "NOT INSTALLED." -ForegroundColor Yellow
    Write-Host "Install: $install"
  }
} else {
  Write-Host "PARTIAL or OUT OF DATE." -ForegroundColor Yellow
  Write-Host "Fix: $install"
}
