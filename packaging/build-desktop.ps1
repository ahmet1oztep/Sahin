# Package the pinned Electron distribution directly. No installer builder or duplicate server.
param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root 'apps/desktop'
$work = Join-Path ([IO.Path]::GetTempPath()) ('sahin-electron-'+[guid]::NewGuid())
try {
 New-Item $work -ItemType Directory | Out-Null
 Copy-Item (Join-Path $source 'package.json') $work
 Push-Location $work
 try {
  & npm.cmd install --no-audit --no-fund --include=dev
  if ($LASTEXITCODE -ne 0) { throw 'Electron dependency installation failed' }
 } finally { Pop-Location }
 $distribution = Join-Path $work 'node_modules/electron/dist'
 New-Item $Destination -ItemType Directory -Force | Out-Null
 Copy-Item (Join-Path $distribution '*') $Destination -Recurse -Force
 Rename-Item (Join-Path $Destination 'electron.exe') 'Sahin.exe'
 $app = Join-Path $Destination 'resources/app'
 New-Item $app -ItemType Directory -Force | Out-Null
 Copy-Item (Join-Path $source '*') $app -Recurse -Force
 $exe = Join-Path $Destination 'Sahin.exe'
 $stdout = Join-Path $work 'desktop-out.txt'
 $stderr = Join-Path $work 'desktop-err.txt'
 $proc = Start-Process -FilePath $exe -ArgumentList '--smoke-test','--disable-gpu' -WorkingDirectory $Destination -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
 try {
  if (!$proc.WaitForExit(60000)) { throw 'Desktop smoke timeout' }
  if ($proc.ExitCode -ne 0 -or !(Select-String -Path $stdout -Pattern 'SAHIN_DESKTOP_SMOKE_OK' -Quiet)) {
   Get-Content $stdout,$stderr
   throw 'Desktop smoke failed'
  }
  Write-Host 'SAHIN_DESKTOP_SMOKE_OK'
 } finally {
  if (!$proc.HasExited) { & taskkill.exe /PID $proc.Id /T /F | Out-Host }
 }
} finally { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
