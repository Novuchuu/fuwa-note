# Writes the GitHub release notes for one version: its section of CHANGELOG.md ("## 0.2.0 (date)"), plus the files.
# Used by make-release.bat. Exits 1 when CHANGELOG.md has no section for that version yet.
param([Parameter(Mandatory = $true)][string]$Version, [Parameter(Mandatory = $true)][string]$Out)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$text = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root 'CHANGELOG.md')
$pattern = '(?ms)^## \[?' + [regex]::Escape($Version) + '\b[^\r\n]*\r?\n(.*?)(?=^## |\z)'
$m = [regex]::Match($text, $pattern)
if (-not $m.Success -or -not $m.Groups[1].Value.Trim()) { exit 1 }
$notes = $m.Groups[1].Value.Trim() + "`n`n### Downloads`n" +
  "- **Android:** ``fuwa-note-$Version.apk```n" +
  "- **Windows:** ``fuwa-note-$Version-setup.exe`` (Windows may say ""unknown publisher"": More info, then Run anyway)`n" +
  "- ``SHA256SUMS.txt`` to check the files`n"
[IO.File]::WriteAllText($Out, $notes, (New-Object Text.UTF8Encoding $false))
exit 0
