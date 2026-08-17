[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'ProcessIdentity.ps1')
$tempRoot = Join-Path $projectRoot '.tmp\ngrok-smoke'
$stateFile = Join-Path $tempRoot 'state.json'

if (-not (Test-Path -LiteralPath $stateFile -PathType Leaf)) {
    Write-Output 'No recorded ngrok smoke session.'
    exit 0
}

$state = Get-Content -LiteralPath $stateFile -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($entry in @(
    @{ Pid = [int]$state.gatewayPid; Started = [string]$state.gatewayStartTimeUtc; Name = 'node' },
    @{ Pid = [int]$state.ngrokPid; Started = [string]$state.ngrokStartTimeUtc; Name = 'ngrok' }
)) {
    $process = Get-Process -Id $entry.Pid -ErrorAction SilentlyContinue
    if ($null -eq $process) { continue }
    if (-not (Test-RecordedProcessIdentity $process $entry.Name $entry.Started)) {
        Write-Warning "PID $($entry.Pid) no longer matches the recorded process; it was not stopped."
        continue
    }
    Stop-Process -Id $entry.Pid -Force
}

$policyPath = [string]$state.policyFile
$resolvedTempRoot = [IO.Path]::GetFullPath($tempRoot).TrimEnd('\') + '\'
$resolvedPolicy = [IO.Path]::GetFullPath($policyPath)
if ($resolvedPolicy.StartsWith($resolvedTempRoot, [StringComparison]::OrdinalIgnoreCase)) {
    Remove-Item -LiteralPath $resolvedPolicy -Force -ErrorAction SilentlyContinue
}
Remove-Item -LiteralPath $stateFile -Force
Write-Output 'The ngrok smoke session was stopped and its generated credential file was removed.'
