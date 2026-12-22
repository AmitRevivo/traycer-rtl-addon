# Tests for the string helpers in lib.ps1. Plain PowerShell 5.1, no Pester.
# Run:  powershell -ExecutionPolicy Bypass -File .\test\lib.tests.ps1
$ErrorActionPreference = "Stop"
. (Join-Path (Split-Path -Parent $PSScriptRoot) "lib.ps1")

$script:failed = 0
function Test-Case([string]$name, [scriptblock]$body) {
  try {
    & $body
    Write-Host "ok   - $name"
  } catch {
    $script:failed++
    Write-Host "FAIL - $name`n       $($_.Exception.Message)"
  }
}
function Assert-True($condition, [string]$message) {
  if (-not $condition) { throw $message }
}

$lf = "<!doctype html>`n<html>`n  <head>`n    <title>x</title>`n  </head>`n  <body></body>`n</html>`n"
$crlf = $lf.Replace("`n", "`r`n")

foreach ($case in @(@{ Name = "LF"; Html = $lf }, @{ Name = "CRLF"; Html = $crlf })) {
  $html = $case.Html
  Test-Case "$($case.Name): insert then remove gives the same bytes" {
    $with = Add-AddonBlock $html
    Assert-True ((Get-BlockState $with) -eq "ok") "block not ok after insert"
    Assert-True ((Remove-AddonBlock $with) -ceq $html) "not byte-identical after remove"
  }
  Test-Case "$($case.Name): the block uses the file's own line breaks" {
    $with = Add-AddonBlock $html
    if ($case.Name -eq "LF") { Assert-True (-not $with.Contains("`r")) "CR added to an LF file" }
    else { Assert-True (-not ($with -match "[^`r]`n")) "bare LF added to a CRLF file" }
  }
  Test-Case "$($case.Name): installing twice keeps one block" {
    $twice = Add-AddonBlock (Add-AddonBlock $html)
    Assert-True ((Get-BlockState $twice) -eq "ok") "block not ok"
    Assert-True ((Remove-AddonBlock $twice) -ceq $html) "not byte-identical after remove"
  }
}

Test-Case "the block goes before the </head> line, after its indentation is kept" {
  $with = Add-AddonBlock $lf
  Assert-True ($with.IndexOf($BeginMarker) -lt $with.IndexOf("</head>")) "block is not before </head>"
  Assert-True ($with.Contains("$EndMarker`n  </head>")) "</head> line lost its indentation"
}

Test-Case "minified: </head> on one line with everything else" {
  $min = "<html><head><title>x</title></head><body></body></html>"
  $with = Add-AddonBlock $min
  Assert-True ((Get-BlockState $with) -eq "ok") "block not ok"
  Assert-True ((Remove-AddonBlock $with) -ceq $min) "not byte-identical after remove"
}

Test-Case "no </head> throws" {
  $threw = $false
  try { Add-AddonBlock "<html><body></body></html>" | Out-Null } catch { $threw = $true }
  Assert-True $threw "did not throw"
}

Test-Case "a block missing its end marker is broken and is not doubled" {
  $damaged = $lf.Replace("  </head>", "    $BeginMarker`n  </head>")
  Assert-True ((Get-BlockState $damaged) -eq "broken") "not reported broken"
  $threw = $false
  try { Add-AddonBlock $damaged | Out-Null } catch { $threw = $true }
  Assert-True $threw "install did not refuse"
}

Test-Case "two blocks are broken" {
  $with = Add-AddonBlock $lf
  $double = $with.Replace("  </head>", (New-AddonBlock "`n") + "  </head>")
  Assert-True ((Get-BlockState $double) -eq "broken") "not reported broken"
}

Test-Case "no block reads as none" {
  Assert-True ((Get-BlockState $lf) -eq "none") "not none"
}

Test-Case "Write-TextAtomic replaces the file and leaves no temp file" {
  $dir = Join-Path ([IO.Path]::GetTempPath()) ("rtl-addon-test-" + [guid]::NewGuid())
  New-Item -ItemType Directory $dir | Out-Null
  try {
    $file = Join-Path $dir "index.html"
    [IO.File]::WriteAllText($file, "old")
    Write-TextAtomic $file $crlf
    $bytes = [IO.File]::ReadAllBytes($file)
    Assert-True ([Text.Encoding]::UTF8.GetString($bytes) -ceq $crlf) "content differs"
    Assert-True ($bytes[0] -ne 0xEF) "a BOM was written"
    Assert-True (-not (Test-Path "$file.rtl-addon.tmp")) "temp file left behind"
  } finally {
    Remove-Item $dir -Recurse -Force
  }
}

if ($script:failed -eq 0) { Write-Host "`nall passed"; exit 0 }
Write-Host "`n$script:failed failed"
exit 1
