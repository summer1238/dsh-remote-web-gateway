[CmdletBinding()]
param(
    [string]$ConfigFile,

    [ValidateRange(5, 300)]
    [int]$PollSeconds = 15,

    [ValidateRange(1, 300)]
    [int]$RestartDelaySeconds = 5,

    [ValidateRange(4096, 16777216)]
    [int]$MaxLogBytes = 1048576
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'ProcessIdentity.ps1')
if ([string]::IsNullOrWhiteSpace($ConfigFile)) {
    $ConfigFile = Join-Path $projectRoot '.private\ngrok-gateway.json'
}
$ConfigFile = [IO.Path]::GetFullPath($ConfigFile)
$statusScript = Join-Path $PSScriptRoot 'Get-NgrokGatewayStatus.ps1'
$startScript = Join-Path $PSScriptRoot 'Start-NgrokSmoke.ps1'
$stopScript = Join-Path $PSScriptRoot 'Stop-NgrokSmoke.ps1'
$runtimeRoot = Join-Path $projectRoot '.tmp\ngrok-supervisor'
$supervisorStateFile = Join-Path $runtimeRoot 'state.json'
$stopFile = Join-Path $runtimeRoot 'stop.requested'
$logFile = Join-Path $runtimeRoot 'supervisor.log'
$shareInfoFile = Join-Path $runtimeRoot 'share.json'
$shareStdout = Join-Path $runtimeRoot 'share.stdout.log'
$shareStderr = Join-Path $runtimeRoot 'share.stderr.log'
$shareEntry = Join-Path $projectRoot 'dist\share-entry.js'
$sessionPolicyRequestFile = Join-Path $runtimeRoot 'session-policy.request.json'

function Write-SupervisorEvent {
    param([string]$EventName, [string]$Message)
    $safeMessage = $Message -replace '(?i)(token|secret|authorization|cookie)\s*[:=]\s*\S+', '$1=[redacted]'
    if ((Test-Path -LiteralPath $logFile -PathType Leaf) -and (Get-Item -LiteralPath $logFile).Length -ge $MaxLogBytes) {
        Move-Item -LiteralPath $logFile -Destination "$logFile.1" -Force
    }
    $line = '{0} event={1} message="{2}"' -f [DateTime]::UtcNow.ToString('o'), $EventName, ($safeMessage.Replace('"', "'"))
    Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8
}

function Get-SessionHours {
    param([object]$Value)
    $text = [string]$Value
    if ($text -notmatch '^([1-9][0-9]*)h$') { throw 'invalid session duration' }
    $hours = [int]$Matches[1]
    if ($hours -lt 1 -or $hours -gt 168) { throw 'session duration is outside the first-release range' }
    return $hours
}

function Convert-ShortDurationToSeconds {
    param([object]$Value)
    $text = [string]$Value
    if ($text -notmatch '^([1-9][0-9]*)([smhd])$') { throw 'invalid session duration' }
    $multiplier = switch ($Matches[2]) {
        's' { 1 }
        'm' { 60 }
        'h' { 3600 }
        'd' { 86400 }
    }
    return [int64]$Matches[1] * $multiplier
}

function Apply-SessionPolicyRequest {
    if (-not (Test-Path -LiteralPath $sessionPolicyRequestFile -PathType Leaf)) { return $false }
    try {
        $request = Get-Content -LiteralPath $sessionPolicyRequestFile -Raw -Encoding UTF8 | ConvertFrom-Json
        $idleHours = Get-SessionHours $request.idleSessionTimeout
        $maxHours = Get-SessionHours $request.maxSessionDuration
        if ($maxHours -lt $idleHours) { throw 'maximum duration is shorter than idle duration' }

        $updatedConfig = ($config | ConvertTo-Json -Depth 5) | ConvertFrom-Json
        $updatedConfig.idleSessionTimeout = "${idleHours}h"
        $updatedConfig.maxSessionDuration = "${maxHours}h"
        $temporaryConfig = "$ConfigFile.$PID.tmp"
        $backupConfig = "$ConfigFile.$PID.bak"
        [IO.File]::WriteAllText($temporaryConfig, ($updatedConfig | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
        try {
            [IO.File]::Replace($temporaryConfig, $ConfigFile, $backupConfig)
        } finally {
            Remove-Item -LiteralPath $temporaryConfig -Force -ErrorAction SilentlyContinue
            Remove-Item -LiteralPath $backupConfig -Force -ErrorAction SilentlyContinue
        }
        $script:config = $updatedConfig
        Remove-Item -LiteralPath $sessionPolicyRequestFile -Force
        Write-SupervisorEvent 'session-policy-applied' 'The OAuth session policy was updated; the managed endpoint will restart.'
        return $true
    } catch {
        Remove-Item -LiteralPath $sessionPolicyRequestFile -Force -ErrorAction SilentlyContinue
        Write-SupervisorEvent 'session-policy-rejected' 'An invalid or unreadable session policy update was rejected.'
        return $false
    }
}

function Test-RecordedProcess {
    param([int]$ProcessId, [string]$StartTimeUtc, [string]$ExpectedName)
    try {
        $process = Get-Process -Id $ProcessId -ErrorAction Stop
        return Test-RecordedProcessIdentity $process $ExpectedName $StartTimeUtc
    } catch {
        return $false
    }
}

function Stop-RecordedProcess {
    param([int]$ProcessId, [string]$StartTimeUtc, [string]$ExpectedName)
    if (Test-RecordedProcess $ProcessId $StartTimeUtc $ExpectedName) {
        Stop-Process -Id $ProcessId -Force -ErrorAction SilentlyContinue
    }
}

function Resolve-CompatibleNode {
    $candidates = @()
    if (-not [string]::IsNullOrWhiteSpace([string]$config.nodeExecutable)) { $candidates += [string]$config.nodeExecutable }
    if ($env:DSH_GATEWAY_NODE_EXE) { $candidates += $env:DSH_GATEWAY_NODE_EXE }
    $candidates += (Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe')
    $systemNode = Get-Command node -ErrorAction SilentlyContinue
    if ($systemNode) { $candidates += $systemNode.Source }

    foreach ($candidate in $candidates | Select-Object -Unique) {
        if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) { continue }
        try {
            $rawVersion = & $candidate -p 'process.versions.node' 2>$null
            $version = [Version]([string]$rawVersion)
            if (($version.Major -eq 22 -and $version.Minor -ge 19) -or $version.Major -ge 24) {
                return (Resolve-Path -LiteralPath $candidate).Path
            }
        } catch { continue }
    }
    throw 'Node.js ^22.19 or >=24 is required for the gateway and local setup/share page.'
}

function Start-ShareProcess {
    param([Parameter(Mandatory = $true)][string]$NodeExecutable)
    if (-not (Test-Path -LiteralPath $shareEntry -PathType Leaf)) {
        throw 'dist/share-entry.js is missing. Run pnpm run build before installing or starting the supervisor.'
    }
    Remove-Item -LiteralPath $shareInfoFile -Force -ErrorAction SilentlyContinue
    $environmentNames = @('SHARE_RUNTIME_STATE_FILE', 'SHARE_INFO_FILE', 'SHARE_SESSION_POLICY_REQUEST_FILE', 'SHARE_PORT', 'SHARE_PORT_ATTEMPTS')
    $savedEnvironment = @{}
    try {
        foreach ($name in $environmentNames) { $savedEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
        [Environment]::SetEnvironmentVariable('SHARE_RUNTIME_STATE_FILE', (Join-Path $projectRoot '.tmp\ngrok-smoke\state.json'), 'Process')
        [Environment]::SetEnvironmentVariable('SHARE_INFO_FILE', $shareInfoFile, 'Process')
        [Environment]::SetEnvironmentVariable('SHARE_SESSION_POLICY_REQUEST_FILE', $sessionPolicyRequestFile, 'Process')
        [Environment]::SetEnvironmentVariable('SHARE_PORT', '8790', 'Process')
        [Environment]::SetEnvironmentVariable('SHARE_PORT_ATTEMPTS', '20', 'Process')
        $process = Start-Process -FilePath $NodeExecutable -ArgumentList "`"$shareEntry`"" -WorkingDirectory $projectRoot `
            -WindowStyle Hidden -RedirectStandardOutput $shareStdout -RedirectStandardError $shareStderr -PassThru
    } finally {
        foreach ($name in $environmentNames) { [Environment]::SetEnvironmentVariable($name, $savedEnvironment[$name], 'Process') }
    }

    $deadline = [DateTime]::UtcNow.AddSeconds(15)
    while ([DateTime]::UtcNow -lt $deadline) {
        if ($process.HasExited) { throw "The local setup/share service exited with code $($process.ExitCode). See $shareStderr" }
        if (Test-Path -LiteralPath $shareInfoFile -PathType Leaf) {
            try {
                $shareInfo = Get-Content -LiteralPath $shareInfoFile -Raw -Encoding UTF8 | ConvertFrom-Json
                $address = [string]$shareInfo.address
                if ($address -match '^http://127\.0\.0\.1:([1-9][0-9]{0,4})$') {
                    $port = [int]$Matches[1]
                    if ($port -le 65535) {
                        $health = Invoke-WebRequest -UseBasicParsing -Uri "$address/healthz" -TimeoutSec 2
                        if ($health.StatusCode -eq 200) { return $process }
                    }
                }
            } catch { }
        }
        Start-Sleep -Milliseconds 200
    }
    if (-not $process.HasExited) {
        Stop-RecordedProcess $process.Id (Format-ProcessStartUtc $process) 'node'
    }
    throw 'The local setup/share service did not become healthy within 15 seconds.'
}

function Test-ShareHealthy {
    param([System.Diagnostics.Process]$Process)
    if ($null -eq $Process -or $Process.HasExited -or -not (Test-Path -LiteralPath $shareInfoFile -PathType Leaf)) { return $false }
    try {
        $shareInfo = Get-Content -LiteralPath $shareInfoFile -Raw -Encoding UTF8 | ConvertFrom-Json
        $address = [string]$shareInfo.address
        if ($address -notmatch '^http://127\.0\.0\.1:([1-9][0-9]{0,4})$' -or [int]$Matches[1] -gt 65535) { return $false }
        $response = Invoke-WebRequest -UseBasicParsing -Uri "$address/healthz" -TimeoutSec 2
        return $response.StatusCode -eq 200
    } catch { return $false }
}

if (-not (Test-Path -LiteralPath $ConfigFile -PathType Leaf)) {
    throw "Supervisor configuration is missing at $ConfigFile. Run Install-NgrokGatewayAutostart.ps1 first."
}
$config = Get-Content -LiteralPath $ConfigFile -Raw -Encoding UTF8 | ConvertFrom-Json
if ([string]$config.provider -notin @('github', 'microsoft')) { throw 'Supervisor provider must be github or microsoft.' }
$hasEmail = -not [string]::IsNullOrWhiteSpace([string]$config.allowedEmail)
$hasUserId = -not [string]::IsNullOrWhiteSpace([string]$config.allowedProviderUserId)
if ($hasEmail -eq $hasUserId) { throw 'Supervisor configuration must contain exactly one identity selector.' }
$configuredIdleSeconds = Convert-ShortDurationToSeconds $config.idleSessionTimeout
$configuredMaxSeconds = Convert-ShortDurationToSeconds $config.maxSessionDuration
if ($configuredMaxSeconds -gt 604800) { throw 'Supervisor MaxSessionDuration must not exceed 168h (7d) in the first release.' }
if ($configuredMaxSeconds -lt $configuredIdleSeconds) { throw 'Supervisor maximum session duration must not be shorter than idle timeout.' }
$nodeExe = Resolve-CompatibleNode

New-Item -ItemType Directory -Force -Path $runtimeRoot | Out-Null
if (Test-Path -LiteralPath $supervisorStateFile -PathType Leaf) {
    try {
        $oldState = Get-Content -LiteralPath $supervisorStateFile -Raw -Encoding UTF8 | ConvertFrom-Json
        $oldProcess = Get-Process -Id ([int]$oldState.pid) -ErrorAction Stop
        if (Test-RecordedProcessIdentity $oldProcess 'powershell' ([string]$oldState.startTimeUtc)) {
            throw "A supervisor is already running with PID $($oldProcess.Id)."
        }
    } catch [Microsoft.PowerShell.Commands.ProcessCommandException] {
        # Stale state is safe to replace.
    }
    if ($oldState -and $oldState.sharePid -and $oldState.shareStartTimeUtc) {
        Stop-RecordedProcess ([int]$oldState.sharePid) ([string]$oldState.shareStartTimeUtc) 'node'
    }
}
Remove-Item -LiteralPath $stopFile -Force -ErrorAction SilentlyContinue
$self = Get-Process -Id $PID
$shareProcess = Start-ShareProcess $nodeExe
$supervisorState = [ordered]@{
    pid = $PID
    startTimeUtc = Format-ProcessStartUtc $self
    configFile = $ConfigFile
    sharePid = $shareProcess.Id
    shareStartTimeUtc = Format-ProcessStartUtc $shareProcess
}
[IO.File]::WriteAllText($supervisorStateFile, ($supervisorState | ConvertTo-Json), [Text.UTF8Encoding]::new($false))

try {
    Write-SupervisorEvent 'started' 'Supervisor started.'
    while (-not (Test-Path -LiteralPath $stopFile -PathType Leaf)) {
        if (-not (Test-ShareHealthy $shareProcess)) {
            if ($shareProcess -and -not $shareProcess.HasExited) {
                Stop-RecordedProcess $shareProcess.Id (Format-ProcessStartUtc $shareProcess) 'node'
            }
            $shareProcess = Start-ShareProcess $nodeExe
            $supervisorState.sharePid = $shareProcess.Id
            $supervisorState.shareStartTimeUtc = Format-ProcessStartUtc $shareProcess
            [IO.File]::WriteAllText($supervisorStateFile, ($supervisorState | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
            Write-SupervisorEvent 'share-recovered' 'The local setup/share service was restarted.'
        }
        if (Apply-SessionPolicyRequest) {
            try { & $stopScript | Out-Null } catch { Write-SupervisorEvent 'stop-warning' 'The previous endpoint did not stop cleanly after a session policy update.' }
            Start-Sleep -Seconds $RestartDelaySeconds
        }
        $runtimeStatus = & $statusScript -PassThru
        if ($runtimeStatus.healthy) {
            Start-Sleep -Seconds $PollSeconds
            continue
        }

        Write-SupervisorEvent 'recovery' 'The runtime is unhealthy; starting a controlled recovery.'
        try { & $stopScript | Out-Null } catch { Write-SupervisorEvent 'stop-warning' $_.Exception.Message }
        Start-Sleep -Seconds $RestartDelaySeconds

        $startParameters = @{
            Provider = [string]$config.provider
            IdleSessionTimeout = [string]$config.idleSessionTimeout
            MaxSessionDuration = [string]$config.maxSessionDuration
            UpstreamWaitSeconds = 0
        }
        if ($hasEmail) { $startParameters.AllowedEmail = [string]$config.allowedEmail }
        if ($hasUserId) { $startParameters.AllowedProviderUserId = [string]$config.allowedProviderUserId }
        if (-not [string]::IsNullOrWhiteSpace([string]$config.nodeExecutable)) {
            $startParameters.NodeExecutable = [string]$config.nodeExecutable
        }
        try {
            & $startScript @startParameters | Out-Null
            Write-SupervisorEvent 'recovered' 'The gateway and tunnel were restarted.'
        } catch {
            Write-SupervisorEvent 'retry' $_.Exception.Message
        }
        Start-Sleep -Seconds $PollSeconds
    }
    Write-SupervisorEvent 'stopped' 'Supervisor stop was requested.'
} finally {
    if ($shareProcess -and -not $shareProcess.HasExited) {
        Stop-RecordedProcess $shareProcess.Id (Format-ProcessStartUtc $shareProcess) 'node'
    }
    Remove-Item -LiteralPath $shareInfoFile -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $supervisorStateFile -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $stopFile -Force -ErrorAction SilentlyContinue
}
