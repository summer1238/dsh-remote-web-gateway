[CmdletBinding()]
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

    [ValidateRange(0, 300)]
    [int]$UpstreamWaitSeconds = 60,

    [ValidateRange(1024, 65534)]
    [int]$GatewayPortStart = 8787,

    [ValidateRange(2, 100)]
    [int]$PortSearchCount = 20
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'ProcessIdentity.ps1')
$tempRoot = Join-Path $projectRoot '.tmp\ngrok-smoke'
$stateFile = Join-Path $tempRoot 'state.json'
$policyFile = Join-Path $tempRoot 'traffic-policy.yml'
$ngrokStdout = Join-Path $tempRoot 'ngrok.stdout.log'
$ngrokStderr = Join-Path $tempRoot 'ngrok.stderr.log'
$gatewayStdout = Join-Path $tempRoot 'gateway.stdout.log'
$gatewayStderr = Join-Path $tempRoot 'gateway.stderr.log'
$ngrokExe = Join-Path $projectRoot '.tools\ngrok\ngrok.exe'
$testNgrokScript = Join-Path $PSScriptRoot 'Test-NgrokTool.ps1'
$gatewayEntry = Join-Path $projectRoot 'dist\index.js'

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

function Test-LoopbackPortAvailable {
    param([Parameter(Mandatory = $true)][int]$Port)
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
    try {
        $listener.Start()
        return $true
    } catch [Net.Sockets.SocketException] {
        return $false
    } finally {
        try { $listener.Stop() } catch { }
    }
}

function Resolve-GatewayPorts {
    $available = New-Object System.Collections.Generic.List[int]
    for ($offset = 0; $offset -lt $PortSearchCount; $offset++) {
        $candidate = $GatewayPortStart + $offset
        if ($candidate -gt 65535) { break }
        if (Test-LoopbackPortAvailable $candidate) { $available.Add($candidate) }
        if ($available.Count -eq 2) {
            return [pscustomobject]@{ GatewayPort = $available[0]; HealthPort = $available[1] }
        }
    }
    throw "Could not find two available loopback ports starting at $GatewayPortStart. Close the conflicting local processes or choose another -GatewayPortStart."
}

$idleSessionSeconds = Convert-ShortDurationToSeconds $IdleSessionTimeout
$maxSessionSeconds = Convert-ShortDurationToSeconds $MaxSessionDuration
if ($maxSessionSeconds -gt 604800) {
    throw 'MaxSessionDuration must not exceed 168h (7d) in the first release.'
}
if ($maxSessionSeconds -lt $idleSessionSeconds) {
    throw 'MaxSessionDuration must be greater than or equal to IdleSessionTimeout.'
}

if ([string]::IsNullOrWhiteSpace($AllowedEmail) -eq [string]::IsNullOrWhiteSpace($AllowedProviderUserId)) {
    throw 'Specify exactly one of AllowedEmail or AllowedProviderUserId.'
}
if (-not [string]::IsNullOrWhiteSpace($AllowedEmail)) {
    if ($AllowedEmail -notmatch '^[^@\s]+@[^@\s]+$' -or $AllowedEmail.Contains("'") -or $AllowedEmail.Contains('"')) {
        throw 'AllowedEmail must be one ordinary email address without quotes.'
    }
    $AllowedEmail = $AllowedEmail.ToLowerInvariant()
    $denyIdentityExpression = "!(actions.ngrok.oauth.identity.email in ['$AllowedEmail'])"
} else {
    if ($Provider -ne 'github') {
        throw 'AllowedProviderUserId is currently supported only with the github provider.'
    }
    $denyIdentityExpression = "actions.ngrok.oauth.identity.provider_user_id != '$AllowedProviderUserId'"
}

if (-not (Test-Path -LiteralPath $ngrokExe -PathType Leaf)) {
    throw "ngrok is missing at $ngrokExe"
}
$savedErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
    & $testNgrokScript -Path $ngrokExe -Quiet
    $ngrokTrusted = $LASTEXITCODE -eq 0
} finally { $ErrorActionPreference = $savedErrorActionPreference }
if (-not $ngrokTrusted) {
    throw 'The ngrok executable failed Authenticode publisher/version verification and will not be executed. Run Install-NgrokTool.ps1 -Force as the computer owner.'
}
if (-not (Test-Path -LiteralPath $gatewayEntry -PathType Leaf)) {
    throw 'dist/index.js is missing. Run pnpm run build first.'
}
if (Test-Path -LiteralPath $stateFile) {
    throw 'An ngrok smoke session may already be active. Run scripts\Stop-NgrokSmoke.ps1 first.'
}

$upstreamReady = $false
$upstreamDeadline = [DateTime]::UtcNow.AddSeconds($UpstreamWaitSeconds)
do {
    try {
        $upstreamResponse = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3080/' -TimeoutSec 2
        if ($upstreamResponse.StatusCode -ge 200 -and $upstreamResponse.StatusCode -lt 500) {
            $upstreamReady = $true
            break
        }
    } catch {
        if ($UpstreamWaitSeconds -eq 0) { break }
        Start-Sleep -Milliseconds 500
    }
} while ([DateTime]::UtcNow -lt $upstreamDeadline)
if (-not $upstreamReady) {
    throw 'DSH is not responding at http://127.0.0.1:3080/. Start DSH first; this script never starts or changes DSH.'
}

$savedErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
    & $ngrokExe config check 2>$null | Out-Null
    $ngrokConfigExitCode = $LASTEXITCODE
} finally {
    $ErrorActionPreference = $savedErrorActionPreference
}
if ($ngrokConfigExitCode -ne 0) {
    throw 'ngrok account is not configured. Run .tools\ngrok\ngrok.exe config add-authtoken locally first.'
}

New-Item -ItemType Directory -Force -Path $tempRoot | Out-Null

$randomBytes = New-Object byte[] 32
$random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $random.GetBytes($randomBytes)
} finally {
    $random.Dispose()
}
$relayToken = [Convert]::ToBase64String($randomBytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')

$policy = @"
on_http_request:
  - actions:
      - type: oauth
        config:
          provider: $Provider
          auth_id: dsh-remote-gateway
          idle_session_timeout: $IdleSessionTimeout
          max_session_duration: $MaxSessionDuration
          userinfo_refresh_interval: 1h
  - expressions:
      - "$denyIdentityExpression"
    actions:
      - type: deny
        config:
          status_code: 403
  - actions:
      - type: remove-headers
        config:
          headers:
            - x-dsh-relay-authorization
      - type: add-headers
        config:
          headers:
            x-dsh-relay-authorization: "Bearer $relayToken"
"@
[IO.File]::WriteAllText($policyFile, $policy, [Text.UTF8Encoding]::new($false))
$currentSid = [Security.Principal.WindowsIdentity]::GetCurrent().User
$systemSid = New-Object Security.Principal.SecurityIdentifier('S-1-5-18')
$policyAcl = New-Object Security.AccessControl.FileSecurity
$policyAcl.SetAccessRuleProtection($true, $false)
$policyAcl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($currentSid, 'FullControl', 'Allow')))
$policyAcl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($systemSid, 'FullControl', 'Allow')))
Set-Acl -LiteralPath $policyFile -AclObject $policyAcl

function Start-RedirectedProcess {
    param(
        [Parameter(Mandatory = $true)][string]$FileName,
        [Parameter(Mandatory = $true)][string]$Arguments,
        [Parameter(Mandatory = $true)][string]$Stdout,
        [Parameter(Mandatory = $true)][string]$Stderr,
        [hashtable]$Environment = @{}
    )
    if ($Stdout -eq $Stderr) { throw 'Stdout and Stderr paths must differ.' }
    $savedEnvironment = @{}
    try {
        foreach ($entry in $Environment.GetEnumerator()) {
            $savedEnvironment[$entry.Key] = [Environment]::GetEnvironmentVariable($entry.Key, 'Process')
            [Environment]::SetEnvironmentVariable($entry.Key, [string]$entry.Value, 'Process')
        }
        return Start-Process -FilePath $FileName -ArgumentList $Arguments -WorkingDirectory $projectRoot `
            -WindowStyle Hidden -RedirectStandardOutput $Stdout -RedirectStandardError $Stderr -PassThru
    } finally {
        foreach ($entry in $savedEnvironment.GetEnumerator()) {
            [Environment]::SetEnvironmentVariable($entry.Key, $entry.Value, 'Process')
        }
    }
}

function Resolve-CompatibleNode {
    $candidates = @()
    if ($NodeExecutable) { $candidates += $NodeExecutable }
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
        } catch {
            continue
        }
    }
    throw 'Node.js ^22.19 or >=24 is required. Pass -NodeExecutable with a compatible node.exe path.'
}

$ngrok = $null
$gateway = $null
try {
    $ports = Resolve-GatewayPorts
    $gatewayPort = [int]$ports.GatewayPort
    $healthPort = [int]$ports.HealthPort
    $ngrokApiPort = 4040
    if (-not (Test-LoopbackPortAvailable $ngrokApiPort)) {
        throw 'The ngrok local API port 4040 is already occupied. Stop the conflicting ngrok/local process before starting this managed endpoint.'
    }
    $ngrokArgs = "http http://127.0.0.1:$gatewayPort --traffic-policy-file `"$policyFile`" --log stdout --log-format json"
    $ngrok = Start-RedirectedProcess -FileName $ngrokExe -Arguments $ngrokArgs -Stdout $ngrokStdout -Stderr $ngrokStderr

    $publicOrigin = $null
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    while ([DateTime]::UtcNow -lt $deadline) {
        if ($ngrok.HasExited) { throw "ngrok exited early with code $($ngrok.ExitCode). See $ngrokStdout and $ngrokStderr" }
        try {
            $tunnels = Invoke-RestMethod -Uri "http://127.0.0.1:$ngrokApiPort/api/tunnels" -TimeoutSec 2
            $publicOrigin = $tunnels.tunnels | Where-Object { $_.public_url -like 'https://*' } | Select-Object -First 1 -ExpandProperty public_url
            if ($publicOrigin) { break }
        } catch {
            Start-Sleep -Milliseconds 300
        }
    }
    if (-not $publicOrigin) { throw 'ngrok did not publish an HTTPS tunnel within 20 seconds.' }

    $nodeExe = Resolve-CompatibleNode
    $gatewayEnvironment = @{
        GATEWAY_PORT = [string]$gatewayPort
        GATEWAY_HEALTH_PORT = [string]$healthPort
        DSH_UPSTREAM_URL = 'http://127.0.0.1:3080'
        PUBLIC_ORIGIN = $publicOrigin
        GATEWAY_AUTH_MODE = 'trusted-relay'
        TRUSTED_RELAY_TOKEN = $relayToken
    }
    $gateway = Start-RedirectedProcess -FileName $nodeExe -Arguments "`"$gatewayEntry`"" -Stdout $gatewayStdout -Stderr $gatewayStderr -Environment $gatewayEnvironment

    $healthy = $false
    $deadline = [DateTime]::UtcNow.AddSeconds(15)
    while ([DateTime]::UtcNow -lt $deadline) {
        if ($gateway.HasExited) { throw "gateway exited early with code $($gateway.ExitCode). See $gatewayStderr" }
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$healthPort/healthz" -TimeoutSec 2
            if ($response.StatusCode -eq 200) { $healthy = $true; break }
        } catch {
            Start-Sleep -Milliseconds 250
        }
    }
    if (-not $healthy) { throw 'The loopback gateway did not become healthy within 15 seconds.' }

    $state = [ordered]@{
        publicOrigin = $publicOrigin
        identityMode = if ($AllowedEmail) { 'email' } else { 'provider-user-id' }
        provider = $Provider
        idleSessionTimeout = $IdleSessionTimeout
        maxSessionDuration = $MaxSessionDuration
        gatewayPort = $gatewayPort
        healthPort = $healthPort
        ngrokApiPort = $ngrokApiPort
        ngrokPid = $ngrok.Id
        ngrokStartTimeUtc = Format-ProcessStartUtc $ngrok
        gatewayPid = $gateway.Id
        gatewayStartTimeUtc = Format-ProcessStartUtc $gateway
        policyFile = $policyFile
    }
    [IO.File]::WriteAllText($stateFile, ($state | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
    Write-Output $publicOrigin
} catch {
    if ($gateway -and -not $gateway.HasExited) { $gateway.Kill() }
    if ($ngrok -and -not $ngrok.HasExited) { $ngrok.Kill() }
    Remove-Item -LiteralPath $policyFile -Force -ErrorAction SilentlyContinue
    throw
}
