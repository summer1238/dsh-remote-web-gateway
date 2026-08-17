[CmdletBinding()]
param(
    [switch]$NoOpenBrowser,
    [switch]$AsJson
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$statusScript = Join-Path $PSScriptRoot 'Get-NgrokGatewayStatus.ps1'
$taskName = 'DSH Remote Web Gateway'

$status = & $statusScript -PassThru
if (-not $status.shareReady) {
    $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if (-not $task) { throw 'The local setup/share page is not installed. Run Setup-NgrokGateway.ps1 first.' }
    Start-ScheduledTask -TaskName $taskName
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    do {
        Start-Sleep -Milliseconds 300
        $status = & $statusScript -PassThru
        if ($status.shareReady) { break }
    } while ([DateTime]::UtcNow -lt $deadline)
}
if (-not $status.shareReady) { throw 'The local setup/share page did not become ready within 20 seconds.' }
$address = [string]$status.shareAddress
if ($address -notmatch '^http://127\.0\.0\.1:([1-9][0-9]{0,4})$' -or [int]$Matches[1] -gt 65535) {
    throw 'The recorded setup/share page address is invalid.'
}
if (-not $NoOpenBrowser) { Start-Process $address }
$result = [ordered]@{ address = $address; opened = -not $NoOpenBrowser; productReady = [bool]$status.productReady }
if ($AsJson) { $result | ConvertTo-Json -Compress } else { [pscustomobject]$result }
