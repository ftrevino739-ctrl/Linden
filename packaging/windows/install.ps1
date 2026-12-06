$ErrorActionPreference = 'Stop'
$installDir = Join-Path $env:LOCALAPPDATA 'Programs\Linden'
$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
New-Item -ItemType Directory -Force -Path $installDir | Out-Null
Copy-Item (Join-Path $PSScriptRoot 'linden.exe') (Join-Path $installDir 'linden.exe') -Force
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut((Join-Path $startMenu 'Linden.lnk'))
$shortcut.TargetPath = Join-Path $installDir 'linden.exe'
$shortcut.WorkingDirectory = $installDir
$shortcut.Description = 'Linden browser launcher'
$shortcut.Save()
Write-Host "Installed Linden launcher to $installDir"
Write-Host 'Mozilla Firefox must be installed separately until Linden ships its own Gecko build.'
