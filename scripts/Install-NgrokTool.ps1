[CmdletBinding(SupportsShouldProcess = $true)]
param(
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$toolRoot = Join-Path $projectRoot '.tools\ngrok'
$destination = Join-Path $toolRoot 'ngrok.exe'
$downloadUri = [Uri]'https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-windows-amd64.zip'
$architecture = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }

if ($env:OS -ne 'Windows_NT') { throw 'The first-release ngrok installer supports Windows only.' }
if ($architecture -ne 'AMD64') { throw 'The first-release ngrok installer currently supports Windows x64 only. Install the matching official ngrok binary manually on other architectures.' }
if ($downloadUri.Scheme -ne 'https' -or $downloadUri.Host -ne 'bin.equinox.io') { throw 'The embedded ngrok download origin is invalid.' }

function Assert-NgrokBinary {
    param([Parameter(Mandatory = $true)][string]$Path)

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw 'The downloaded archive did not contain ngrok.exe.' }
    $signature = Get-AuthenticodeSignature -LiteralPath $Path
    $subject = [string]$signature.SignerCertificate.Subject
    if ($signature.Status -ne [System.Management.Automation.SignatureStatus]::Valid) {
        throw "The ngrok executable Authenticode signature is not valid: $($signature.Status)."
    }
    if ($subject -notmatch '(?i)(^|,\s*)CN="?ngrok, Inc\."?(,|$)') {
        throw 'The ngrok executable signer is not ngrok, Inc.'
    }

    $savedErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $versionOutput = [string](& $Path version 2>&1)
        $versionExitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $savedErrorActionPreference
    }
    if ($versionExitCode -ne 0 -or $versionOutput -notmatch '^ngrok version 3\.[0-9]+\.[0-9]+') {
        throw 'The downloaded executable did not report a supported ngrok v3 version.'
    }
    return $versionOutput.Trim()
}

if (Test-Path -LiteralPath $destination -PathType Leaf) {
    try {
        $existingVersion = Assert-NgrokBinary $destination
        if (-not $Force) {
            Write-Output "Verified ngrok is already installed: $existingVersion"
            exit 0
        }
    } catch {
        if (-not $Force) { throw 'An existing ngrok.exe failed verification. Inspect it manually or rerun with -Force to replace it from the fixed official HTTPS source.' }
    }
}

if (-not $PSCmdlet.ShouldProcess($destination, 'download and install the Authenticode-verified ngrok v3 Windows x64 agent')) { exit 0 }

$stagingParent = Join-Path $projectRoot '.tmp\ngrok-installer'
$stagingRoot = Join-Path $stagingParent ([Guid]::NewGuid().ToString('N'))
$archive = Join-Path $stagingRoot 'ngrok.zip'
$expanded = Join-Path $stagingRoot 'expanded'
$installTemporary = Join-Path $toolRoot ("ngrok.exe.$([Guid]::NewGuid().ToString('N')).tmp")
$backup = Join-Path $toolRoot ("ngrok.exe.$([Guid]::NewGuid().ToString('N')).bak")
$backupCreated = $false
$createdDestination = $false

try {
    New-Item -ItemType Directory -Force -Path $expanded | Out-Null
    Invoke-WebRequest -UseBasicParsing -Uri $downloadUri.AbsoluteUri -OutFile $archive
    Expand-Archive -LiteralPath $archive -DestinationPath $expanded -Force
    $candidate = Join-Path $expanded 'ngrok.exe'
    $version = Assert-NgrokBinary $candidate

    New-Item -ItemType Directory -Force -Path $toolRoot | Out-Null
    Copy-Item -LiteralPath $candidate -Destination $installTemporary
    if (Test-Path -LiteralPath $destination -PathType Leaf) {
        [IO.File]::Replace($installTemporary, $destination, $backup)
        $backupCreated = $true
    } else {
        Move-Item -LiteralPath $installTemporary -Destination $destination
        $createdDestination = $true
    }
    $installedVersion = Assert-NgrokBinary $destination
    if ($installedVersion -ne $version) { throw 'The installed ngrok binary did not match the verified candidate.' }
    Remove-Item -LiteralPath $backup -Force -ErrorAction SilentlyContinue
    $backupCreated = $false
    Write-Output "Installed verified ngrok agent: $installedVersion"
} catch {
    if ($backupCreated -and (Test-Path -LiteralPath $backup -PathType Leaf)) {
        Copy-Item -LiteralPath $backup -Destination $destination -Force
    } elseif ($createdDestination) {
        Remove-Item -LiteralPath $destination -Force -ErrorAction SilentlyContinue
    }
    throw
} finally {
    Remove-Item -LiteralPath $installTemporary -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $backup -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $stagingRoot -Recurse -Force -ErrorAction SilentlyContinue
}
