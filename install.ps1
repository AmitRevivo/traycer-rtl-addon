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
  index.html.rtl-addon.bak next to it. Close nothing: reload the Traycer window
  (or restart Traycer) afterwards to load the add-on.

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

$dir = Resolve-TraycerDir $TraycerDir
$renderer = Join-Path $dir "resources\renderer"
$index = Join-Path $renderer "index.html"
if (-not (Test-Path $index)) { throw "Not found: $index (is this Traycer's install folder?)" }

$version = Get-TraycerVersion $dir
Write-Host "Traycer folder : $dir"
Write-Host "Traycer version: $version"

$html = [IO.File]::ReadAllText($index)
$hasBlock = $html -match [regex]::Escape($BeginMarker)

if ($DryRun) {
  Write-Host "[dry run] index.html already has the add-on block: $hasBlock"
  Write-Host "[dry run] would copy rtl-addon.js and rtl-addon.css to $renderer"
  return
}

# Save the clean original. After an update the index.html is a fresh original
# again (no block), so the backup is refreshed to match the new version.
$bak = "$index.rtl-addon.bak"
if (-not $hasBlock) {
  Copy-Item $index $bak -Force
  Write-Host "Backed up clean index.html -> $bak"
}

Copy-Item (Join-Path $here "src\rtl-addon.js") (Join-Path $renderer "rtl-addon.js") -Force
Copy-Item (Join-Path $here "src\rtl-addon.css") (Join-Path $renderer "rtl-addon.css") -Force

if ($hasBlock) {
  # Re-install: drop the old block first so the new one replaces it.
  $html = Remove-AddonBlock $html
}
$idx = Find-HeadCloseLineStart $html
if ($idx -lt 0) { throw "No </head> found in $index; Traycer's index.html changed shape. See Troubleshooting in README.md." }
$html = $html.Insert($idx, (New-AddonBlock (Get-LineBreak $html)))
[IO.File]::WriteAllText($index, $html, (New-Object System.Text.UTF8Encoding $false))

# Verify by reading it back.
$check = [IO.File]::ReadAllText($index)
if (($check -notmatch [regex]::Escape($BeginMarker)) -or -not (Test-Path (Join-Path $renderer "rtl-addon.js"))) {
  throw "Install did not stick; restore with uninstall.ps1 and see Troubleshooting in README.md."
}

@{
  installedAt = (Get-Date).ToString("s")
  traycerVersion = "$version"
  traycerDir = $dir
  jsSha256 = (Get-FileHash (Join-Path $renderer "rtl-addon.js") -Algorithm SHA256).Hash
} | ConvertTo-Json | Set-Content -Path (Join-Path $here "last-install.json") -Encoding UTF8

Write-Host ""
Write-Host "Installed. Reload the Traycer window (Ctrl+R) or restart Traycer to load it."
