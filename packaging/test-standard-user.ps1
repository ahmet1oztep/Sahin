# Disposable CI only. Stage read-only payload outside the runner's personal directory.
param([Parameter(Mandatory=$true)][string]$Installer,[switch]$TrainingOnly)
$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -ne 'true'){throw 'CI only'}
$name='sahinq'+([guid]::NewGuid().ToString('N').Substring(0,10))
$password='Q!9a'+[guid]::NewGuid().ToString('N')
$secure=ConvertTo-SecureString $password -AsPlainText -Force
$user=New-LocalUser -Name $name -Password $secure -Description 'Disposable Sahin quick-install smoke user'
$source=Split-Path -Parent $Installer
$stage=Join-Path $env:PUBLIC ('SahinCI-'+[guid]::NewGuid().ToString('N'))
try {
  $group=Get-LocalGroup -SID 'S-1-5-32-545'
  if(-not (Get-LocalGroupMember -Group $group.Name | Where-Object {$_.SID -eq $user.SID})){Add-LocalGroupMember -Group $group.Name -Member $user}
  $sid='*'+$user.SID.Value
  New-Item $stage -ItemType Directory | Out-Null
  & icacls.exe $stage /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' ($sid+':(OI)(CI)RX') /Q | Out-Null
  if($LASTEXITCODE -ne 0){throw 'CI staging ACL failed'}
  $package=Join-Path $stage 'package';$work=Join-Path $stage 'work'
  New-Item $package,$work -ItemType Directory | Out-Null
  & icacls.exe $work /grant:r ($sid+':(OI)(CI)M') /Q | Out-Null
  if($LASTEXITCODE -ne 0){throw 'CI log ACL failed'}
  $components=@('01-Market-Yerel-Sunucusu','02-Masaustu-Istemcisi')
  if(!$TrainingOnly){$components+='05-Merkezi-Sunucu'}
  foreach($component in $components) {
    Copy-Item -LiteralPath (Join-Path $source $component) -Destination $package -Recurse -Force
  }
  $stagedInstaller=Join-Path $package (Split-Path $Installer -Leaf)
  Copy-Item -LiteralPath $Installer -Destination $stagedInstaller
  $log=Join-Path $work 'quick-test-error.txt'
  $cred=[pscredential]::new("$env:COMPUTERNAME\$name",$secure)
  Start-Service seclogon
  $p=Start-Process -FilePath $stagedInstaller -ArgumentList @('--check-quick-user','--quick-test-log',('"' + $log + '"'),'--quick-test-root',('"' + $work + '"')) -Credential $cred -LoadUserProfile -WorkingDirectory $package -PassThru
  if(-not $p.WaitForExit(180000)){Stop-Process -Id $p.Id -Force;throw 'Standard user smoke timeout'}
  if($p.ExitCode -ne 0){
    if(Test-Path $log){Get-Content $log}
    else {Write-Host 'Standard user process returned no diagnostic log'}
    throw "Standard user quick install smoke failed: $($p.ExitCode)"
  }
  Write-Host 'SAHIN_QUICK_STANDARD_USER_OK'
}finally{
  if(Test-Path $stage){Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue}
  Remove-LocalUser -Name $name
}
