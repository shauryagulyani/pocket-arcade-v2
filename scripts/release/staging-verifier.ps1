# The only destination is the confirmed staging project. Use a disposable named player.
[CmdletBinding()]
param([string]$TestTape = (Join-Path $PSScriptRoot 'staging-pinewood-controls.json'))

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$stagingProject = 'eseofjpomgndumaeeugk'
$stagingHost = "https://$stagingProject.supabase.co"
$tape = Get-Content -LiteralPath $TestTape -Raw | ConvertFrom-Json
if ($tape.track -ne 'pinewood' -or $tape.bike -ne 'downhill' -or $tape.score -ne 59975) {
    throw 'Use the Pinewood staging replay fixture from the backup kit.'
}

$publicKey = (Read-Host 'Staging publishable or legacy anon key (public)').Trim()
if ($publicKey -notmatch '^sb_publishable_[a-zA-Z0-9_-]+$') {
    try {
        $parts = $publicKey.Split('.')
        if ($parts.Count -ne 3) { throw 'wrong token format' }
        $encoded = $parts[1].Replace('-','+').Replace('_','/')
        $encoded += '=' * ((4 - $encoded.Length % 4) % 4)
        $claims = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded)) | ConvertFrom-Json
        if ($claims.role -ne 'anon' -or $claims.ref -ne $stagingProject) { throw 'wrong role or project' }
    } catch { throw 'Use the staging project publishable key or its legacy anon key.' }
}
$email = Read-Host 'Disposable staging account email with an arcade username'
$password = Read-Host 'Staging account password' -AsSecureString

function Invoke-StagingPost {
    param(
        [string]$Path, [string]$Step, [hashtable]$Body, [string]$Bearer,
        [int[]]$AllowedRejection = @()
    )
    $headers = @{apikey=$publicKey}
    if ($Bearer) { $headers.Authorization = "Bearer $Bearer" }
    $request = @{
        UseBasicParsing=$true; Method='Post'; Uri="$stagingHost$Path"; Headers=$headers
        ContentType='application/json'; Body=($Body | ConvertTo-Json -Depth 20 -Compress)
        TimeoutSec=25; MaximumRedirection=0
    }
    try {
        return Invoke-RestMethod @request
    } catch {
        $http = if ($_.Exception.PSObject.Properties['Response']) { $_.Exception.Response } else { $null }
        if ($http -and [int]$http.StatusCode -in $AllowedRejection) { return [int]$http.StatusCode }
        $status = if ($http) { "HTTP $([int]$http.StatusCode)" } else { 'connection failed' }
        throw "$Step failed ($status). Confirm staging access and account configuration."
    }
}

$originalProtocols = [Net.ServicePointManager]::SecurityProtocol
[Net.ServicePointManager]::SecurityProtocol = $originalProtocols -bor [Net.SecurityProtocolType]::Tls12
$session = $null
$refreshed = $null
$access = $null
try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($password)
    try {
        $login = @{
            email=$email
            password=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
        }
        $session = Invoke-StagingPost -Path '/auth/v1/token?grant_type=password' -Step 'Staging sign-in' -Body $login
    } finally {
        if (Get-Variable login -ErrorAction SilentlyContinue) { $login.Clear() }
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        $password.Dispose()
    }
    $access = $session.access_token
    if (!$access -or !$session.refresh_token) { throw 'Staging sign-in returned no usable session.' }
    $refresh = @{refresh_token=$session.refresh_token}
    $refreshed = Invoke-StagingPost -Path '/auth/v1/token?grant_type=refresh_token' -Step 'Staging refresh' -Body $refresh
    $refresh.Clear()
    if (!$refreshed.access_token) { throw 'Staging session refresh returned no usable token.' }
    $access = $refreshed.access_token

    $issue = @{action='issue';course=$tape.track;bike_id=$tape.bike}
    $trial = Invoke-StagingPost -Path '/rest/v1/rpc/arcade_v82_mtb' -Step 'Race ticket' -Bearer $access -Body $issue
    if ($trial.version -ne 2 -or $trial.id -notmatch '^[0-9a-fA-F-]{36}$') { throw 'Unexpected staging race ticket.' }

    $submission = @{ticket=$trial.id;controls=$tape.controls}
    $unsigned = Invoke-StagingPost -Path '/functions/v1/verify-mtb' -Step 'Unsigned verifier check' -Body $submission -AllowedRejection @(401,403)
    if ($unsigned -notin @(401,403)) { throw 'The unsigned request was not rejected.' }

    Write-Host 'Auth and refresh passed. Waiting out the replay duration before signed submission.'
    Start-Sleep -Seconds ([int][Math]::Ceiling($tape.score/1000) + 2)
    $first = Invoke-StagingPost -Path '/functions/v1/verify-mtb' -Step 'Signed staging verifier' -Bearer $access -Body $submission
    $duplicate = Invoke-StagingPost -Path '/functions/v1/verify-mtb' -Step 'Same-ticket retry' -Bearer $access -Body $submission
    if ($first.score -ne $tape.score -or $duplicate.score -ne $first.score) {
        throw 'Unexpected score or inconsistent same-ticket response.'
    }
    $read = @{action='ghost';reference=$trial.id}
    $ghost = Invoke-StagingPost -Path '/rest/v1/rpc/arcade_v82_mtb' -Step 'Read verified staging replay' -Bearer $access -Body $read
    if ($ghost.recording.version -ne 2 -or $ghost.track -ne $tape.track -or $ghost.bike -ne $tape.bike) {
        throw 'The signed result did not expose the expected replay. Use a fresh disposable account.'
    }
    Write-Host 'PASS: staging sign-in, refresh, unsigned rejection, signed finish, same-ticket retry and replay read.'
} finally {
    if ($access) {
        try {
            $null = Invoke-StagingPost -Path '/auth/v1/logout?scope=local' -Step 'Staging sign-out' -Bearer $access -Body @{}
        } catch { Write-Warning 'Local-scope staging sign-out could not be confirmed.' }
    }
    $session = $null
    $refreshed = $null
    $access = $null
    [Net.ServicePointManager]::SecurityProtocol = $originalProtocols
}
