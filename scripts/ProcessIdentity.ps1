function Format-ProcessStartUtc {
    param([Parameter(Mandatory = $true)][System.Diagnostics.Process]$Process)
    return $Process.StartTime.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss.fffffff'Z'", [Globalization.CultureInfo]::InvariantCulture)
}

function Convert-RecordedProcessStartUtc {
    param([Parameter(Mandatory = $true)][string]$Value)
    if ($Value -match '(Z|[+-][0-9]{2}:[0-9]{2})$') {
        return [DateTimeOffset]::Parse(
            $Value,
            [Globalization.CultureInfo]::InvariantCulture,
            [Globalization.DateTimeStyles]::RoundtripKind
        ).UtcDateTime
    }
    $styles = [Globalization.DateTimeStyles]::AssumeUniversal -bor [Globalization.DateTimeStyles]::AdjustToUniversal
    return [DateTime]::Parse($Value, [Globalization.CultureInfo]::InvariantCulture, $styles)
}

function Test-RecordedProcessIdentity {
    param(
        [Parameter(Mandatory = $true)][System.Diagnostics.Process]$Process,
        [Parameter(Mandatory = $true)][string]$ExpectedName,
        [Parameter(Mandatory = $true)][string]$RecordedStartTimeUtc,
        [ValidateRange(0, 2000)][int]$ToleranceMilliseconds = 1000
    )
    if ($Process.ProcessName -ne $ExpectedName) { return $false }
    try {
        $recorded = Convert-RecordedProcessStartUtc $RecordedStartTimeUtc
        $difference = [Math]::Abs(($Process.StartTime.ToUniversalTime() - $recorded).TotalMilliseconds)
        return $difference -le $ToleranceMilliseconds
    } catch {
        return $false
    }
}
