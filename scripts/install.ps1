# Copies the packaged build into %LOCALAPPDATA%\Programs\WebsiteRecX
# and puts a launcher on the Desktop.
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$built = Join-Path $root 'dist\WebsiteRecX-win32-x64'
$target = Join-Path $env:LOCALAPPDATA 'Programs\WebsiteRecX'

if (-not (Test-Path (Join-Path $built 'WebsiteRecX.exe'))) {
  Write-Output 'No build found. Run "npm run package" first.'
  exit 1
}

Get-Process WebsiteRecX -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2

if (Test-Path $target) { Remove-Item $target -Recurse -Force }
New-Item -ItemType Directory -Force $target | Out-Null
Copy-Item (Join-Path $built '*') $target -Recurse -Force

$exe = Join-Path $target 'WebsiteRecX.exe'
$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop 'WebsiteRecX.lnk'

$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($lnk)
$sc.TargetPath = $exe
$sc.WorkingDirectory = $target
$sc.IconLocation = $exe + ',0'
$sc.Description = 'WebsiteRecX - player and recorder'
$sc.Save()

Write-Output ('installed: ' + $exe)
Write-Output ('shortcut:  ' + $lnk)
