[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$scriptPaths = @(
  "sync-source.ps1",
  "prepare-source.ps1",
  "build-gecko.ps1",
  "stage-distribution.ps1",
  "test-sync-source.ps1"
)
foreach ($scriptName in $scriptPaths) {
  $tokens = $null
  $parseErrors = $null
  [System.Management.Automation.Language.Parser]::ParseFile(
    (Join-Path $PSScriptRoot $scriptName),
    [ref]$tokens,
    [ref]$parseErrors
  ) | Out-Null
  if ($parseErrors.Count -gt 0) {
    throw "PowerShell syntax errors in ${scriptName}: $($parseErrors -join '; ')"
  }
}

$syncScript = Join-Path $PSScriptRoot "sync-source.ps1"
$temporaryRoot = Join-Path ([IO.Path]::GetTempPath()) ("linden-gecko-sync-" + [guid]::NewGuid().ToString("N"))
$upstream = Join-Path $temporaryRoot "upstream"
$source = Join-Path $temporaryRoot "source"
New-Item -ItemType Directory -Path $upstream,$source -Force | Out-Null

$originalRepository = $env:LINDEN_FIREFOX_REPOSITORY
$originalRevision = $env:LINDEN_FIREFOX_REVISION
$originalVersion = $env:LINDEN_FIREFOX_VERSION

function Invoke-Git {
  param([string]$Directory,[string[]]$GitArgs)
  & git -C $Directory @GitArgs
  if ($LASTEXITCODE -ne 0) {
    throw "Git command failed in ${Directory}: git $($GitArgs -join ' ')"
  }
}

try {
  Invoke-Git $upstream @("init","-b","main")
  Invoke-Git $upstream @("config","user.name","Linden Tests")
  Invoke-Git $upstream @("config","user.email","tests@linden.invalid")
  $machDirectory = Join-Path $upstream "browser\\config"
  New-Item -ItemType Directory -Path $machDirectory -Force | Out-Null
  Set-Content -LiteralPath (Join-Path $upstream "mach") -Value "# fixture"
  Set-Content -LiteralPath (Join-Path $machDirectory "version.txt") -Value "7.8.9"
  Invoke-Git $upstream @("add",".")
  Invoke-Git $upstream @("commit","-m","Firefox source fixture")
  $revision = (& git -C $upstream rev-parse HEAD).Trim()
  if ($LASTEXITCODE -ne 0) { throw "Could not read the fixture revision." }

  $env:LINDEN_FIREFOX_REPOSITORY = $upstream
  $env:LINDEN_FIREFOX_REVISION = $revision
  $env:LINDEN_FIREFOX_VERSION = "7.8.9"

  & $syncScript -SourceDirectory $source
  if ($LASTEXITCODE -ne 0) { throw "Pinned Firefox synchronization failed." }
  $actualRevision = (& git -C $source rev-parse HEAD).Trim()
  if ($LASTEXITCODE -ne 0 -or $actualRevision -ne $revision) {
    throw "Windows source synchronizer did not check out the pinned commit."
  }

  $trackedVersion = Join-Path $source "browser\\config\\version.txt"
  Set-Content -LiteralPath $trackedVersion -Value "local edit"
  $rejected = $false
  try {
    & $syncScript -SourceDirectory $source
  } catch {
    if ($_.Exception.Message -match "tracked local changes") {
      $rejected = $true
    } else {
      throw
    }
  }
  if (-not $rejected) {
    throw "Windows source synchronizer did not reject tracked local edits."
  }
  if ((Get-Content -LiteralPath $trackedVersion -Raw).Trim() -ne "local edit") {
    throw "Windows source synchronizer overwrote a tracked local edit."
  }

  Write-Host "Windows Gecko source synchronization tests passed."
}
finally {
  $env:LINDEN_FIREFOX_REPOSITORY = $originalRepository
  $env:LINDEN_FIREFOX_REVISION = $originalRevision
  $env:LINDEN_FIREFOX_VERSION = $originalVersion
  Remove-Item -LiteralPath $temporaryRoot -Recurse -Force -ErrorAction SilentlyContinue
}

# The dirty-tree safety assertion intentionally invokes Git with exit code 1.
# Reset it so PowerShell does not propagate that expected native status to CI.
$global:LASTEXITCODE = 0
