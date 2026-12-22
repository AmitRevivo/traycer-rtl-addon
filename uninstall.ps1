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

$t = Get-TraycerPaths $TraycerDir

$html = [IO.File]::ReadAllText($t.Index)
switch (Get-BlockState $html) {
  "ok" {
    Write-TextAtomic $t.Index (Remove-AddonBlock $html)
    Write-Host "Removed the add-on block from index.html"
  }
  "broken" {
    throw "index.html has a damaged add-on block (one marker missing or doubled). Remove the lines between the rtl-addon markers by hand, or reinstall Traycer."
  }
  default { Write-Host "index.html has no add-on block (nothing to remove there)" }
}
foreach ($name in $AddonFiles) {
  $p = Join-Path $t.Renderer $name
  if (Test-Path $p) { Remove-Item $p -Force; Write-Host "Deleted $name" }
}
# Forget the install, so status.ps1 says NOT INSTALLED rather than WIPED.
$last = Join-Path $here "last-install.json"
if (Test-Path $last) { Remove-Item $last -Force }
Write-Host "Done. Reload the Traycer window (Ctrl+R) or restart Traycer."
