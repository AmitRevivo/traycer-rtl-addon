# Shared helpers for install.ps1 / uninstall.ps1 / status.ps1 (dot-sourced).

$BeginMarker = "<!-- rtl-addon:begin -->"
$EndMarker = "<!-- rtl-addon:end -->"

# The block is whole lines inserted at the start of the </head> line, using the
# file's own line endings, so removing it restores the file byte for byte.
function New-AddonBlock([string]$nl) {
  return "    $BeginMarker$nl" +
    "    <link rel=`"stylesheet`" href=`"./rtl-addon.css`">$nl" +
    "    <script src=`"./rtl-addon.js`" defer></script>$nl" +
    "    $EndMarker$nl"
}

function Get-LineBreak([string]$html) {
  if ($html.Contains("`r`n")) { return "`r`n" } else { return "`n" }
}

# Index where the </head> line begins (before its indentation), or -1.
function Find-HeadCloseLineStart([string]$html) {
  $idx = $html.IndexOf("</head>", [StringComparison]::OrdinalIgnoreCase)
  if ($idx -lt 0) { return -1 }
  while ($idx -gt 0 -and ($html[$idx - 1] -eq " " -or $html[$idx - 1] -eq "`t")) { $idx-- }
  return $idx
}

function Resolve-TraycerDir([string]$given) {
  if ($given -ne "") {
    if (Test-Path (Join-Path $given "Traycer.exe")) { return (Resolve-Path $given).Path }
    throw "No Traycer.exe in $given"
  }
  # The Traycer CLI (traycer.exe) has the same process name; keep only the app.
  $running = Get-Process Traycer -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -and (Test-Path (Join-Path (Split-Path -Parent $_.Path) "resources\renderer\index.html")) } |
    Select-Object -First 1
  if ($running) { return Split-Path -Parent $running.Path }
  foreach ($candidate in @(
      (Join-Path $env:LOCALAPPDATA "Programs\Traycer"),
      (Join-Path $env:ProgramFiles "Traycer"))) {
    if (Test-Path (Join-Path $candidate "Traycer.exe")) { return $candidate }
  }
  throw "Could not find Traycer. Start Traycer and run this again, or pass -TraycerDir <folder holding Traycer.exe>."
}

function Get-TraycerVersion([string]$dir) {
  return (Get-Item (Join-Path $dir "Traycer.exe")).VersionInfo.FileVersion
}

function Remove-AddonBlock([string]$html) {
  $pattern = "(?s)[ \t]*" + [regex]::Escape($BeginMarker) + ".*?" + [regex]::Escape($EndMarker) + "\r?\n"
  return [regex]::Replace($html, $pattern, "")
}
