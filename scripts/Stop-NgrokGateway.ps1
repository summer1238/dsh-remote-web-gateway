[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$runtimeRoot = Join-Path $projectRoot '.tmp\ngrok-supervisor'
$supervisorStateFile = Join-Path $runtimeRoot 'state.json'
$stopFile = Join-Path $runtimeRoot 'stop.requested'

if (Test-Path -LiteralPath $supervisorStateFile -PathType Leaf) {
    New-Item -ItemType Directory -Force -Path $runtimeRoot | Out-Null
    [IO.File]::WriteAllText($stopFile, [DateTime]::UtcNow.ToString('o'), [Text.UTF8Encoding]::new($false))
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    while ((Test-Path -LiteralPath $supervisorStateFile -PathType Leaf) -and [DateTime]::UtcNow -lt $deadline) {
        Start-Sleep -Milliseconds 250
    }
    if (Test-Path -LiteralPath $supervisorStateFile -PathType Leaf) {
        Write-Warning 'The supervisor did not stop within 20 seconds; its task may need to be ended manually.'
    }
}

& (Join-Path $PSScriptRoot 'Stop-NgrokSmoke.ps1')
