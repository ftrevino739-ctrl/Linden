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

$bootstrapUrl = "https://raw.githubusercontent.com/mozilla-firefox/firefox/refs/heads/main/python/mozboot/bin/bootstrap.py"
$bootstrapDirectory = Split-Path -Parent $SourceDirectory
$bootstrapPath = Join-Path $bootstrapDirectory "bootstrap.py"

Write-Host "Linden Gecko build preparation"
Write-Host "This prepares a Mozilla Firefox source checkout. It does not modify an installed Firefox profile."

if (-not (Get-Command python3 -ErrorAction SilentlyContinue)) {
  throw "python3 was not found. Install MozillaBuild and run this script from a PowerShell session started inside the MozillaBuild shell."
}

if (-not (Test-Path (Join-Path $SourceDirectory "mach"))) {
  if (Test-Path $SourceDirectory) {
    throw "The source directory exists but does not contain mach: $SourceDirectory. Choose a new source directory or verify the checkout manually."
  }

  New-Item -ItemType Directory -Path $bootstrapDirectory -Force | Out-Null

  if (-not (Test-Path $bootstrapPath)) {
    Write-Host "Downloading Mozilla's current bootstrap script."
    Invoke-WebRequest -Uri $bootstrapUrl -OutFile $bootstrapPath
  }

  Write-Host "Starting Mozilla bootstrap. Follow its prompts and choose the source directory:"
  Write-Host $SourceDirectory
  Push-Location $bootstrapDirectory
  try {
    & python3 $bootstrapPath --no-interactive --no-system-changes --application-choice browser_artifact_mode
    if ($LASTEXITCODE -ne 0) {
      throw "Mozilla bootstrap failed with exit code $LASTEXITCODE."
    }
  }
  finally {
    Pop-Location
  }
}

if (-not (Test-Path (Join-Path $SourceDirectory "mach"))) {
  throw "The bootstrap finished without a Firefox source checkout at $SourceDirectory. Check the destination selected in the bootstrap prompts."
}

$syncScript = Join-Path $scriptRoot "sync-source.ps1"
& $syncScript -SourceDirectory $SourceDirectory -RepositoryRoot $RepositoryRoot
if ($LASTEXITCODE -ne 0) {
  throw "Pinned Mozilla source synchronization failed."
}

$brandingScript = Join-Path $RepositoryRoot "firefox\build\prepare-branding.py"
& python3 $brandingScript --source $SourceDirectory
if ($LASTEXITCODE -ne 0) {
  throw "Linden Firefox branding preparation failed with exit code $LASTEXITCODE."
}

$mozconfigSource = Join-Path $RepositoryRoot "firefox\build\mozconfig.win"
Copy-Item -LiteralPath $mozconfigSource -Destination (Join-Path $SourceDirectory "mozconfig") -Force

Write-Host "Firefox source: $SourceDirectory"
Write-Host "Linden branding and mozconfig are prepared."
Write-Host "Next, in the MozillaBuild shell:"
Write-Host "  cd $($SourceDirectory -replace '\\','/')"
Write-Host "  ./mach build"
Write-Host "  ./mach run"
