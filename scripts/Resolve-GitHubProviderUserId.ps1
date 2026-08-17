[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Username,

    [switch]$PassThru,
    [switch]$AsJson
)

$ErrorActionPreference = 'Stop'
$Username = $Username.Trim()
if ($Username -notmatch '^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$' -or $Username.EndsWith('-') -or $Username.Contains('--')) {
    throw 'GitHub username must be 1-39 letters, digits, or single hyphens, and cannot begin or end with a hyphen.'
}

try {
    $profile = Invoke-RestMethod `
        -Uri "https://api.github.com/users/$Username" `
        -Headers @{ Accept = 'application/vnd.github+json'; 'User-Agent' = 'dsh-remote-web-gateway-setup'; 'X-GitHub-Api-Version' = '2026-03-10' } `
        -TimeoutSec 10
} catch {
    throw 'GitHub account lookup failed. Check the username, network, or GitHub API rate limit; no identity setting was changed.'
}

$resolvedLogin = [string]$profile.login
$rawId = [string]$profile.id
$parsedId = 0L
if ([string]::IsNullOrWhiteSpace($resolvedLogin) `
    -or -not $resolvedLogin.Equals($Username, [StringComparison]::OrdinalIgnoreCase) `
    -or -not [Int64]::TryParse($rawId, [ref]$parsedId) `
    -or $parsedId -le 0) {
    throw 'GitHub returned an unexpected account record. No identity setting was changed.'
}

$result = [ordered]@{
    login = $resolvedLogin
    providerUserId = [string]$parsedId
}

if ($PassThru) {
    [pscustomobject]$result
} elseif ($AsJson) {
    $result | ConvertTo-Json -Compress
} else {
    [pscustomobject]$result | Format-List
}
