# Package the pinned Electron distribution directly. No installer builder or duplicate server.
param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root 'apps/desktop'
$work = Join-Path ([IO.Path]::GetTempPath()) ('sahin-electron-'+[guid]::NewGuid())
try {
 New-Item $work -ItemType Directory | Out-Null
 # Download the exact official binary archive, rather than relying on npm lifecycle scripts.
 $manifest = Get-Content (Join-Path $source 'package.json') -Raw | ConvertFrom-Json
 $version = $manifest.devDependencies.electron
 if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Electron version must be pinned' }
 $filename = "electron-v$version-win32-x64.zip"
 $release = "https://github.com/electron/electron/releases/download/v$version"
 $archive = Join-Path $work $filename
 $checksums = Join-Path $work 'SHASUMS256.txt'
 Invoke-WebRequest -Uri "$release/SHASUMS256.txt" -OutFile $checksums
 Invoke-WebRequest -Uri "$release/$filename" -OutFile $archive
 $pattern = '^([a-fA-F0-9]{64})\s+\*?'+[regex]::Escape($filename)+'\s*$'
 $matching = @(Get-Content $checksums | Where-Object { $_ -match $pattern })
 if ($matching.Count -ne 1 -or $matching[0] -notmatch $pattern) { throw 'Electron checksum missing' }
 $expected = $Matches[1]
 if ((Get-FileHash $archive -Algorithm SHA256).Hash -ne $expected) { throw 'Electron checksum mismatch' }
 New-Item $Destination -ItemType Directory -Force | Out-Null
 Expand-Archive -LiteralPath $archive -DestinationPath $Destination -Force
 if (!(Test-Path (Join-Path $Destination 'electron.exe'))) { throw 'Electron executable missing' }
 Rename-Item (Join-Path $Destination 'electron.exe') 'Sahin.exe'
 $app = Join-Path $Destination 'resources/app'
 New-Item $app -ItemType Directory -Force | Out-Null
 Copy-Item (Join-Path $source '*') $app -Recurse -Force
 Copy-Item (Join-Path $root 'assets/brand/sahin-original.webp'),(Join-Path $root 'assets/brand/sahin.ico') $app
 $exe = Join-Path $Destination 'Sahin.exe'
 # Replace the actual PE icon before smoke testing and payload hashing.
 $csc = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
 $iconTool = Join-Path $work 'SahinIconResource.exe'
 & $csc /nologo /target:exe /platform:x64 "/out:$iconTool" (Join-Path $root 'packaging/desktop-icon/Program.cs')
 if ($LASTEXITCODE -ne 0) { throw 'Icon resource helper compilation failed' }
 & $iconTool $exe (Join-Path $root 'assets/brand/sahin.ico')
 if ($LASTEXITCODE -ne 0) { throw 'Desktop PE icon resource verification failed' }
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
