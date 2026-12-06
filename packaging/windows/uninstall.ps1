$ErrorActionPreference = 'Stop'
$installDir = Join-Path $env:LOCALAPPDATA 'Programs\Linden'
$shortcut = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Linden.lnk'
Remove-Item $installDir -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $shortcut -Force -ErrorAction SilentlyContinue
Write-Host 'Removed Linden launcher files. User profile and browsing data were kept.'
