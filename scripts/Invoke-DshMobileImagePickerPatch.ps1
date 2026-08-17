[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'High')]
param(
    [ValidateSet('Check', 'Apply', 'Rollback')]
    [string]$Action = 'Check',

    [string]$DshRoot = 'D:\dev\deepseek-harness',

    [ValidateRange(1, 65535)]
    [int]$DshPort = 3080
)

$ErrorActionPreference = 'Stop'
$gatewayRoot = Split-Path -Parent $PSScriptRoot
$patchFile = Join-Path $gatewayRoot 'patches\dsh-0.1.0-rc.5-mobile-image-picker.patch'
$expectedCommit = '47f943859bef60e4160492346772ded9b24f765a'
$targetFiles = @(
    'packages/client/ui-conversation/src/client/locales.ts',
    'packages/client/ui-conversation/src/client/skeleton/InputBar.tsx',
    'packages/client/ui-conversation/tests/input-bar.client.spec.tsx'
)

function Resolve-GitExecutable {
    $candidates = @()
    if (-not [string]::IsNullOrWhiteSpace($env:USERPROFILE)) {
        $candidates += (Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\native\git\cmd\git.exe')
    }
    $systemGit = Get-Command git -ErrorAction SilentlyContinue
    if ($systemGit) { $candidates += $systemGit.Source }
    foreach ($candidate in $candidates | Select-Object -Unique) {
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { return (Resolve-Path -LiteralPath $candidate).Path }
    }
    throw 'git.exe was not found.'
}

function Invoke-GitCheck {
    param([Parameter(Mandatory = $true)][string[]]$Arguments)
    $savedPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $script:gitExe @Arguments *> $null
        return $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $savedPreference
    }
}

function Test-LoopbackListener {
    param([int]$Port)
    try {
        return $null -ne (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop | Select-Object -First 1)
    } catch {
        $escapedPort = [regex]::Escape([string]$Port)
        $listenerPattern = "^\s*TCP\s+\S+:$escapedPort\s+\S+\s+LISTENING\s+\d+\s*$"
        return $null -ne (& netstat.exe -ano -p TCP | Select-String -Pattern $listenerPattern | Select-Object -First 1)
    }
}

if (-not (Test-Path -LiteralPath $patchFile -PathType Leaf)) { throw "Patch file is missing: $patchFile" }
if (-not (Test-Path -LiteralPath $DshRoot -PathType Container)) { throw "DSH root is missing: $DshRoot" }
$DshRoot = (Resolve-Path -LiteralPath $DshRoot).Path
$gitExe = Resolve-GitExecutable

$headLine = & $gitExe -C $DshRoot rev-parse HEAD 2>$null | Select-Object -First 1
$head = ([string]$headLine).Trim()
if ($head -cne $expectedCommit) {
    throw "The DSH commit must be exactly $expectedCommit; found $head. Do not force a version-fixed patch onto another revision."
}

$forwardExit = Invoke-GitCheck @('-C', $DshRoot, 'apply', '--check', '--whitespace=error-all', $patchFile)
$reverseExit = Invoke-GitCheck @('-C', $DshRoot, 'apply', '--check', '--reverse', '--whitespace=error-all', $patchFile)
$patchState = if ($forwardExit -eq 0 -and $reverseExit -ne 0) {
    'not-applied'
} elseif ($reverseExit -eq 0 -and $forwardExit -ne 0) {
    'applied'
} elseif ($reverseExit -eq 0 -and $forwardExit -eq 0) {
    'ambiguous'
} else {
    'conflict-or-drift'
}
$dshRunning = Test-LoopbackListener $DshPort

if ($Action -eq 'Check') {
    [pscustomobject]@{
        action = $Action
        dshRoot = $DshRoot
        commit = $head
        patchState = $patchState
        dshPort = $DshPort
        dshRunning = $dshRunning
        safeToApply = ($patchState -eq 'not-applied' -and -not $dshRunning)
        safeToRollback = ($patchState -eq 'applied' -and -not $dshRunning)
    } | Format-List
    exit 0
}

if ($dshRunning) {
    throw "DSH is listening on port $DshPort. Stop that maintenance target before $($Action.ToLowerInvariant()); this script refuses source hot-patching."
}

if ($Action -eq 'Apply') {
    if ($patchState -eq 'applied') { Write-Output 'The mobile image picker patch is already applied.'; exit 0 }
    if ($patchState -ne 'not-applied') { throw "Patch cannot be applied safely because its state is $patchState." }
    if ((Invoke-GitCheck @('-C', $DshRoot, 'diff', '--quiet', '--', $targetFiles)) -ne 0 -or
        (Invoke-GitCheck @('-C', $DshRoot, 'diff', '--cached', '--quiet', '--', $targetFiles)) -ne 0) {
        throw 'One or more patch target files already have local changes. Preserve or reconcile them manually; this script will not mix changes.'
    }
    if ($PSCmdlet.ShouldProcess($DshRoot, 'apply the version-fixed mobile image picker compatibility patch')) {
        & $gitExe -C $DshRoot apply --whitespace=error-all $patchFile
        if ($LASTEXITCODE -ne 0) { throw 'git apply failed.' }
        if ((Invoke-GitCheck @('-C', $DshRoot, 'apply', '--check', '--reverse', $patchFile)) -ne 0 -or
            (Invoke-GitCheck @('-C', $DshRoot, 'diff', '--check', '--', $targetFiles)) -ne 0) {
            throw 'Post-apply verification failed. Leave DSH stopped and inspect the three target files before proceeding.'
        }
        Write-Output 'Applied and verified the mobile image picker patch. DSH remains stopped; run its tests before starting it.'
    }
    exit 0
}

if ($patchState -eq 'not-applied') { Write-Output 'The mobile image picker patch is already absent.'; exit 0 }
if ($patchState -ne 'applied') { throw "Patch cannot be rolled back safely because its state is $patchState." }
if ($PSCmdlet.ShouldProcess($DshRoot, 'roll back the version-fixed mobile image picker compatibility patch')) {
    & $gitExe -C $DshRoot apply --reverse --whitespace=error-all $patchFile
    if ($LASTEXITCODE -ne 0) { throw 'git apply --reverse failed.' }
    if ((Invoke-GitCheck @('-C', $DshRoot, 'apply', '--check', $patchFile)) -ne 0) {
        throw 'Post-rollback verification failed. Leave DSH stopped and inspect the three target files before proceeding.'
    }
    Write-Output 'Rolled back and verified the mobile image picker patch. DSH remains stopped.'
}
