# Shared helpers for install.ps1 / uninstall.ps1 / status.ps1 (dot-sourced).
# The string functions are pure so test\lib.tests.ps1 can check them.

$BeginMarker = "<!-- rtl-addon:begin -->"
$EndMarker = "<!-- rtl-addon:end -->"
$AddonFiles = @("rtl-addon.js", "rtl-addon.css")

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
  $idx = $html.IndexOf("</head>", [StringComparison]::Ordinal)
  if ($idx -lt 0) { $idx = $html.IndexOf("</head>", [StringComparison]::OrdinalIgnoreCase) }
  if ($idx -lt 0) { return -1 }
  while ($idx -gt 0 -and ($html[$idx - 1] -eq " " -or $html[$idx - 1] -eq "`t")) { $idx-- }
  return $idx
}

# "none", "ok" (both markers, begin before end) or "broken" (anything else).
function Get-BlockState([string]$html) {
  $begin = $html.IndexOf($BeginMarker, [StringComparison]::Ordinal)
  $end = $html.IndexOf($EndMarker, [StringComparison]::Ordinal)
  if ($begin -lt 0 -and $end -lt 0) { return "none" }
  if ($begin -ge 0 -and $end -gt $begin -and
      $html.IndexOf($BeginMarker, $begin + 1, [StringComparison]::Ordinal) -lt 0) { return "ok" }
  return "broken"
}

function Remove-AddonBlock([string]$html) {
  $pattern = "(?s)[ \t]*" + [regex]::Escape($BeginMarker) + ".*?" + [regex]::Escape($EndMarker) + "\r?\n?"
  return [regex]::Replace($html, $pattern, "")
}

# Returns $html with exactly one current block. Throws when it cannot.
function Add-AddonBlock([string]$html) {
  switch (Get-BlockState $html) {
    "broken" { throw "index.html has a damaged add-on block (one marker missing or doubled). Fix it by hand or reinstall Traycer." }
    "ok" { $html = Remove-AddonBlock $html }
  }
  $idx = Find-HeadCloseLineStart $html
  if ($idx -lt 0) { throw "No </head> found in index.html; Traycer's index.html changed shape. See Troubleshooting in README.md." }
  return $html.Insert($idx, (New-AddonBlock (Get-LineBreak $html)))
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

# Everything the scripts need to know about one Traycer install.
function Get-TraycerPaths([string]$given) {
  $dir = Resolve-TraycerDir $given
  $renderer = Join-Path $dir "resources\renderer"
  $index = Join-Path $renderer "index.html"
  if (-not (Test-Path $index)) { throw "Not found: $index (is this Traycer's install folder?)" }
  return [pscustomobject]@{
    Dir = $dir
    Renderer = $renderer
    Index = $index
    Version = (Get-Item (Join-Path $dir "Traycer.exe")).VersionInfo.FileVersion
  }
}

# Replace a file's text without leaving it half-written: write a temp file next
# to it, then swap it in. No BOM, so a BOM-less original round-trips exactly.
function Write-TextAtomic([string]$path, [string]$text) {
  $tmp = "$path.rtl-addon.tmp"
  [IO.File]::WriteAllText($tmp, $text, (New-Object System.Text.UTF8Encoding $false))
  try {
    [IO.File]::Replace($tmp, $path, [NullString]::Value)
  } catch {
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
    throw
  }
}
