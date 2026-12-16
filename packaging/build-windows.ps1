param([switch]$TrainingOnly)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$packageName = if ($TrainingOnly) { 'SAHIN-MARKET-DENEME' } else { 'SAHIN-MARKET' }
$out = Join-Path $root "dist/$packageName"
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item $out -ItemType Directory -Force | Out-Null
$csc = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (!(Test-Path $csc)) { throw 'Windows C# compiler missing' }
$node = (Get-Command node.exe).Source
$runtimes = @(@{Folder='01-Market-Yerel-Sunucusu';Kind='local';Exe='SahinMarket.exe'})
if (!$TrainingOnly) { $runtimes += @{Folder='05-Merkezi-Sunucu';Kind='central';Exe='SahinMerkez.exe'} }
foreach ($item in $runtimes) {
 $dest = Join-Path $out $item.Folder
 New-Item (Join-Path $dest 'runtime') -ItemType Directory -Force | Out-Null
 Copy-Item $node (Join-Path $dest 'runtime/node.exe')
 $license = Join-Path (Split-Path -Parent $node) 'LICENSE'
 if (!(Test-Path $license)) { throw 'Node redistribution license missing' }
 Copy-Item $license (Join-Path $dest 'runtime/NODE-LICENSE.txt')
 Copy-Item (Join-Path $root 'packages') $dest -Recurse
 New-Item (Join-Path $dest 'assets/brand') -ItemType Directory -Force | Out-Null
 Copy-Item (Join-Path $root 'assets/brand/sahin-original.webp') (Join-Path $dest 'assets/brand')
 New-Item (Join-Path $dest 'apps') -ItemType Directory -Force | Out-Null
 Copy-Item (Join-Path $root 'apps/runtime') (Join-Path $dest 'apps/runtime') -Recurse
 New-Item (Join-Path $dest 'apps/preview') -ItemType Directory -Force | Out-Null
 foreach ($module in @('preview-controls.mjs','designs.mjs','customer-view.mjs','customer-fixtures.mjs','customer-styles.mjs','role-surface.mjs','warehouse-model.mjs','domain.mjs')) { Copy-Item (Join-Path $root ('apps/preview/'+$module)) (Join-Path $dest 'apps/preview') }
 Set-Content (Join-Path $dest 'runtime-kind.txt') $item.Kind -Encoding ascii
 $exe=Join-Path $dest $item.Exe
 & $csc /nologo /target:exe /platform:x64 /reference:System.ServiceProcess.dll /win32icon:"$(Join-Path $root 'assets/brand/sahin.ico')" "/out:$exe" (Join-Path $root 'packaging/Launcher.cs') (Join-Path $root 'packaging/installer/InstallPaths.cs')
 if ($LASTEXITCODE -ne 0) { throw 'Launcher compilation failed' }
 & $exe --demo --check
 if ($LASTEXITCODE -ne 0) { throw 'Runtime smoke failed' }
 # Exercise the compiled EXE, not just the Node --check entry.
 $port = if ($item.Kind -eq 'local') { 8781 } else { 8782 }
 $proc = Start-Process -FilePath $exe -ArgumentList "--demo" -WorkingDirectory $dest -PassThru -RedirectStandardOutput (Join-Path $dest 'smoke-out.txt') -RedirectStandardError (Join-Path $dest 'smoke-err.txt')
 try {
  $healthy = $false
  for ($i=0; $i -lt 30; $i++) {
   if ($proc.HasExited) { break }
   try {
    $response=Invoke-RestMethod -Uri "http://127.0.0.1:$port/health" -TimeoutSec 2 -ErrorAction Stop
    if ($response.service -eq "sahin-$($item.Kind)" -and $response.apiVersion -eq 1) { $healthy=$true; break }
   } catch { Start-Sleep -Milliseconds 300 }
  }
  if (!$healthy) { Get-Content (Join-Path $dest 'smoke-err.txt'); throw "EXE health smoke failed: $($item.Kind)" }
  Write-Host "EXE_HEALTH_OK $($item.Kind)"
 } finally {
  if (!$proc.HasExited) { & taskkill.exe /PID $proc.Id /T /F | Out-Host; $proc.WaitForExit(10000) | Out-Null }
 }
 Remove-Item (Join-Path $dest 'smoke-out.txt'),(Join-Path $dest 'smoke-err.txt') -Force
 Remove-Item (Join-Path $dest 'data') -Recurse -Force
}
if ($TrainingOnly) {
 Copy-Item (Join-Path $root 'delivery/DENEME-BENI-OKU.md') (Join-Path $out 'BENI-OKU.md')
} else {
 Copy-Item (Join-Path $root 'delivery/BENI-OKU.md') $out
 $templates=Join-Path $out 'Aktarim-Sablonlari'
 New-Item -ItemType Directory $templates | Out-Null
 Copy-Item (Join-Path $root 'delivery/09-Kurulum-Rehberi/*.tsv') $templates
}
& (Join-Path $root 'packaging/build-desktop.ps1') -Destination (Join-Path $out '02-Masaustu-Istemcisi')
# Offline integrity manifest, generated after smoke data has been removed.
$revision = (git -C $root rev-parse HEAD).Trim()
if ($revision -notmatch '^[a-f0-9]{40}$') { throw 'Missing package revision' }
$components = @($runtimes | ForEach-Object { @{Folder=$_.Folder;Role=$_.Kind;Schema=2} })
$components += @{Folder='02-Masaustu-Istemcisi';Role='client';Schema=0}
foreach ($component in $components) {
 $folder=Join-Path $out $component.Folder
 $hashes=[ordered]@{}
 foreach($file in Get-ChildItem -LiteralPath $folder -Recurse -File) {
  $relative=$file.FullName.Substring($folder.Length+1).Replace('\','/')
  $hashes[$relative]=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
 }
 @{role=$component.Role;schema=$component.Schema;posEvidence=$(if($component.Role -eq 'local'){1}else{0});passwordAuth=$(if($component.Role -eq 'local'){2}else{0});dataLayout=$(if($component.Role -eq 'client'){0}else{1});revision=$revision;files=$hashes} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $folder 'sahin-payload.json') -Encoding UTF8
}
# Separate visual installer; it installs the existing folder payloads, not a self-extracting EXE.
$launcher = if ($TrainingOnly) { 'SahinDeneme.exe' } else { 'SahinKurulum.exe' }
$installer = Join-Path $out $launcher
$defines = @()
if ($TrainingOnly) { $defines += '/define:TRAINING_ONLY' }
$sources = @(Get-ChildItem (Join-Path $root 'packaging/installer') -Filter '*.cs' | ForEach-Object FullName)
& $csc /nologo /target:winexe /platform:x64 /codepage:65001 /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll /reference:System.ServiceProcess.dll /win32icon:"$(Join-Path $root 'assets/brand/sahin.ico')" "/out:$installer" @defines $sources
if ($LASTEXITCODE -ne 0) { throw 'Installer compilation failed' }
$p = Start-Process -FilePath $installer -ArgumentList '--check-package' -PassThru -Wait
if ($p.ExitCode -ne 0) { if(Test-Path (Join-Path $out 'installer-test-error.txt')){Get-Content (Join-Path $out 'installer-test-error.txt')}; throw 'Installer package safety check failed' }
if ($env:GITHUB_ACTIONS -eq 'true' -and !$TrainingOnly) {
 $p=Start-Process -FilePath $installer -ArgumentList '--check-service' -PassThru -Wait
 if($p.ExitCode -ne 0){if(Test-Path (Join-Path $out 'installer-test-error.txt')){Get-Content (Join-Path $out 'installer-test-error.txt')};throw 'Real Windows SCM test failed'}
 Write-Host 'SAHIN_NATIVE_SCM_OK local central retry data-preserved upgrade-login'
 & (Join-Path $root 'packaging/test-standard-user.ps1') -Installer $installer
}
if ($env:GITHUB_ACTIONS -eq 'true' -and $TrainingOnly) {
 & (Join-Path $root 'packaging/test-standard-user.ps1') -Installer $installer -TrainingOnly
 Write-Host 'SAHIN_TRAINING_ROLES_OK'
}
Write-Host 'SAHIN_INSTALLER_CHECK_OK'
# A human-readable, immutable build identity at the delivery root.
@("SAHIN MARKET — Windows x64", "Revision: $revision", "Channel: develop / pilot", "Node: $(& $node --version)", "Start: $launcher", "Publisher signing and retailer acceptance are not included.") | Set-Content (Join-Path $out 'SURUM-BILGISI.txt') -Encoding UTF8
Compress-Archive -Path $out -DestinationPath (Join-Path $root "dist/$packageName-Windows-x64.zip") -Force
