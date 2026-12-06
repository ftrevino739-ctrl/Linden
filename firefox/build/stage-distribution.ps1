[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$FirefoxInstallPath,

  [Parameter(Mandatory = $true)]
  [string]$SignedXpiPath
)

$ErrorActionPreference = "Stop"
$addonId = "linden-start@linden.browser"
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$applicationPath = (Resolve-Path $FirefoxInstallPath).Path

if ($applicationPath.EndsWith(".app", [StringComparison]::OrdinalIgnoreCase)) {
  $resourceDirectory = Join-Path $applicationPath "Contents\Resources"
} else {
  $resourceDirectory = $applicationPath
}

if (-not (Test-Path (Join-Path $resourceDirectory "application.ini"))) {
  throw "Firefox application.ini was not found. Pass an unpacked Firefox install directory or a macOS app bundle."
}

$xpiPath = (Resolve-Path $SignedXpiPath).Path
if ([IO.Path]::GetExtension($xpiPath) -cne ".xpi") {
  throw "A signed .xpi file is required."
}

$pythonCommand = Get-Command python3 -ErrorAction SilentlyContinue
if ($null -ne $pythonCommand) {
  $pythonExecutable = $pythonCommand.Source
  $pythonPrefix = @()
} else {
  $pythonCommand = Get-Command py -ErrorAction SilentlyContinue
  if ($null -eq $pythonCommand) {
    throw "Python 3 is required to inspect the XPI archive."
  }
  $pythonExecutable = $pythonCommand.Source
  $pythonPrefix = @("-3")
}

$validationCode = @'
import json
import sys
import zipfile

xpi_path, expected_id = sys.argv[1:3]
required = {
    "manifest.json",
    "META-INF/manifest.mf",
    "META-INF/mozilla.sf",
    "META-INF/mozilla.rsa",
}

try:
    with zipfile.ZipFile(xpi_path) as archive:
        missing = sorted(required - set(archive.namelist()))
        if missing:
            raise SystemExit("XPI lacks Mozilla signature metadata or is incomplete: " + ", ".join(missing))
        manifest = json.loads(archive.read("manifest.json"))
except (OSError, zipfile.BadZipFile, json.JSONDecodeError) as error:
    raise SystemExit("Could not read the signed XPI: " + str(error))

addon_id = manifest.get("browser_specific_settings", {}).get("gecko", {}).get("id")
if addon_id != expected_id:
    raise SystemExit("XPI add-on ID does not match Linden Start: " + repr(addon_id))
'@

& $pythonExecutable @pythonPrefix -c $validationCode $xpiPath $addonId
if ($LASTEXITCODE -ne 0) {
  throw "The XPI validation failed. Stage a Mozilla-signed Linden Start XPI."
}

$distributionDirectory = Join-Path $resourceDirectory "distribution"
$extensionDirectory = Join-Path $distributionDirectory "extensions"
$profileChromeDirectory = Join-Path $resourceDirectory "browser\defaults\profile\chrome"

New-Item -ItemType Directory -Path $extensionDirectory -Force | Out-Null
New-Item -ItemType Directory -Path $profileChromeDirectory -Force | Out-Null

Copy-Item -LiteralPath (Join-Path $repositoryRoot "firefox\distribution\distribution.ini") -Destination (Join-Path $distributionDirectory "distribution.ini") -Force
Copy-Item -LiteralPath $xpiPath -Destination (Join-Path $extensionDirectory ($addonId + ".xpi")) -Force
Copy-Item -LiteralPath (Join-Path $repositoryRoot "firefox\theme\userChrome.css") -Destination (Join-Path $profileChromeDirectory "userChrome.css") -Force

Write-Host "Linden defaults staged in $resourceDirectory"
Write-Host "Firefox installs the signed extension on first profile startup."
Write-Host "Staging writes only to the application directory. Use a dedicated Linden profile for first startup."
