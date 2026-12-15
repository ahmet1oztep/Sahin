# Disposable CI only. No customer machine policy changes. Standard user has read access to package only.
param([Parameter(Mandatory=$true)][string]$Installer)
$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -ne 'true'){throw 'CI only'}
$name='sahinq'+([guid]::NewGuid().ToString('N').Substring(0,10))
$password='Q!9a'+[guid]::NewGuid().ToString('N')
$secure=ConvertTo-SecureString $password -AsPlainText -Force
$user=New-LocalUser -Name $name -Password $secure -Description 'Disposable Sahin quick-install smoke user'
$folder=Split-Path -Parent $Installer
try{
  $group=Get-LocalGroup -SID 'S-1-5-32-545'
  if(-not (Get-LocalGroupMember -Group $group.Name | Where-Object {$_.SID -eq $user.SID})){Add-LocalGroupMember -Group $group.Name -Member $user}
  $sid='*'+$user.SID.Value
  & icacls.exe $folder /grant ($sid+':(OI)(CI)RX') /T /Q | Out-Null
  if($LASTEXITCODE -ne 0){throw 'CI package read grant failed'}
  $cred=[pscredential]::new("$env:COMPUTERNAME\$name",$secure)
  Start-Service seclogon
  $p=Start-Process -FilePath $Installer -ArgumentList '--check-quick-user' -Credential $cred -LoadUserProfile -WorkingDirectory $folder -PassThru
  if(-not $p.WaitForExit(120000)){Stop-Process -Id $p.Id -Force;throw 'Standard user smoke timeout'}
  if($p.ExitCode -ne 0){
    $profile=Get-CimInstance Win32_UserProfile | Where-Object SID -eq $user.SID.Value
    if($profile){$log=Join-Path $profile.LocalPath 'AppData\Local\Temp\sahin-quick-test-error.txt';if(Test-Path $log){Get-Content $log}}
    throw "Standard user quick install smoke failed: $($p.ExitCode)"
  }
  Write-Host 'SAHIN_QUICK_STANDARD_USER_OK'
}finally{
  & icacls.exe $folder /remove:g ('*'+$user.SID.Value) /T /Q | Out-Null
  Remove-LocalUser -Name $name
}
