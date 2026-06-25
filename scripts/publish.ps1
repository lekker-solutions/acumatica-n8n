#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Build, publish to npm, and tag the release for n8n-nodes-acumatica.

.DESCRIPTION
  Run manually from anywhere. Publishes the version currently in package.json
  (or bump it first with -Version), then creates and pushes a matching git tag (vX.Y.Z).

  Steps: verify clean main -> pull -> (optional bump+commit+push) -> npm login if needed
  -> lint -> build -> npm publish -> git tag -> git push tag -> GitHub Release.

  The GitHub Release body is taken from the matching "## [x.y.z]" section in
  CHANGELOG.md, so rename the "## [Unreleased]" heading to the version you are
  releasing before running this (and add the dated compare link).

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

# Always operate from the repo root (parent of this scripts/ dir).
Set-Location (Split-Path $PSScriptRoot -Parent)

# 1. Must be on main with a clean working tree.
$branch = git rev-parse --abbrev-ref HEAD
if ($branch -ne 'main') { throw "Not on main (on '$branch'). Run 'git checkout main' first." }
if (git status --porcelain) { throw "Working tree is not clean. Commit or stash changes first." }

# 2. Sync with origin.
Exec git pull --ff-only

# 3. Optional version bump (committed and pushed before publishing).
if ($Version) {
  Exec npm version $Version --no-git-tag-version
  $bumped = (Get-Content package.json -Raw | ConvertFrom-Json).version
  Exec git add package.json package-lock.json
  Exec git commit -m "Release $bumped"
  Exec git push origin main
}

$pkgVersion = (Get-Content package.json -Raw | ConvertFrom-Json).version
$tag = "v$pkgVersion"
Write-Host "Releasing $tag" -ForegroundColor Cyan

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
