# Optional on the new PC. Recreate historical branches without moving HEAD or updating any existing ref.
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$history = [ordered]@{
    'release/pocket-arcade-v8.2' = 'dd831bf3cb4d1939b33dd258523979da6ec383e3'
    'development/pocket-arcade-v8.3' = 'b119457914ba64953ef7af3860fdb32072c5ec9d'
    'development/pocket-arcade-v8.4' = 'f9d8fa383f04670a0ba7b9b2c0a2a30f9dbe9f37'
    'release/pocket-arcade-v8.4' = 'ee656a59419b06c6a19de7af2650d76ffb65892a'
}
foreach ($sha in $history.Values) {
    git -C $repo merge-base --is-ancestor $sha HEAD
    if ($LASTEXITCODE -ne 0) { throw "Missing history at $sha. Use a full clone of the transfer branch." }
}
foreach ($name in $history.Keys) {
    $sha = $history[$name]
    $current = git -C $repo for-each-ref --format="%(objectname)" "refs/heads/$name"
    if ($LASTEXITCODE -ne 0) { throw "Could not read branch $name." }
    if ($current) {
        if ($current -ne $sha) { Write-Warning "Kept $name at $current. Original checkpoint is $sha." }
        else { Write-Host "Already present: $name" }
        continue
    }
    git -C $repo branch --no-track $name $sha
    if ($LASTEXITCODE -ne 0) { throw "Could not create $name." }
    Write-Host "Restored $name at $sha"
}
