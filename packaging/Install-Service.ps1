# Run elevated, after completing first-time setup and closing the console server.
param([switch]$Remove,[switch]$Confirmed,[string]$ApprovalFile)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$kind = (Get-Content (Join-Path $root 'runtime-kind.txt') -Raw).Trim()
if ($kind -notin @('local','central')) { throw 'Invalid runtime kind' }
$name = if ($kind -eq 'local') { 'SahinMarket' } else { 'SahinMerkez' }
$exe = Join-Path $root ($name+'.exe')
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run as administrator' }
$existing = Get-Service -Name $name -ErrorAction SilentlyContinue
if ($Remove) {
 if (!$existing) { Write-Host 'Service not installed'; return }
 if ((Read-Host "Remove $name service (data retained)? Type REMOVE") -ne 'REMOVE') { return }
 Stop-Service -Name $name -ErrorAction Stop
 & sc.exe delete $name | Out-Host
 if ($LASTEXITCODE -ne 0) { throw 'Service removal failed' }
 return
}
if ($existing) { throw 'Service already exists; stop and remove explicitly before reinstalling' }
# A virtual service identity must not execute binaries writable by ordinary users.
# Require a dedicated folder below the OS-protected Program Files directory.
$protected = [IO.Path]::GetFullPath($env:ProgramFiles).TrimEnd('\')+'\'
if (![IO.Path]::GetFullPath($root).StartsWith($protected,[StringComparison]::OrdinalIgnoreCase)) { throw 'Copy the complete runtime folder to a dedicated folder below Program Files before installing the service' }
if ((Get-Item -LiteralPath $root).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Runtime root must not be a junction or symlink' }
if (Get-ChildItem -LiteralPath $root -Recurse -Force | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint } | Select-Object -First 1) { throw 'Runtime contains a reparse point' }
$data = Join-Path $root 'data'
if (!(Test-Path (Join-Path $data 'config.json'))) { throw 'Run initial setup first' }
if (Test-Path (Join-Path $data 'runtime.lock')) { throw 'Stop runtime and review runtime.lock first' }
if ((Get-Item -LiteralPath $data).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Data directory must not be a junction or symlink' }
if (Get-ChildItem -LiteralPath $data -Recurse -Force | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint } | Select-Object -First 1) { throw 'Data directory contains a reparse point' }
$cfg = Get-Content (Join-Path $data 'config.json') -Raw | ConvertFrom-Json
if ($cfg.storeId -eq 'demo' -or $cfg.storeKeyEnvs.demo -or $cfg.recoveryPending) { throw 'Use a real, non-recovery installation' }
# Re-derive the configured external paths before making any ACL changes.
$external = @(@($cfg.tlsKey,$cfg.tlsCert,$cfg.email.apiKeyFile,$cfg.email.consentKeyFile,$cfg.transfer.keyFile) |
 Where-Object { $_ } | ForEach-Object { [IO.Path]::GetFullPath($_) } |
 Where-Object { !$_.StartsWith(($data+'\'),[StringComparison]::OrdinalIgnoreCase) } | Sort-Object -Unique)
if ($Confirmed) {
 $approved = @()
 if ($ApprovalFile) { $approved = @((Get-Content -LiteralPath $ApprovalFile -Raw | ConvertFrom-Json) | Where-Object { $_ }) }
 if ($approved.Count -ne $external.Count -or @($external | Where-Object { $_ -notin $approved }).Count -ne 0) { throw 'External file approval mismatch' }
} elseif ((Read-Host "Install $name automatic Windows service and restrict its data ACL? Type INSTALL") -ne 'INSTALL') { return }
$account = "NT SERVICE\$name"
& sc.exe create $name binPath= ('"'+$exe+'" --service') start= auto obj= $account | Out-Host
if ($LASTEXITCODE -ne 0) { throw 'Service creation failed' }
try {
 & sc.exe sidtype $name unrestricted | Out-Host
 if ($LASTEXITCODE -ne 0) { throw 'Service SID setup failed' }
 & icacls.exe $root /setowner '*S-1-5-32-544' /T | Out-Host
 if ($LASTEXITCODE -ne 0) { throw 'Runtime ownership failed' }
 & icacls.exe $root /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' ($account+':(OI)(CI)RX') | Out-Host
 if ($LASTEXITCODE -ne 0) { throw 'Runtime ACL failed' }
 # Reset explicit child ACEs to the protected parent before granting data write access.
 & icacls.exe (Join-Path $root '*') /reset /T | Out-Host
 if ($LASTEXITCODE -ne 0) { throw 'Runtime child ACL failed' }
 # Fail closed if root has explicit write-capable ACEs for an unexpected SID.
 $allowed = @('S-1-5-32-544','S-1-5-18',(New-Object Security.Principal.NTAccount($account)).Translate([Security.Principal.SecurityIdentifier]).Value)
 foreach ($ace in (Get-Acl -LiteralPath $root).Access) {
  if ($ace.AccessControlType -eq 'Allow' -and ($ace.FileSystemRights -band [Security.AccessControl.FileSystemRights]::Write) -and $ace.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed) { throw 'Unexpected runtime write ACL; review before installing' }
 }
 & icacls.exe $data /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' ($account+':(OI)(CI)M') | Out-Host
 if ($LASTEXITCODE -ne 0) { throw 'Data ACL failed' }
 if (Get-ChildItem -LiteralPath $data -Force | Select-Object -First 1) {
  & icacls.exe (Join-Path $data '*') /reset /T | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'Child ACL failed' }
 }
 foreach ($path in @($cfg.tlsKey,$cfg.tlsCert,$cfg.email.apiKeyFile,$cfg.email.consentKeyFile,$cfg.transfer.keyFile)) {
  if (!$path) { continue }
  $full = [IO.Path]::GetFullPath($path)
  if (!$full.StartsWith(($data+'\'),[StringComparison]::OrdinalIgnoreCase)) {
   if (!$Confirmed -and (Read-Host "Grant service read access to configured file $full ? Type GRANT") -ne 'GRANT') { throw 'External key access not approved' }
   & icacls.exe $full /grant ($account+':R') | Out-Host
   if ($LASTEXITCODE -ne 0) { throw 'Configured file ACL failed' }
  }
 }
 Start-Service -Name $name
 Write-Host 'Service started. Confirm /health and real installation checks before opening to customers.'
} catch {
 if (Get-Service -Name $name -ErrorAction SilentlyContinue) {
  Stop-Service -Name $name -ErrorAction SilentlyContinue
  & sc.exe delete $name | Out-Host
 }
 throw
}
