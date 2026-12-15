$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'dist/SAHIN-MARKET'
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item $out -ItemType Directory -Force | Out-Null
$csc = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (!(Test-Path $csc)) { throw 'Windows C# compiler missing' }
$node = (Get-Command node.exe).Source
foreach ($item in @(@{Folder='01-Market-Yerel-Sunucusu';Kind='local';Exe='SahinMarket.exe'},@{Folder='05-Merkezi-Sunucu';Kind='central';Exe='SahinMerkez.exe'})) {
 $dest = Join-Path $out $item.Folder
 New-Item (Join-Path $dest 'runtime') -ItemType Directory -Force | Out-Null
 Copy-Item $node (Join-Path $dest 'runtime/node.exe')
 Copy-Item (Join-Path $root 'packages') $dest -Recurse
 New-Item (Join-Path $dest 'apps') -ItemType Directory -Force | Out-Null
 Copy-Item (Join-Path $root 'apps/runtime') (Join-Path $dest 'apps/runtime') -Recurse
 Set-Content (Join-Path $dest 'runtime-kind.txt') $item.Kind -Encoding ascii
 $exe=Join-Path $dest $item.Exe
 & $csc /nologo /target:exe /platform:x64 "/out:$exe" (Join-Path $root 'packaging/Launcher.cs')
 if ($LASTEXITCODE -ne 0) { throw 'Launcher compilation failed' }
 & $exe --check
 if ($LASTEXITCODE -ne 0) { throw 'Runtime smoke failed' }
 Remove-Item (Join-Path $dest 'data') -Recurse -Force
}
Copy-Item (Join-Path $root 'delivery/*') $out -Recurse -Force
New-Item (Join-Path $out '10-Gelistirici-Kaynak-Kodlari') -ItemType Directory -Force | Out-Null
foreach ($name in @('packages','apps','tests','scripts','docs','packaging','delivery','README.md')) { Copy-Item (Join-Path $root $name) (Join-Path $out '10-Gelistirici-Kaynak-Kodlari') -Recurse -Force }
Compress-Archive -Path $out -DestinationPath (Join-Path $root 'dist/SAHIN-MARKET-Windows-x64.zip') -Force
