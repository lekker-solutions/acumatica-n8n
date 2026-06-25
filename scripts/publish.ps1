#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Build, publish to npm, and tag the release for n8n-nodes-acumatica.

.DESCRIPTION
  Run manually from anywhere. Publishes the version currently in package.json
  (or bump it first with -Version), then creates and pushes a matching git tag (vX.Y.Z).

  Steps: verify clean main -> pull -> (optional bump) -> promote CHANGELOG
  -> commit+push release prep -> npm login if needed -> lint -> build
  -> npm publish -> git tag -> git push tag -> GitHub Release.

  The CHANGELOG "## [Unreleased]" section is promoted to the released version
  automatically (dated, with a fresh empty Unreleased section left above and the
  compare links rewritten). The GitHub Release body is then taken from that
  "## [x.y.z]" section. Just keep adding notes under "## [Unreleased]" as you work.

.PARAMETER Version
  Optional. A semver string (e.g. 0.3.0) or an npm keyword (patch|minor|major).
  When supplied, package.json is bumped and the bump is committed and pushed to main first.

.PARAMETER Otp
  Optional npm 2FA one-time code (if your account requires 2FA to publish).

.PARAMETER DryRun
  Show what would be published; skip publish, tag, and push.

.EXAMPLE
  ./scripts/publish.ps1
  Publishes the current package.json version and tags it.

.EXAMPLE
  ./scripts/publish.ps1 -Version 0.3.0 -Otp 123456
  Bumps to 0.3.0, commits/pushes the bump, publishes, and tags v0.3.0.

.EXAMPLE
  ./scripts/publish.ps1 -DryRun
  Lists exactly what would ship without uploading or tagging.
#>
[CmdletBinding()]
param(
  [string]$Version,
  [string]$Otp,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

# Run a native command and throw if it exits non-zero.
function Exec {
  param(
    [Parameter(Mandatory)][string]$File,
    [Parameter(ValueFromRemainingArguments)][string[]]$CmdArgs
  )
  & $File @CmdArgs
  if ($LASTEXITCODE -ne 0) { throw "'$File $($CmdArgs -join ' ')' exited with code $LASTEXITCODE" }
}

# Promote CHANGELOG.md "## [Unreleased]" to "## [<version>] - <date>", leaving a fresh
# empty Unreleased section above and rewriting the compare links. Idempotent: returns
# $false (no change) if the version section already exists or there is nothing to promote.
function Promote-Changelog {
  param([Parameter(Mandatory)][string]$Version)

  if (-not (Test-Path CHANGELOG.md)) { Write-Host 'No CHANGELOG.md; skipping promotion.' -ForegroundColor Yellow; return $false }
  $content = Get-Content CHANGELOG.md -Raw

  if ($content -match "(?m)^## \[$([regex]::Escape($Version))\]") {
    Write-Host "CHANGELOG already has a [$Version] section; leaving it as is." -ForegroundColor Yellow
    return $false
  }
  if ($content -notmatch '(?m)^## \[Unreleased\]\s*$') {
    Write-Host 'No "## [Unreleased]" heading to promote; skipping.' -ForegroundColor Yellow
    return $false
  }

  $date = Get-Date -Format 'yyyy-MM-dd'

  # Insert the dated version heading below a now-empty Unreleased section; existing
  # Unreleased bullets fall under the new version heading.
  $content = $content -replace '(?m)^## \[Unreleased\][ \t]*$', "## [Unreleased]`n`n## [$Version] - $date"

  # Rewrite the link footer: point Unreleased at the new tag and add the version's tag link.
  $link = [regex]::Match($content, '(?m)^\[Unreleased\]:\s*(?<base>.*?)/compare/v[\d.]+\.\.\.HEAD\s*$')
  if ($link.Success) {
    $base = $link.Groups['base'].Value
    $content = $content -replace '(?m)^\[Unreleased\]:\s*.*?/compare/v[\d.]+\.\.\.HEAD\s*$',
      "[Unreleased]: $base/compare/v$Version...HEAD`n[$Version]: $base/releases/tag/v$Version"
  } else {
    Write-Host 'Could not find the [Unreleased] compare link to rewrite; add the version link manually.' -ForegroundColor Yellow
  }

  Set-Content -Path CHANGELOG.md -Value $content -NoNewline -Encoding utf8
  Write-Host "Promoted CHANGELOG [Unreleased] -> [$Version] - $date." -ForegroundColor Green
  return $true
}

# Always operate from the repo root (parent of this scripts/ dir).
Set-Location (Split-Path $PSScriptRoot -Parent)

# 1. Must be on main with a clean working tree.
$branch = git rev-parse --abbrev-ref HEAD
if ($branch -ne 'main') { throw "Not on main (on '$branch'). Run 'git checkout main' first." }
if (git status --porcelain) { throw "Working tree is not clean. Commit or stash changes first." }

# 2. Sync with origin.
Exec git pull --ff-only

# 3. Optional version bump.
if ($Version) {
  Exec npm version $Version --no-git-tag-version
}

$pkgVersion = (Get-Content package.json -Raw | ConvertFrom-Json).version
$tag = "v$pkgVersion"
Write-Host "Releasing $tag" -ForegroundColor Cyan

# 3a. Promote the CHANGELOG, then commit and push release prep (bump and/or changelog).
$changelogPromoted = Promote-Changelog -Version $pkgVersion
$prep = @()
if ($Version)           { $prep += 'package.json', 'package-lock.json' }
if ($changelogPromoted) { $prep += 'CHANGELOG.md' }
if ($prep.Count) {
  Exec git add @prep
  Exec git commit -m "Release $pkgVersion"
  Exec git push origin main
}

# 4. Refuse to clobber an existing tag.
if (git tag -l $tag)                  { throw "Tag $tag already exists locally." }
if (git ls-remote --tags origin $tag) { throw "Tag $tag already exists on origin." }

# 5. Ensure we're logged in to npm.
npm whoami 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host "Not logged in to npm; launching 'npm login'..." -ForegroundColor Yellow
  Exec npm login
}

# 6. Verify before shipping.
Exec npm run lint
Exec npm run build

# 7. Publish.
$publishArgs = @('publish', '--access', 'public')
if ($Otp)    { $publishArgs += @('--otp', $Otp) }
if ($DryRun) { $publishArgs += '--dry-run' }
Exec npm @publishArgs

if ($DryRun) {
  Write-Host "Dry run complete - nothing published, tagged, or pushed." -ForegroundColor Green
  return
}

# 8. Tag the release and push the tag.
Exec git tag $tag
Exec git push origin $tag
Write-Host "Published $pkgVersion and pushed tag $tag." -ForegroundColor Green

# 9. Publish a GitHub Release from the matching CHANGELOG section (best-effort).
#    Pulls the body between "## [x.y.z]" and the next "## [" heading.
if (Get-Command gh -ErrorAction SilentlyContinue) {
  $notes = $null
  if (Test-Path CHANGELOG.md) {
    $changelog = Get-Content CHANGELOG.md -Raw
    $m = [regex]::Match($changelog, "(?ms)^## \[$([regex]::Escape($pkgVersion))\].*?\n(.*?)(?=^## \[|\z)")
    if ($m.Success) { $notes = $m.Groups[1].Value.Trim() }
  }
  if (-not $notes) {
    Write-Host "No CHANGELOG section for $pkgVersion; creating release with auto-generated notes." -ForegroundColor Yellow
    Exec gh release create $tag --title $tag --generate-notes
  } else {
    $notesFile = New-TemporaryFile
    Set-Content -Path $notesFile -Value $notes -Encoding utf8
    Exec gh release create $tag --title $tag --notes-file $notesFile
    Remove-Item $notesFile -Force
  }
  Write-Host "Created GitHub Release $tag." -ForegroundColor Green
} else {
  Write-Host "gh CLI not found; skipped GitHub Release. Create it manually from tag $tag." -ForegroundColor Yellow
}
