[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [switch]$StopRuntime
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$taskName = 'DSH Remote Web Gateway'
$configFile = Join-Path $projectRoot '.private\ngrok-gateway.json'
$sessionPolicyRequestFile = Join-Path $projectRoot '.tmp\ngrok-supervisor\session-policy.request.json'

if ($PSCmdlet.ShouldProcess($taskName, 'unregister the current-user logon task')) {
    if ($StopRuntime) { & (Join-Path $PSScriptRoot 'Stop-NgrokGateway.ps1') }
    $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($task) {
        Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    }
    Remove-Item -LiteralPath $configFile -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $sessionPolicyRequestFile -Force -ErrorAction SilentlyContinue
    Write-Output "Uninstalled scheduled task: $taskName"
}
