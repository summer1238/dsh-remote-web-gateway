[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'High')]
param()

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$privateRoot = Join-Path $projectRoot '.private'
$resolvedProject = [IO.Path]::GetFullPath($projectRoot).TrimEnd('\') + '\'
$resolvedPrivate = [IO.Path]::GetFullPath($privateRoot)
if (-not $resolvedPrivate.StartsWith($resolvedProject, [StringComparison]::OrdinalIgnoreCase) `
    -or [IO.Path]::GetFileName($resolvedPrivate) -ne '.private') {
    throw 'Refusing to repair an unexpected path.'
}

if (-not $PSCmdlet.ShouldProcess($resolvedPrivate, 'take ownership and replace its DACL with current-user + SYSTEM FullControl only')) { exit 0 }

if (-not (Test-Path -LiteralPath $resolvedPrivate -PathType Container)) {
    New-Item -ItemType Directory -Path $resolvedPrivate | Out-Null
}

$currentIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$currentUser = $currentIdentity.Name
$currentSid = $currentIdentity.User.Value
$systemSid = 'S-1-5-18'

& icacls.exe $resolvedPrivate /reset /T /C /Q | Out-Null
if ($LASTEXITCODE -ne 0) {
    & takeown.exe /F $resolvedPrivate /R /D Y | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not take ownership of the fixed .private directory. Run this repair once from an elevated PowerShell owned by the computer owner.' }
    & icacls.exe $resolvedPrivate /reset /T /C /Q | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not reset the fixed .private directory DACL after taking ownership.' }
}
& icacls.exe $resolvedPrivate /grant:r "${currentUser}:(OI)(CI)F" "*${systemSid}:(OI)(CI)F" /Q | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not grant the fixed private-directory principals.' }
& icacls.exe $resolvedPrivate /inheritance:r /Q | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not disable inheritance on the fixed .private directory.' }

$acl = Get-Acl -LiteralPath $resolvedPrivate
$rules = @($acl.Access)
$ruleSids = @($rules | ForEach-Object { $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value })
$valid = $acl.AreAccessRulesProtected -and $rules.Count -eq 2 `
    -and ($ruleSids -contains $currentSid) -and ($ruleSids -contains $systemSid) `
    -and @($rules | Where-Object {
        $_.IsInherited `
            -or $_.AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow `
            -or $_.FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl `
            -or $_.InheritanceFlags -ne ([Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit) `
            -or $_.PropagationFlags -ne [Security.AccessControl.PropagationFlags]::None
    }).Count -eq 0
if (-not $valid) { throw 'The repaired .private directory did not pass exact ACL verification.' }

Write-Output 'The fixed .private directory ACL now contains only the current Windows user and SYSTEM with FullControl.'
