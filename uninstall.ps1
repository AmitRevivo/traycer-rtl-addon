<#
.SYNOPSIS
  Removes the Traycer RTL add-on from the installed Traycer.

.DESCRIPTION
  Takes the add-on block out of Traycer's index.html and deletes rtl-addon.js
  and rtl-addon.css from its renderer folder. It edits the live index.html
  rather than restoring the old backup, so it is also correct after a Traycer
  update. index.html.rtl-addon.bak is left in place. Reload Traycer afterwards.
#>
[CmdletBinding()]
param([string]$TraycerDir = "")
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $here "lib.ps1")

$dir = Resolve-TraycerDir $TraycerDir
$renderer = Join-Path $dir "resources\renderer"
$index = Join-Path $renderer "index.html"

$html = [IO.File]::ReadAllText($index)
if ($html -match [regex]::Escape($BeginMarker)) {
  $html = Remove-AddonBlock $html
  [IO.File]::WriteAllText($index, $html, (New-Object System.Text.UTF8Encoding $false))
  Write-Host "Removed the add-on block from index.html"
} else {
  Write-Host "index.html has no add-on block (nothing to remove there)"
}
foreach ($name in "rtl-addon.js", "rtl-addon.css") {
  $p = Join-Path $renderer $name
  if (Test-Path $p) { Remove-Item $p -Force; Write-Host "Deleted $name" }
}
Write-Host "Done. Reload the Traycer window (Ctrl+R) or restart Traycer."
