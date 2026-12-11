[CmdletBinding()]
param(
  [string]$SourceDirectory,
  [string]$RepositoryRoot,
  [switch]$PrepareOnly,
  [switch]$Package,
  [string]$SignedXpiPath = $env:LINDEN_SIGNED_XPI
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

$prepareScript = Join-Path $scriptRoot "prepare-source.ps1"
& $prepareScript -SourceDirectory $SourceDirectory -RepositoryRoot $RepositoryRoot
if ($LASTEXITCODE -ne 0) {
  throw "Pinned Firefox source preparation failed."
}
if ($PrepareOnly) {
  Write-Host "Preparation complete. No Firefox build was started."
  exit 0
}

$pythonCommand = Get-Command python3 -ErrorAction SilentlyContinue
if ($null -ne $pythonCommand) {
  $pythonExecutable = $pythonCommand.Source
  $pythonPrefix = @()
} else {
  $pythonCommand = Get-Command py -ErrorAction SilentlyContinue
  if ($null -eq $pythonCommand) {
    throw "Python 3 was not found. Run this script from MozillaBuild or install Mozilla's required Python."
  }
  $pythonExecutable = $pythonCommand.Source
  $pythonPrefix = @("-3")
}

$sourceGitRepository = (& git -C $SourceDirectory remote get-url origin).Trim()
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($sourceGitRepository)) {
  throw "Could not resolve the pinned Mozilla Git remote."
}
$sourceGitChangeset = (& git -C $SourceDirectory rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($sourceGitChangeset)) {
  throw "Could not resolve the pinned Mozilla Git changeset."
}
# Firefox Artifact Mode needs these values to deepen shallow Git clones when
# locating native artifacts for the pinned source revision.
$env:MOZ_SOURCE_GIT_REPO = $sourceGitRepository
$env:MOZ_SOURCE_GIT_CHANGESET = $sourceGitChangeset
Write-Host "Artifact source: $env:MOZ_SOURCE_GIT_REPO @ $env:MOZ_SOURCE_GIT_CHANGESET"

Push-Location $SourceDirectory
try {
  Write-Host "Building pinned Linden Gecko in obj-linden..."
  & $pythonExecutable @pythonPrefix "mach" "build"
  if ($LASTEXITCODE -ne 0) {
    throw "Firefox mach build failed with exit code $LASTEXITCODE."
  }
}
finally {
  Pop-Location
}

$objectDirectory = Join-Path $SourceDirectory "obj-linden"
$applicationDirectory = Join-Path $objectDirectory "dist\bin"
if (-not (Test-Path -LiteralPath (Join-Path $applicationDirectory "application.ini"))) {
  throw "Firefox build did not create $applicationDirectory\application.ini. Inspect mach output and MOZ_OBJDIR."
}

if ($Package) {
  if (-not [string]::IsNullOrWhiteSpace($SignedXpiPath)) {
    $stageScript = Join-Path $scriptRoot "stage-distribution.ps1"
    & $stageScript -FirefoxInstallPath $applicationDirectory -SignedXpiPath $SignedXpiPath
    if ($LASTEXITCODE -ne 0) {
      throw "Linden Start staging failed."
    }
  } else {
    Write-Host "No signed Linden Start XPI supplied; packaging the native Linden browser without the optional extension."
  }

  Push-Location $SourceDirectory
  try {
    & $pythonExecutable @pythonPrefix "mach" "package"
    if ($LASTEXITCODE -ne 0) {
      throw "Firefox mach package failed with exit code $LASTEXITCODE."
    }
  }
  finally {
    Pop-Location
  }
  Write-Host "Packaged Gecko output is under $(Join-Path $objectDirectory 'dist')."
} else {
  Write-Host "Linden Gecko build completed. Run it from MozillaBuild with:"
  Write-Host "  cd $($SourceDirectory -replace '\\','/')"
  Write-Host "  ./mach run"
  Write-Host "For release packaging, obtain a Mozilla-signed XPI and rerun with -Package -SignedXpiPath <file>."
}
