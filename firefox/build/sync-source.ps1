[CmdletBinding()]
param(
  [string]$SourceDirectory,
  [string]$RepositoryRoot
)

$ErrorActionPreference = "Stop"
$scriptRoot = $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($scriptRoot)) {
  $scriptPath = $PSCommandPath
  if ([string]::IsNullOrWhiteSpace($scriptPath)) {
    $scriptPath = $MyInvocation.MyCommand.Path
  }
  if ([string]::IsNullOrWhiteSpace($scriptPath)) {
    throw "Could not resolve the current Linden PowerShell script path."
  }
  $scriptRoot = Split-Path -Parent $scriptPath
}

if ([string]::IsNullOrWhiteSpace($RepositoryRoot)) {
  $RepositoryRoot = (Resolve-Path (Join-Path $scriptRoot "..\..")).Path
}
if ([string]::IsNullOrWhiteSpace($SourceDirectory)) {
  $sourceHome = if (-not [string]::IsNullOrWhiteSpace($env:USERPROFILE)) {
    $env:USERPROFILE
  } else {
    $HOME
  }
  $SourceDirectory = Join-Path (Join-Path $sourceHome "mozilla-source") "firefox"
}

$lockPath = Join-Path $scriptRoot "source-lock.json"
if (-not (Test-Path -LiteralPath $lockPath)) {
  throw "Firefox source lock not found: $lockPath"
}
$lock = Get-Content -LiteralPath $lockPath -Raw | ConvertFrom-Json
$repository = if ($env:LINDEN_FIREFOX_REPOSITORY) { $env:LINDEN_FIREFOX_REPOSITORY } else { $lock.repository }
$revision = if ($env:LINDEN_FIREFOX_REVISION) { $env:LINDEN_FIREFOX_REVISION } else { $lock.revision }
$expectedVersion = if ($env:LINDEN_FIREFOX_VERSION) { $env:LINDEN_FIREFOX_VERSION } else { $lock.version }

if ($revision -notmatch '^[0-9a-f]{40}$') {
  throw "Firefox revision must be a full 40-character Git commit SHA: $revision"
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw "Git was not found on PATH. Install Git and open MozillaBuild again."
}

if (Test-Path -LiteralPath $SourceDirectory -PathType Leaf) {
  throw "Firefox source path is not a directory: $SourceDirectory"
}
New-Item -ItemType Directory -Path $SourceDirectory -Force | Out-Null
$gitDirectory = Join-Path $SourceDirectory ".git"

if (-not (Test-Path -LiteralPath $gitDirectory -PathType Container)) {
  $existing = Get-ChildItem -LiteralPath $SourceDirectory -Force | Select-Object -First 1
  if ($null -ne $existing) {
    throw "Refusing to initialize a non-empty, non-Git source directory: $SourceDirectory"
  }
  & git -C $SourceDirectory init
  if ($LASTEXITCODE -ne 0) { throw "Could not initialize the Firefox source repository." }
}

& git -C $SourceDirectory diff --cached --quiet
if ($LASTEXITCODE -ne 0) {
  throw "Firefox source contains staged local changes. Commit or back them up before syncing."
}
& git -C $SourceDirectory diff --quiet
if ($LASTEXITCODE -ne 0) {
  $changedFiles = @(& git -C $SourceDirectory diff --name-only)
  $configureRelativePath = "browser/moz.configure"
  if ($changedFiles.Count -ne 1 -or $changedFiles[0] -ne $configureRelativePath) {
    throw "Firefox source contains tracked local changes beyond Linden's generated app identity patch. Nothing was reverted."
  }

  $baselineLines = @(& git -C $SourceDirectory show "HEAD:$configureRelativePath")
  if ($LASTEXITCODE -ne 0) { throw "Could not inspect the pinned Firefox app configuration." }
  $newline = [string][char]10
  $baseline = ($baselineLines -join $newline) + $newline
  $expected = $baseline.Replace(
    'imply_option("MOZ_APP_VENDOR", "Mozilla")',
    'imply_option("MOZ_APP_VENDOR", "Linden")'
  ).Replace(
    'imply_option("MOZ_APP_ID", "{ec8030f7-c20a-464f-9b0e-13a3a9e97384}")',
    'imply_option("MOZ_APP_ID", "{4d2c9e62-8f41-4ad3-a2b7-1d8c6a7f90b3}")'
  )
  $current = [System.IO.File]::ReadAllText((Join-Path $SourceDirectory $configureRelativePath))
  $current = $current.Replace(([string][char]13 + $newline), $newline)
  if ($expected -eq $baseline -or $current -ne $expected) {
    throw "Firefox source contains edits beyond the exact Linden app identity patch. Nothing was reverted."
  }

  & git -C $SourceDirectory checkout -- $configureRelativePath
  if ($LASTEXITCODE -ne 0) { throw "Could not reset Linden's generated app identity patch." }
}
& git -C $SourceDirectory diff --quiet
if ($LASTEXITCODE -ne 0) {
  throw "Firefox source contains tracked local changes. Commit or back them up before syncing."
}

$remoteName = $null
$remotes = @(& git -C $SourceDirectory remote)
if ($LASTEXITCODE -ne 0) { throw "Could not inspect Firefox Git remotes." }
foreach ($candidate in $remotes) {
  $candidateUrl = (& git -C $SourceDirectory remote get-url $candidate)
  if ($LASTEXITCODE -eq 0 -and $candidateUrl.Trim() -eq $repository) {
    $remoteName = $candidate
    break
  }
}

if (-not $remoteName) {
  $remoteName = "linden-upstream"
  $suffix = 1
  while ($remotes -contains $remoteName) {
    $remoteName = "linden-upstream-$suffix"
    $suffix++
  }
  & git -C $SourceDirectory remote add $remoteName $repository
  if ($LASTEXITCODE -ne 0) { throw "Could not add the official Mozilla source remote." }
}

$currentRevision = (& git -C $SourceDirectory rev-parse HEAD 2>$null)
if ($currentRevision -ne $revision) {
  Write-Host "Fetching pinned Firefox $expectedVersion ($revision)"
  & git -C $SourceDirectory fetch --no-tags --depth=1 $remoteName $revision
  if ($LASTEXITCODE -ne 0) { throw "Could not fetch pinned Firefox revision $revision." }
  & git -C $SourceDirectory checkout --detach --force FETCH_HEAD
  if ($LASTEXITCODE -ne 0) { throw "Could not check out the pinned Firefox revision." }
}

$actualRevision = (& git -C $SourceDirectory rev-parse HEAD).Trim()
if ($actualRevision -ne $revision) {
  throw "Firefox checkout mismatch: expected $revision, got $actualRevision"
}
$versionPath = Join-Path $SourceDirectory "browser/config/version.txt"
if (-not (Test-Path -LiteralPath $versionPath)) {
  throw "Mozilla version file not found: $versionPath"
}
$actualVersion = (Get-Content -LiteralPath $versionPath -Raw).Trim()
if ($actualVersion -ne $expectedVersion) {
  throw "Firefox version mismatch: expected $expectedVersion, got $actualVersion"
}
if (-not (Test-Path -LiteralPath (Join-Path $SourceDirectory "mach"))) {
  throw "Pinned source does not contain the Firefox mach entry point."
}

Write-Host "Pinned Mozilla Firefox source ready."
Write-Host "  Version: $actualVersion"
Write-Host "  Revision: $actualRevision"
Write-Host "  Source: $SourceDirectory"
