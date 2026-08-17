[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('microsoft', 'github')]
    [string]$Provider,

    [string]$AllowedEmail,

    [ValidatePattern('^[0-9]+$')]
    [string]$AllowedProviderUserId,

    [string]$NodeExecutable,

    [ValidatePattern('^[1-9][0-9]*[smhd]$')]
    [string]$IdleSessionTimeout = '8h',

    [ValidatePattern('^[1-9][0-9]*[smhd]$')]
    [string]$MaxSessionDuration = '24h',

    [switch]$StartNow
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$privateRoot = Join-Path $projectRoot '.private'
$configFile = Join-Path $privateRoot 'ngrok-gateway.json'
$taskName = 'DSH Remote Web Gateway'
$shareEntry = Join-Path $projectRoot 'dist\share-entry.js'

if (-not (Test-Path -LiteralPath $shareEntry -PathType Leaf)) {
    throw 'dist/share-entry.js is missing. Run pnpm run build or use Setup-NgrokGateway.ps1 before installing autostart.'
}

function Convert-ShortDurationToSeconds {
    param([Parameter(Mandatory = $true)][string]$Value)
    if ($Value -notmatch '^([1-9][0-9]*)([smhd])$') { throw "Invalid duration: $Value" }
    $multiplier = switch ($Matches[2]) {
        's' { 1 }
        'm' { 60 }
        'h' { 3600 }
        'd' { 86400 }
    }
    return [int64]$Matches[1] * $multiplier
}

if ([string]::IsNullOrWhiteSpace($AllowedEmail) -eq [string]::IsNullOrWhiteSpace($AllowedProviderUserId)) {
    throw 'Specify exactly one of AllowedEmail or AllowedProviderUserId.'
}
if ($AllowedProviderUserId -and $Provider -ne 'github') {
    throw 'AllowedProviderUserId is supported only with github.'
}
if ($AllowedEmail) {
    if ($AllowedEmail -notmatch '^[^@\s]+@[^@\s]+$' -or $AllowedEmail.Contains("'") -or $AllowedEmail.Contains('"')) {
        throw 'AllowedEmail must be one ordinary email address without quotes.'
    }
    $AllowedEmail = $AllowedEmail.ToLowerInvariant()
}
$idleSessionSeconds = Convert-ShortDurationToSeconds $IdleSessionTimeout
$maxSessionSeconds = Convert-ShortDurationToSeconds $MaxSessionDuration
if ($maxSessionSeconds -gt 604800) {
    throw 'MaxSessionDuration must not exceed 168h (7d) in the first release.'
}
if ($maxSessionSeconds -lt $idleSessionSeconds) {
    throw 'MaxSessionDuration must be greater than or equal to IdleSessionTimeout.'
}

if ($PSCmdlet.ShouldProcess($taskName, 'write the private runtime config and register the current-user logon task')) {
    $currentIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $currentUser = $currentIdentity.Name
    $currentSid = $currentIdentity.User.Value
    $systemAccount = New-Object Security.Principal.SecurityIdentifier('S-1-5-18')
    if (-not (Test-Path -LiteralPath $privateRoot -PathType Container)) {
        New-Item -ItemType Directory -Path $privateRoot | Out-Null
        $acl = New-Object Security.AccessControl.DirectorySecurity
        $acl.SetAccessRuleProtection($true, $false)
        $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($currentUser, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
        $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($systemAccount, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
        Set-Acl -LiteralPath $privateRoot -AclObject $acl
    } else {
        try {
            $acl = Get-Acl -LiteralPath $privateRoot
            $rules = @($acl.Access)
            $ruleSids = @($rules | ForEach-Object { $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value })
            $aclIsExact = $acl.AreAccessRulesProtected -and $rules.Count -eq 2 `
                -and ($ruleSids -contains $currentSid) -and ($ruleSids -contains $systemAccount.Value) `
                -and @($rules | Where-Object {
                    $_.AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow `
                        -or $_.FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl `
                        -or $_.InheritanceFlags -ne ([Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit) `
                        -or $_.PropagationFlags -ne [Security.AccessControl.PropagationFlags]::None
                }).Count -eq 0
        } catch {
            throw 'The existing .private directory ACL could not be verified. Installation stopped without rewriting it; repair that exact directory as the computer owner before retrying.'
        }
        if (-not $aclIsExact) {
            throw 'The existing .private directory ACL is not exactly current-user + SYSTEM FullControl with inheritance disabled. Installation stopped without changing it.'
        }
    }

    $config = [ordered]@{
        provider = $Provider
        allowedEmail = $AllowedEmail
        allowedProviderUserId = $AllowedProviderUserId
        nodeExecutable = $NodeExecutable
        idleSessionTimeout = $IdleSessionTimeout
        maxSessionDuration = $MaxSessionDuration
    }
    [IO.File]::WriteAllText($configFile, ($config | ConvertTo-Json), [Text.UTF8Encoding]::new($false))

    $powershellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    if (-not (Test-Path -LiteralPath $powershellExe -PathType Leaf)) {
        throw 'Windows PowerShell 5.1 was not found at the fixed System32 path required by the logon task.'
    }
    $watchScript = Join-Path $PSScriptRoot 'Watch-NgrokGateway.ps1'
    $arguments = "-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$watchScript`" -ConfigFile `"$configFile`""
    $action = New-ScheduledTaskAction -Execute $powershellExe -Argument $arguments -WorkingDirectory $projectRoot
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $currentUser
    $principal = New-ScheduledTaskPrincipal -UserId $currentUser -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
        -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    if ($StartNow) { Start-ScheduledTask -TaskName $taskName }
    Write-Output "Installed scheduled task: $taskName"
}
