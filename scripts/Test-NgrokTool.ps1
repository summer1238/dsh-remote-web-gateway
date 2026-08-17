[CmdletBinding()]
param(
    [string]$Path,
    [switch]$PassThru,
    [switch]$Quiet
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($Path)) {
    $Path = Join-Path $projectRoot '.tools\ngrok\ngrok.exe'
}
$Path = [IO.Path]::GetFullPath($Path)

$result = [ordered]@{
    present = $false
    signatureValid = $false
    publisherValid = $false
    versionValid = $false
    trusted = $false
    version = $null
    reason = 'missing'
}

if (Test-Path -LiteralPath $Path -PathType Leaf) {
    $result.present = $true
    try {
        $signature = Get-AuthenticodeSignature -LiteralPath $Path
        $subject = [string]$signature.SignerCertificate.Subject
        $result.signatureValid = $signature.Status -eq [System.Management.Automation.SignatureStatus]::Valid
        if (-not $result.signatureValid) {
            $result.reason = 'invalid-signature'
        } else {
            $result.publisherValid = $subject -match '(?i)(^|,\s*)CN="?ngrok, Inc\."?(,|$)'
            if (-not $result.publisherValid) {
                $result.reason = 'unexpected-publisher'
            } else {
                $savedErrorActionPreference = $ErrorActionPreference
                $ErrorActionPreference = 'Continue'
                try {
                    $versionOutput = [string](& $Path version 2>&1)
                    $versionExitCode = $LASTEXITCODE
                } finally {
                    $ErrorActionPreference = $savedErrorActionPreference
                }
                if ($versionExitCode -eq 0 -and $versionOutput -match '^ngrok version (3\.[0-9]+\.[0-9]+)') {
                    $result.versionValid = $true
                    $result.trusted = $true
                    $result.version = $Matches[1]
                    $result.reason = 'trusted'
                } else {
                    $result.reason = 'unsupported-version'
                }
            }
        }
    } catch {
        $result.reason = 'verification-failed'
    }
}

$output = [pscustomobject]$result
if ($PassThru) {
    $output
} elseif (-not $Quiet) {
    $output
}
if (-not $result.trusted) { exit 1 }
