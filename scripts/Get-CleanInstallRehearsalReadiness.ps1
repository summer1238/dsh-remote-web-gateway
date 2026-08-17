[CmdletBinding()]
param(
    [switch]$AsJson,

    [string]$NgrokConfigPath,

    [string]$BackupRoot,

    [string]$LocalAppDataRoot
)

$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot)).TrimEnd('\')
$taskName = 'DSH Remote Web Gateway'
$privateRoot = Join-Path $projectRoot '.private'
$privateConfig = Join-Path $privateRoot 'ngrok-gateway.json'
$supervisorRoot = Join-Path $projectRoot '.tmp\ngrok-supervisor'
$smokeRoot = Join-Path $projectRoot '.tmp\ngrok-smoke'
$ngrokTool = Join-Path $projectRoot '.tools\ngrok\ngrok.exe'
$nodeModules = Join-Path $projectRoot 'node_modules'
$distRoot = Join-Path $projectRoot 'dist'
$localAppData = $LocalAppDataRoot
if ([string]::IsNullOrWhiteSpace($localAppData)) {
    $localAppData = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)
}
if ([string]::IsNullOrWhiteSpace($localAppData)) { $localAppData = [string]$env:LOCALAPPDATA }
$localAppData = [IO.Path]::GetFullPath($localAppData)
if ([string]::IsNullOrWhiteSpace($NgrokConfigPath)) {
    $NgrokConfigPath = Join-Path $localAppData 'ngrok\ngrok.yml'
}
if ([string]::IsNullOrWhiteSpace($BackupRoot)) {
    $stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')
    $BackupRoot = Join-Path $localAppData "DshRemoteGateway\rehearsal-backups\$stamp"
}
$NgrokConfigPath = [IO.Path]::GetFullPath($NgrokConfigPath)
$BackupRoot = [IO.Path]::GetFullPath($BackupRoot)

function Test-HttpStatus {
    param([Parameter(Mandatory = $true)][string]$Uri)
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri $Uri -TimeoutSec 3
        return $response.StatusCode -ge 200 -and $response.StatusCode -le 499
    } catch { return $false }
}

function Get-PrivateAclReadiness {
    try {
        $privateRootPresent = Test-Path -LiteralPath $privateRoot -PathType Container
    } catch {
        return [pscustomobject]@{ present = $null; verified = $false; exact = $null }
    }
    if (-not $privateRootPresent) {
        return [pscustomobject]@{ present = $false; verified = $true; exact = $null }
    }
    try {
        $currentSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        $systemSid = 'S-1-5-18'
        $acl = Get-Acl -LiteralPath $privateRoot
        $rules = @($acl.Access)
        $ruleSids = @($rules | ForEach-Object {
            $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
        })
        $exact = $acl.AreAccessRulesProtected -and $rules.Count -eq 2 `
            -and ($ruleSids -contains $currentSid) -and ($ruleSids -contains $systemSid) `
            -and @($rules | Where-Object {
                $_.AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow `
                    -or $_.FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl `
                    -or $_.InheritanceFlags -ne ([Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit) `
                    -or $_.PropagationFlags -ne [Security.AccessControl.PropagationFlags]::None
            }).Count -eq 0
        return [pscustomobject]@{ present = $true; verified = $true; exact = [bool]$exact }
    } catch {
        return [pscustomobject]@{ present = $true; verified = $false; exact = $null }
    }
}

function Get-PathReadiness {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][ValidateSet('Leaf', 'Container')][string]$PathType
    )
    try {
        return [pscustomobject]@{
            verified = $true
            present = [bool](Test-Path -LiteralPath $Path -PathType $PathType)
        }
    } catch {
        return [pscustomobject]@{ verified = $false; present = $null }
    }
}

$warnings = [Collections.Generic.List[string]]::new()
$dshReady = Test-HttpStatus 'http://127.0.0.1:3080/'

$listenerQuerySucceeded = $false
$dshLoopbackOnly = $null
$dshPids = @()
try {
    $listeners = @(Get-NetTCPConnection -LocalPort 3080 -State Listen -ErrorAction Stop)
    $listenerQuerySucceeded = $true
    $dshPids = @($listeners | ForEach-Object { [int]$_.OwningProcess } | Sort-Object -Unique)
    $dshLoopbackOnly = $listeners.Count -gt 0 -and @($listeners | Where-Object {
        $_.LocalAddress -notin @('127.0.0.1', '::1')
    }).Count -eq 0
} catch {
    $warnings.Add('The 3080 listener could not be inventoried in this PowerShell context. Rerun from the computer owner console before approving maintenance.')
}
if ($listenerQuerySucceeded -and -not $dshLoopbackOnly) {
    $warnings.Add('DSH port 3080 is absent or has a non-loopback listener. The rehearsal must not proceed.')
}
if (-not $dshReady) {
    $warnings.Add('DSH is not responding on http://127.0.0.1:3080/. The rehearsal must not proceed against the active development machine.')
}

$taskQuerySucceeded = $false
$taskPresent = $false
try {
    $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    $taskQuerySucceeded = $true
    $taskPresent = $null -ne $task
} catch {
    $warnings.Add('The scheduled task inventory could not be read. Rerun from the computer owner console before approving maintenance.')
}

$privateAcl = Get-PrivateAclReadiness
if (-not $privateAcl.verified -or ($privateAcl.present -and -not $privateAcl.exact)) {
    $warnings.Add('The existing .private ACL is not proven exact. Do not copy or move it until the computer owner repairs or verifies that fixed directory.')
}

$privateConfigState = Get-PathReadiness $privateConfig 'Leaf'
$supervisorState = Get-PathReadiness $supervisorRoot 'Container'
$smokeState = Get-PathReadiness $smokeRoot 'Container'
$ngrokToolState = Get-PathReadiness $ngrokTool 'Leaf'
$ngrokConfigState = Get-PathReadiness $NgrokConfigPath 'Leaf'
$dependenciesState = Get-PathReadiness $nodeModules 'Container'
$distIndexState = Get-PathReadiness (Join-Path $distRoot 'index.js') 'Leaf'
$distShareState = Get-PathReadiness (Join-Path $distRoot 'share-entry.js') 'Leaf'
$pathStates = @(
    $privateConfigState, $supervisorState, $smokeState, $ngrokToolState,
    $ngrokConfigState, $dependenciesState, $distIndexState, $distShareState
)
$pathInventorySucceeded = @($pathStates | Where-Object { -not $_.verified }).Count -eq 0
if (-not $pathInventorySucceeded) {
    $warnings.Add('One or more fixed rehearsal targets could not be inventoried. Rerun from the computer owner console before approving maintenance.')
}

$projectPrefix = $projectRoot + '\'
$projectTargets = @($privateRoot, $supervisorRoot, $smokeRoot, $ngrokTool, $nodeModules, $distRoot)
$projectTargetsSafe = @($projectTargets | Where-Object {
    -not ([IO.Path]::GetFullPath($_)).StartsWith($projectPrefix, [StringComparison]::OrdinalIgnoreCase)
}).Count -eq 0
$localPrefix = ([IO.Path]::GetFullPath($localAppData)).TrimEnd('\') + '\'
$externalTargetsSafe = $NgrokConfigPath.StartsWith($localPrefix, [StringComparison]::OrdinalIgnoreCase) `
    -and $BackupRoot.StartsWith($localPrefix, [StringComparison]::OrdinalIgnoreCase)
if (-not $projectTargetsSafe -or -not $externalTargetsSafe) {
    $warnings.Add('One or more rehearsal paths are outside the fixed project or LocalAppData safety roots.')
}

$readyForMaintenanceApproval = $dshReady -and $listenerQuerySucceeded -and [bool]$dshLoopbackOnly `
    -and $taskQuerySucceeded -and $pathInventorySucceeded -and $projectTargetsSafe -and $externalTargetsSafe `
    -and $privateAcl.verified -and (-not $privateAcl.present -or [bool]$privateAcl.exact)

$result = [ordered]@{
    schemaVersion = 1
    readOnly = $true
    requiresExplicitApproval = $true
    readyForMaintenanceApproval = [bool]$readyForMaintenanceApproval
    checks = [ordered]@{
        dshHttpReady = [bool]$dshReady
        dshListenerInventorySucceeded = [bool]$listenerQuerySucceeded
        dshLoopbackOnly = $dshLoopbackOnly
        dshOwningPids = $dshPids
        scheduledTaskInventorySucceeded = [bool]$taskQuerySucceeded
        scheduledTaskPresent = [bool]$taskPresent
        privateDirectoryPresent = [bool]$privateAcl.present
        privateAclVerified = [bool]$privateAcl.verified
        privateAclExact = $privateAcl.exact
        pathInventorySucceeded = [bool]$pathInventorySucceeded
        privateConfigPresent = $privateConfigState.present
        supervisorRuntimePresent = $supervisorState.present
        smokeRuntimePresent = $smokeState.present
        ngrokToolPresent = $ngrokToolState.present
        ngrokUserConfigPresent = $ngrokConfigState.present
        dependenciesPresent = $dependenciesState.present
        buildPresent = [bool]($distIndexState.present -and $distShareState.present)
        fixedScopeVerified = [bool]($projectTargetsSafe -and $externalTargetsSafe)
    }
    targets = [ordered]@{
        scheduledTask = $taskName
        privateDirectory = $privateRoot
        privateConfig = $privateConfig
        supervisorRuntime = $supervisorRoot
        smokeRuntime = $smokeRoot
        ngrokTool = $ngrokTool
        nodeModules = $nodeModules
        buildDirectory = $distRoot
        ngrokUserConfig = $NgrokConfigPath
        protectedBackupRoot = $BackupRoot
    }
    invariants = @(
        'Do not stop, restart, modify, copy, or delete DSH.',
        'Do not recursively delete the project .tmp directory.',
        'Do not print or place identity config, ngrok Authtoken, relay credentials, or public URLs in ordinary logs.',
        'Do not mutate any listed target until the computer owner approves the exact maintenance scope.'
    )
    warnings = @($warnings)
}

if ($AsJson) { $result | ConvertTo-Json -Depth 5 -Compress } else { [pscustomobject]$result }
