[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [ValidateSet('microsoft', 'github')]
    [string]$Provider,

    [string]$AllowedEmail,

    [ValidatePattern('^[0-9]+$')]
    [string]$AllowedProviderUserId,

    [string]$NodeExecutable,

    [string]$PnpmExecutable,

    [ValidatePattern('^[1-9][0-9]*[smhd]$')]
    [string]$IdleSessionTimeout = '8h',

    [ValidatePattern('^[1-9][0-9]*[smhd]$')]
    [string]$MaxSessionDuration = '24h',

    [switch]$CheckOnly,
    [switch]$AsJson,
    [switch]$NonInteractive,
    [switch]$NoOpenBrowser,
    [switch]$InstallNgrok,
    [switch]$InstallDependencies,
    [switch]$ForceReconfigure
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$ngrokExe = Join-Path $projectRoot '.tools\ngrok\ngrok.exe'
$gatewayEntry = Join-Path $projectRoot 'dist\index.js'
$shareEntry = Join-Path $projectRoot 'dist\share-entry.js'
$statusScript = Join-Path $PSScriptRoot 'Get-NgrokGatewayStatus.ps1'
$installScript = Join-Path $PSScriptRoot 'Install-NgrokGatewayAutostart.ps1'
$stopScript = Join-Path $PSScriptRoot 'Stop-NgrokGateway.ps1'
$openScript = Join-Path $PSScriptRoot 'Open-NgrokGatewayPage.ps1'
$installNgrokScript = Join-Path $PSScriptRoot 'Install-NgrokTool.ps1'
$testNgrokScript = Join-Path $PSScriptRoot 'Test-NgrokTool.ps1'
$resolveGitHubIdScript = Join-Path $PSScriptRoot 'Resolve-GitHubProviderUserId.ps1'
$taskName = 'DSH Remote Web Gateway'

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
        } catch { continue }
    }
    return $null
}

function Test-HttpStatus {
    param([string]$Uri, [int]$Minimum = 200, [int]$Maximum = 399)
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri $Uri -TimeoutSec 3
        return $response.StatusCode -ge $Minimum -and $response.StatusCode -le $Maximum
    } catch { return $false }
}

function Test-NgrokConfig {
    $savedErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $ngrokExe config check 2>$null | Out-Null
        return $LASTEXITCODE -eq 0
    } finally { $ErrorActionPreference = $savedErrorActionPreference }
}

function Test-NgrokBinaryTrusted {
    if (-not (Test-Path -LiteralPath $ngrokExe -PathType Leaf)) { return $false }
    $savedErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $testNgrokScript -Path $ngrokExe -Quiet
        return $LASTEXITCODE -eq 0
    } finally { $ErrorActionPreference = $savedErrorActionPreference }
}

function Test-AffirmativeAnswer {
    param([AllowEmptyString()][string]$Answer)
    return ([string]$Answer).Trim().ToLowerInvariant() -in @('1', 'y', 'yes')
}

function Test-RuntimeDependencies {
    $required = @(
        'node_modules\http-proxy-3\package.json',
        'node_modules\jose\package.json',
        'node_modules\qrcode\package.json'
    )
    return @($required | Where-Object {
        -not (Test-Path -LiteralPath (Join-Path $projectRoot $_) -PathType Leaf)
    }).Count -eq 0
}

function Resolve-PnpmExecutable {
    $explicitCandidates = @()
    if ($PnpmExecutable) { $explicitCandidates += $PnpmExecutable }
    if ($env:DSH_GATEWAY_PNPM_EXE) { $explicitCandidates += $env:DSH_GATEWAY_PNPM_EXE }
    foreach ($candidate in $explicitCandidates | Select-Object -Unique) {
        if (Test-Path -LiteralPath $candidate -PathType Leaf) {
            return (Resolve-Path -LiteralPath $candidate).Path
        }
    }
    if ($explicitCandidates.Count -gt 0) {
        throw 'The configured pnpm executable does not exist. Correct -PnpmExecutable or DSH_GATEWAY_PNPM_EXE, then rerun setup.'
    }
    $command = Get-Command pnpm -ErrorAction SilentlyContinue
    if (-not $command -or [string]::IsNullOrWhiteSpace([string]$command.Source)) {
        throw 'pnpm is required to install or build this source checkout. Install the package.json-declared pnpm version, then rerun setup.'
    }
    return [string]$command.Source
}

function Invoke-ProjectPnpm {
    param(
        [Parameter(Mandatory = $true)][string]$Executable,
        [Parameter(Mandatory = $true)][string[]]$Arguments
    )
    $savedPath = $env:PATH
    Push-Location $projectRoot
    try {
        $env:PATH = "$(Split-Path -Parent $resolvedNode);$savedPath"
        & $Executable @Arguments
        if ($LASTEXITCODE -ne 0) { throw "pnpm $($Arguments -join ' ') failed." }
    } finally {
        $env:PATH = $savedPath
        Pop-Location
    }
}

$resolvedNode = Resolve-CompatibleNode
$task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
$runtime = & $statusScript -PassThru
$ngrokInstalled = Test-Path -LiteralPath $ngrokExe -PathType Leaf
$ngrokBinaryTrusted = $ngrokInstalled -and (Test-NgrokBinaryTrusted)
$preflight = [ordered]@{
    windowsSupported = $env:OS -eq 'Windows_NT'
    nodeReady = $null -ne $resolvedNode
    nodeExecutable = $resolvedNode
    dshReady = Test-HttpStatus 'http://127.0.0.1:3080/' 200 499
    ngrokInstalled = $ngrokInstalled
    ngrokBinaryTrusted = $ngrokBinaryTrusted
    ngrokConfigValid = $ngrokBinaryTrusted -and (Test-NgrokConfig)
    dependenciesReady = Test-RuntimeDependencies
    buildReady = (Test-Path -LiteralPath $gatewayEntry -PathType Leaf) -and (Test-Path -LiteralPath $shareEntry -PathType Leaf)
    autostartInstalled = $null -ne $task
    runtimeHealthy = [bool]$runtime.healthy
    shareReady = [bool]$runtime.shareReady
    shareAddress = $runtime.shareAddress
}

if ($CheckOnly) {
    if ($AsJson) { $preflight | ConvertTo-Json -Depth 3 -Compress } else { [pscustomobject]$preflight }
    exit 0
}

if (-not $preflight.windowsSupported) { throw 'The first-release setup currently supports Windows only.' }
if (-not $preflight.nodeReady) { throw 'Node.js ^22.19 or >=24 is required. Install a compatible version or pass -NodeExecutable.' }
if (-not $preflight.ngrokInstalled -or -not $preflight.ngrokBinaryTrusted) {
    $shouldInstallNgrok = [bool]$InstallNgrok
    if (-not $shouldInstallNgrok -and -not $NonInteractive) {
        $prompt = if ($preflight.ngrokInstalled) { 'The existing ngrok binary failed trust verification. Replace it from the official signed Windows x64 package now? Enter yes or no' } else { 'ngrok is missing. Download the official Authenticode-signed Windows x64 agent now? Enter yes or no' }
        $answer = [string](Read-Host $prompt)
        $shouldInstallNgrok = Test-AffirmativeAnswer $answer
    }
    if (-not $shouldInstallNgrok) {
        if ($preflight.ngrokInstalled) {
            throw 'The existing ngrok binary failed Authenticode publisher/version verification. Rerun with -InstallNgrok to replace it from the fixed official HTTPS package; the untrusted file will not be executed.'
        }
        throw "ngrok is missing at $ngrokExe. Rerun with -InstallNgrok to download the fixed official HTTPS package and verify its Authenticode signer, or install it manually."
    }
    if ($PSCmdlet.ShouldProcess($ngrokExe, 'install the verified official ngrok agent')) {
        if ($preflight.ngrokInstalled) { & $installNgrokScript -Force } else { & $installNgrokScript }
        if (-not (Test-Path -LiteralPath $ngrokExe -PathType Leaf)) { throw 'The verified ngrok installation did not produce ngrok.exe.' }
        $preflight.ngrokInstalled = $true
        $preflight.ngrokBinaryTrusted = Test-NgrokBinaryTrusted
        if (-not $preflight.ngrokBinaryTrusted) { throw 'The installed ngrok binary did not pass post-install trust verification.' }
        $preflight.ngrokConfigValid = Test-NgrokConfig
    }
}
if (-not $preflight.ngrokConfigValid) {
    if (-not $NoOpenBrowser) { Start-Process 'https://dashboard.ngrok.com/get-started/your-authtoken' }
    Write-Host ''
    Write-Host 'ngrok Authtoken setup is required once on the computer owner account.'
    Write-Host 'First copy the token from the official browser page. Then run these four lines from this project directory:'
    Write-Host '$secureToken = Read-Host "Paste the new ngrok Authtoken now, then press Enter" -AsSecureString'
    Write-Host '$ngrokAuthtoken = [System.Net.NetworkCredential]::new("", $secureToken).Password'
    Write-Host '& .\.tools\ngrok\ngrok.exe config add-authtoken $ngrokAuthtoken'
    Write-Host 'Remove-Variable secureToken, ngrokAuthtoken'
    Write-Host 'Run the first line before pasting the token. Never put the token inside the quoted prompt text, send it to another person, or paste it into this project.'
    Write-Host 'After ngrok reports that the Authtoken was saved, rerun .\scripts\Setup-NgrokGateway.ps1.'
    throw 'ngrok is not configured. Setup paused before identity configuration or installation; follow the safe local instructions above and rerun setup.'
}

if (-not $preflight.dependenciesReady) {
    $shouldInstallDependencies = [bool]$InstallDependencies
    if (-not $shouldInstallDependencies -and -not $NonInteractive) {
        $answer = [string](Read-Host 'Project dependencies are missing. Install the exact lockfile dependencies with pnpm now? Enter 1/yes to confirm')
        $shouldInstallDependencies = Test-AffirmativeAnswer $answer
    }
    if (-not $shouldInstallDependencies) {
        throw 'Project runtime dependencies are missing. Rerun with -InstallDependencies, or run pnpm install --frozen-lockfile in this project before setup.'
    }
    $pnpm = Resolve-PnpmExecutable
    if ($PSCmdlet.ShouldProcess($projectRoot, 'install the lockfile-pinned project dependencies')) {
        Invoke-ProjectPnpm -Executable $pnpm -Arguments @('install', '--frozen-lockfile')
        $preflight.dependenciesReady = Test-RuntimeDependencies
        if (-not $preflight.dependenciesReady) { throw 'pnpm completed but the required runtime dependencies are still missing.' }
    }
}

if (-not $preflight.buildReady) {
    $pnpm = Resolve-PnpmExecutable
    if ($PSCmdlet.ShouldProcess($projectRoot, 'build the gateway and local setup/share page')) {
        Invoke-ProjectPnpm -Executable $pnpm -Arguments @('run', 'build')
        if (-not (Test-Path -LiteralPath $gatewayEntry -PathType Leaf) -or
            -not (Test-Path -LiteralPath $shareEntry -PathType Leaf)) {
            throw 'pnpm run build completed without producing both gateway entry files.'
        }
    }
}

if (-not $Provider) {
    if ($NonInteractive) { throw 'Provider is required in non-interactive setup.' }
    $providerSelection = ([string](Read-Host 'Sign-in provider: [1] github (recommended), [2] microsoft; press Enter for github')).Trim().ToLowerInvariant()
    $Provider = switch ($providerSelection) {
        { $_ -in @('', '1', 'github') } { 'github'; break }
        { $_ -in @('2', 'microsoft') } { 'microsoft'; break }
        default { throw 'Sign-in provider must be 1/github or 2/microsoft.' }
    }
}
if ([string]::IsNullOrWhiteSpace($AllowedEmail) -and [string]::IsNullOrWhiteSpace($AllowedProviderUserId)) {
    if ($NonInteractive) { throw 'Specify AllowedEmail or AllowedProviderUserId in non-interactive setup.' }
    if ($Provider -eq 'github') {
        $identitySelection = ([string](Read-Host 'GitHub identity step 1/2 - choose the identity type only: [1] username (recommended), [2] numeric id, [3] email. Press Enter for username; do not type the username yet')).Trim().ToLowerInvariant()
        $identityMode = switch ($identitySelection) {
            { $_ -in @('', '1', 'username') } { 'username'; break }
            { $_ -in @('2', 'id') } { 'id'; break }
            { $_ -in @('3', 'email') } { 'email'; break }
            default { throw 'GitHub identity mode must be 1/username, 2/id, or 3/email.' }
        }
    } else { $identityMode = 'email' }
    if ($identityMode -eq 'username') {
        $githubUsername = (Read-Host 'GitHub identity step 2/2 - enter the username from https://github.com/<username> (not the profile display name or email)').Trim()
        $resolvedGitHub = & $resolveGitHubIdScript -Username $githubUsername -PassThru
        Write-Output "GitHub account found: $($resolvedGitHub.login) (immutable numeric ID $($resolvedGitHub.providerUserId))."
        $confirmIdentity = [string](Read-Host 'Authorize only this GitHub account? Enter 1/yes to confirm')
        if (-not (Test-AffirmativeAnswer $confirmIdentity)) {
            throw 'GitHub identity was not confirmed. No gateway identity setting was changed.'
        }
        $AllowedProviderUserId = [string]$resolvedGitHub.providerUserId
    } elseif ($identityMode -eq 'id') {
        $AllowedProviderUserId = (Read-Host 'GitHub numeric provider user ID').Trim()
    } elseif ($identityMode -eq 'email') {
        if ($Provider -eq 'github') {
            Write-Warning 'GitHub email matching can fail when the account keeps its email private. Username mode is safer for ordinary setup.'
        }
        $AllowedEmail = (Read-Host 'The one email address allowed to sign in').Trim()
    }
}
if ([string]::IsNullOrWhiteSpace($AllowedEmail) -eq [string]::IsNullOrWhiteSpace($AllowedProviderUserId)) {
    throw 'Specify exactly one of AllowedEmail or AllowedProviderUserId.'
}

if ($preflight.autostartInstalled -and -not $ForceReconfigure) {
    throw 'The gateway is already installed. Use Open-NgrokGatewayPage.ps1 for daily access, or rerun setup with -ForceReconfigure to replace its identity configuration.'
}
if ($preflight.autostartInstalled -and $ForceReconfigure) {
    if ($PSCmdlet.ShouldProcess($taskName, 'stop the existing managed runtime before replacing its private configuration')) {
        & $stopScript | Out-Null
    }
}

$installParameters = @{
    Provider = $Provider
    NodeExecutable = $resolvedNode
    IdleSessionTimeout = $IdleSessionTimeout
    MaxSessionDuration = $MaxSessionDuration
    StartNow = $true
}
if ($AllowedEmail) { $installParameters.AllowedEmail = $AllowedEmail }
if ($AllowedProviderUserId) { $installParameters.AllowedProviderUserId = $AllowedProviderUserId }
if ($PSCmdlet.ShouldProcess($taskName, 'install and start the managed ngrok gateway')) {
    & $installScript @installParameters
}

$deadline = [DateTime]::UtcNow.AddSeconds(30)
do {
    $runtime = & $statusScript -PassThru
    if ($runtime.shareReady) { break }
    Start-Sleep -Milliseconds 300
} while ([DateTime]::UtcNow -lt $deadline)
if (-not $runtime.shareReady) {
    throw 'The local setup/share page did not become ready within 30 seconds. Check .tmp\ngrok-supervisor\share.stderr.log.'
}

if ($NoOpenBrowser) { & $openScript -NoOpenBrowser } else { & $openScript }
Write-Output 'First-release setup completed. The same local page now shows self-checks, guidance, the verified HTTPS address, and the QR code.'
