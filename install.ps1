<#
.SYNOPSIS
  Installs (or re-installs) the Traycer RTL add-on into the installed Traycer.

.DESCRIPTION
  Copies src\rtl-addon.js and src\rtl-addon.css into Traycer's
  resources\renderer folder and links them from its index.html between
  <!-- rtl-addon:begin --> and <!-- rtl-addon:end --> markers. Safe to run any
  number of times. A Traycer update replaces the renderer folder and removes the
  add-on; run this again afterwards.

  Before the first change it saves the clean index.html as
  index.html.rtl-addon.bak next to it. Traycer can stay open: reload its window
  (Ctrl+R) or restart it afterwards to load the add-on.

.PARAMETER TraycerDir
  Traycer's install folder (the one holding Traycer.exe). Found automatically
  from the running app, then from the usual locations.

.PARAMETER DryRun
  Report what would change and change nothing.
#>
[CmdletBinding()]
param(
  [string]$TraycerDir = "",
  [switch]$DryRun
)
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $here "lib.ps1")

$t = Get-TraycerPaths $TraycerDir
Write-Host "Traycer folder : $($t.Dir)"
Write-Host "Traycer version: $($t.Version)"

# Work out the new index.html first, so a file that changed shape stops the
# install before anything is copied or written.
$html = [IO.File]::ReadAllText($t.Index)
$state = Get-BlockState $html
$newHtml = Add-AddonBlock $html

if ($DryRun) {
  Write-Host "[dry run] index.html add-on block now: $state"
  Write-Host "[dry run] would copy $($AddonFiles -join ', ') to $($t.Renderer) and write index.html"
  return
}

# Save the clean original. After an update index.html is a fresh original
# again (no block), so the backup is refreshed to match the new version.
if ($state -eq "none") {
  Copy-Item $t.Index "$($t.Index).rtl-addon.bak" -Force
  Write-Host "Backed up clean index.html -> $($t.Index).rtl-addon.bak"
}

foreach ($name in $AddonFiles) {
  Copy-Item (Join-Path $here "src\$name") (Join-Path $t.Renderer $name) -Force
}
if ($newHtml -cne $html) { Write-TextAtomic $t.Index $newHtml }

# Verify by reading it back.
$jsPath = Join-Path $t.Renderer "rtl-addon.js"
if ((Get-BlockState ([IO.File]::ReadAllText($t.Index))) -ne "ok" -or -not (Test-Path $jsPath)) {
  throw "Install did not stick; restore with uninstall.ps1 and see Troubleshooting in README.md."
}

@{
  installedAt = (Get-Date).ToString("s")
  traycerVersion = "$($t.Version)"
  traycerDir = $t.Dir
  jsSha256 = (Get-FileHash $jsPath -Algorithm SHA256).Hash
} | ConvertTo-Json | Set-Content -Path (Join-Path $here "last-install.json") -Encoding UTF8

Write-Host ""
Write-Host "Installed. Reload the Traycer window (Ctrl+R) or restart Traycer to load it."
