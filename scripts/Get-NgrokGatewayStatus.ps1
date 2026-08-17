[CmdletBinding()]
param(
    [switch]$AsJson,
    [switch]$Quiet,
    [switch]$PassThru
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'ProcessIdentity.ps1')
$tempRoot = Join-Path $projectRoot '.tmp\ngrok-smoke'
$stateFile = Join-Path $tempRoot 'state.json'
$shareInfoFile = Join-Path $projectRoot '.tmp\ngrok-supervisor\share.json'

function Test-RecordedProcess {
    param(
        [object]$State,
        [string]$PidProperty,
        [string]$StartProperty,
        [string]$ExpectedName
    )
    try {
        $recordedPid = [int]$State.$PidProperty
        $process = Get-Process -Id $recordedPid -ErrorAction Stop
        return Test-RecordedProcessIdentity $process $ExpectedName ([string]$State.$StartProperty)
    } catch {
        return $false
    }
}

function Test-HttpStatus {
    param([string]$Uri, [int]$Minimum = 200, [int]$Maximum = 399)
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri $Uri -TimeoutSec 3
        return $response.StatusCode -ge $Minimum -and $response.StatusCode -le $Maximum
    } catch {
        return $false
    }
}

$details = New-Object System.Collections.Generic.List[string]
$statePresent = Test-Path -LiteralPath $stateFile -PathType Leaf
$stateReadable = $false
$dshReady = Test-HttpStatus 'http://127.0.0.1:3080/' 200 499
$gatewayReady = $false
$ngrokAgentAlive = $false
$ngrokApiReady = $false
$tunnelPublished = $false
$publicOrigin = $null
$provider = $null
$idleSessionTimeout = $null
$maxSessionDuration = $null
$gatewayPort = 8787
$healthPort = 8788
$ngrokApiPort = 4040
$shareReady = $false
$shareAddress = $null

if ($statePresent) {
    try {
        $state = Get-Content -LiteralPath $stateFile -Raw -Encoding UTF8 | ConvertFrom-Json
        $stateReadable = $true
        $publicOrigin = [string]$state.publicOrigin
        $provider = [string]$state.provider
        $idleSessionTimeout = [string]$state.idleSessionTimeout
        $maxSessionDuration = [string]$state.maxSessionDuration
        if ($state.gatewayPort -and [int]$state.gatewayPort -ge 1 -and [int]$state.gatewayPort -le 65535) { $gatewayPort = [int]$state.gatewayPort }
        if ($state.healthPort -and [int]$state.healthPort -ge 1 -and [int]$state.healthPort -le 65535) { $healthPort = [int]$state.healthPort }
        if ($state.ngrokApiPort -and [int]$state.ngrokApiPort -ge 1 -and [int]$state.ngrokApiPort -le 65535) { $ngrokApiPort = [int]$state.ngrokApiPort }
        $ngrokAgentAlive = Test-RecordedProcess $state 'ngrokPid' 'ngrokStartTimeUtc' 'ngrok'
        $gatewayProcessAlive = Test-RecordedProcess $state 'gatewayPid' 'gatewayStartTimeUtc' 'node'
        if ($gatewayProcessAlive) {
            $gatewayReady = Test-HttpStatus "http://127.0.0.1:$healthPort/healthz" 200 200
        }
        if ($ngrokAgentAlive) {
            try {
                $tunnels = Invoke-RestMethod -Uri "http://127.0.0.1:$ngrokApiPort/api/tunnels" -TimeoutSec 3
                $ngrokApiReady = $true
                $publishedUrls = @($tunnels.tunnels | ForEach-Object { [string]$_.public_url })
                $tunnelPublished = $publishedUrls -contains $publicOrigin -and $publicOrigin.StartsWith('https://')
            } catch {
                $ngrokApiReady = $false
            }
        }
    } catch {
        $details.Add('The runtime state file is unreadable.')
    }
} else {
    $details.Add('No runtime state file was found.')
}

if (-not $dshReady) { $details.Add('DSH is not responding on 127.0.0.1:3080.') }
if ($stateReadable -and -not $gatewayReady) { $details.Add('The loopback gateway is not healthy.') }
if ($stateReadable -and -not $ngrokAgentAlive) { $details.Add('The recorded ngrok process is not running.') }
if ($stateReadable -and $ngrokAgentAlive -and -not $ngrokApiReady) { $details.Add('The local ngrok agent API is not responding.') }
if ($stateReadable -and $ngrokApiReady -and -not $tunnelPublished) { $details.Add('The recorded HTTPS endpoint is not published by this agent.') }

if (Test-Path -LiteralPath $shareInfoFile -PathType Leaf) {
    try {
        $shareInfo = Get-Content -LiteralPath $shareInfoFile -Raw -Encoding UTF8 | ConvertFrom-Json
        $candidateAddress = [string]$shareInfo.address
        if ($candidateAddress -match '^http://127\.0\.0\.1:([1-9][0-9]{0,4})$' -and [int]$Matches[1] -le 65535) {
            $shareAddress = $candidateAddress
            $shareReady = Test-HttpStatus "$shareAddress/healthz" 200 200
        }
    } catch { $shareReady = $false }
}
if (-not $shareReady) { $details.Add('The local setup/share page is not running.') }

$healthy = $stateReadable -and $dshReady -and $gatewayReady -and $ngrokAgentAlive -and $ngrokApiReady -and $tunnelPublished
$productReady = $healthy -and $shareReady
$status = if ($healthy) { 'healthy' } elseif ($statePresent -or $gatewayReady -or $ngrokAgentAlive) { 'degraded' } else { 'stopped' }
$result = [ordered]@{
    status = $status
    healthy = $healthy
    productReady = $productReady
    dshReady = $dshReady
    gatewayReady = $gatewayReady
    ngrokAgentAlive = $ngrokAgentAlive
    ngrokApiReady = $ngrokApiReady
    tunnelPublished = $tunnelPublished
    publicOrigin = $publicOrigin
    provider = $provider
    idleSessionTimeout = $idleSessionTimeout
    maxSessionDuration = $maxSessionDuration
    gatewayPort = $gatewayPort
    healthPort = $healthPort
    ngrokApiPort = $ngrokApiPort
    shareReady = $shareReady
    shareAddress = $shareAddress
    details = @($details)
}

if ($PassThru) {
    [pscustomobject]$result
} elseif (-not $Quiet) {
    if ($AsJson) {
        $result | ConvertTo-Json -Depth 3 -Compress
    } else {
        [pscustomobject]$result | Format-List
    }
}
if (-not $healthy -and -not $PassThru) { exit 1 }
