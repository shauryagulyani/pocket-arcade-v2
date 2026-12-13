# Windows companion to backup.sh. The only production operation is a read-only pg_dump.
[CmdletBinding()]
param(
    [string]$PgBin,
    [string]$SevenZip,
    [string]$BackupRoot = (Join-Path $env:LOCALAPPDATA 'Pocket Arcade Backups'),
    [string]$DatabaseHost,
    [string]$RootCertificate
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$project = 'ijcnxubuwmfhtdnfiroz'
$expectedDirectHost = "db.$project.supabase.co"

function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$([IO.Path]::GetFileName($Program)) exited with code $LASTEXITCODE."
    }
}

function Find-PgBin {
    if ($PgBin) { return (Get-Item -LiteralPath $PgBin).FullName }
    $tool = Get-Command pg_dump.exe -ErrorAction SilentlyContinue
    if ($tool) { return (Split-Path -Parent $tool.Source) }
    $install = Join-Path $env:ProgramFiles 'PostgreSQL'
    if (Test-Path -LiteralPath $install) {
        $candidate = Get-ChildItem -LiteralPath $install -Directory |
            Where-Object { $_.Name -match '^\d+$' -and [int]$_.Name -ge 17 } |
            Sort-Object { [int]$_.Name } -Descending |
            Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin\pg_dump.exe') } |
            Select-Object -First 1
        if ($candidate) { return (Join-Path $candidate.FullName 'bin') }
    }
    throw 'Install the free PostgreSQL 17 or newer Windows command-line tools, or supply -PgBin.'
}

function Find-Archiver {
    if ($SevenZip) { return (Get-Item -LiteralPath $SevenZip).FullName }
    $tool = Get-Command 7z.exe -ErrorAction SilentlyContinue
    if ($tool) { return $tool.Source }
    $installed = Join-Path $env:ProgramFiles '7-Zip\7z.exe'
    if (Test-Path -LiteralPath $installed) { return $installed }
    throw 'Install free 7-Zip, or supply -SevenZip with the path to 7z.exe.'
}

function Protect-Folder {
    param([string]$Path)
    New-Item -ItemType Directory -Path $Path | Out-Null
    $person = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $security = New-Object Security.AccessControl.DirectorySecurity
    $security.SetAccessRuleProtection($true, $false)
    $security.SetOwner($person)
    $rule = New-Object Security.AccessControl.FileSystemAccessRule(
        $person, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
    $security.AddAccessRule($rule)
    Set-Acl -LiteralPath $Path -AclObject $security
}

function Get-LoopbackPort {
    $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0)
    try {
        $listener.Start()
        return $listener.LocalEndpoint.Port
    } finally {
        $listener.Stop()
    }
}

$bin = Find-PgBin
$archiver = Find-Archiver
$pg = @{}
foreach ($name in 'pg_dump','pg_restore','initdb','pg_ctl','psql') {
    $pg[$name] = (Get-Item -LiteralPath (Join-Path $bin "$name.exe")).FullName
}
$version = (& $pg.pg_dump --version)
if ($LASTEXITCODE -ne 0 -or $version -notmatch 'PostgreSQL\)\s+(\d+)' -or [int]$Matches[1] -lt 17) {
    throw 'This production database requires PostgreSQL client tools version 17 or newer.'
}

$fullRoot = [IO.Path]::GetFullPath($BackupRoot)
for ($folder = [IO.DirectoryInfo]$fullRoot; $folder; $folder = $folder.Parent) {
    $gitEntry = Join-Path $folder.FullName '.git'
    if ((Test-Path -LiteralPath $gitEntry -PathType Leaf) -or
        (Test-Path -LiteralPath (Join-Path $gitEntry 'HEAD') -PathType Leaf)) {
        throw 'Select a private backup directory outside the Git repository.'
    }
}
if (!$DatabaseHost) {
    $DatabaseHost = Read-Host 'Production Connect panel: Session pooler or direct hostname ONLY'
}
$DatabaseHost = $DatabaseHost.Trim().ToLowerInvariant()
if ($DatabaseHost -eq $expectedDirectHost) {
    $databaseUser = 'postgres'
} elseif ($DatabaseHost -match '^[a-z0-9-]+\.pooler\.supabase\.com$') {
    $databaseUser = "postgres.$project"
} else {
    throw 'Use the exact production direct host or the Session pooler hostname from Supabase. Do not paste a URL or password.'
}
if (!$RootCertificate) {
    $RootCertificate = Read-Host 'Path to the Supabase Postgres CA certificate downloaded from the production dashboard'
}
$RootCertificate = (Get-Item -LiteralPath $RootCertificate.Trim().Trim('"')).FullName

New-Item -ItemType Directory -Path $fullRoot -Force | Out-Null
$utc = [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmssZ')
$run = Join-Path $fullRoot ("production-$utc-" + [Guid]::NewGuid().ToString('N').Substring(0,6))
Protect-Folder $run
$work = Join-Path $run 'temporary'
$null = New-Item -ItemType Directory -Path $work
$dump = Join-Path $work 'database.dump'
$inventory = Join-Path $work 'archive.list'
$unverified = Join-Path $run 'production-unverified.7z'
$verified = Join-Path $run 'production-verified.7z'
$cluster = Join-Path $work 'restore-cluster'
$running = $false
$environment = @{}
$libpqSettings = 'PGHOST','PGHOSTADDR','PGPORT','PGDATABASE','PGUSER','PGPASSWORD','PGPASSFILE',
    'PGSERVICE','PGSERVICEFILE','PGOPTIONS','PGSSLMODE','PGSSLROOTCERT','PGSSLCERT','PGSSLKEY',
    'PGSSLCRL','PGSSLCRLDIR','PGSSLSNI','PGSSLNEGOTIATION','PGGSSENCMODE','PGCHANNELBINDING',
    'PGREQUIREAUTH','PGTARGETSESSIONATTRS','PGCLIENTENCODING','PGCONNECT_TIMEOUT'
$requiredTables = @(
    'auth.users', 'auth.identities',
    'public.arcade_profiles', 'public.arcade_gifts', 'public.arcade_ranks',
    'arcade_private.v8_wallets', 'arcade_private.v8_wallet_entries',
    'arcade_private.v7_rewards', 'arcade_private.friendships',
    'arcade_private.v7_saves', 'arcade_private.v81_staff_roles',
    'arcade_private.v8_season_claims', 'arcade_private.v8_season_equipped'
)

try {
    foreach ($name in $libpqSettings) {
        $environment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
        Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue
    }
    $env:PGSSLMODE = 'verify-full'
    $env:PGSSLROOTCERT = $RootCertificate
    $env:PGGSSENCMODE = 'disable'
    $env:PGCONNECT_TIMEOUT = '15'

    Write-Host "Read-only export from Supabase production $project."
    Write-Host 'Enter your database password at the native PostgreSQL prompt. It will not be echoed.'
    Invoke-Checked $pg.pg_dump @(
        "--host=$DatabaseHost", '--port=5432', "--username=$databaseUser", '--dbname=postgres',
        '--password', '--serializable-deferrable', '--format=custom', "--file=$dump",
        '--schema=public', '--schema=arcade_private', '--schema=auth', '--schema=supabase_migrations'
    )
    Invoke-Checked $pg.pg_restore @('--list', "--file=$inventory", $dump)
    $tableOfContents = Get-Content -Raw -LiteralPath $inventory
    foreach ($table in $requiredTables) {
        $schema, $relation = $table.Split('.')
        $entry = [regex]::Escape("TABLE DATA $schema $relation") + '\s'
        if ($tableOfContents -notmatch $entry) { throw "Missing table data in the dump: $table" }
    }
    $checksums = foreach ($filename in 'database.dump', 'archive.list') {
        $value = (Get-FileHash -LiteralPath (Join-Path $work $filename) -Algorithm SHA256).Hash.ToLowerInvariant()
        "$value  $filename"
    }
    $checksums | Set-Content -LiteralPath (Join-Path $work 'SHA256SUMS') -Encoding ASCII

    Write-Host 'Choose a strong backup passphrase when 7-Zip prompts. Keep it separately from the backup.'
    Push-Location -LiteralPath $work
    try {
        Invoke-Checked $archiver @('a','-t7z','-mhe=on','-p',$unverified,'database.dump','archive.list','SHA256SUMS')
    } finally { Pop-Location }

    # Extract the actual encrypted package for the restore and compare it to the initial archive.
    $restoredFiles = Join-Path $work 'from-encrypted-backup'
    Write-Host 'Re-enter the backup passphrase to verify the encrypted package.'
    Invoke-Checked $archiver @('x','-y',"-o$restoredFiles",$unverified)
    foreach ($line in $checksums) {
        $expected, $filename = $line.Split([char[]]@(' '), [StringSplitOptions]::RemoveEmptyEntries)
        $actual = (Get-FileHash -LiteralPath (Join-Path $restoredFiles $filename) -Algorithm SHA256).Hash
        if ($actual -ne $expected) { throw "SHA-256 did not match for $filename." }
    }

    # Switch to a fresh loopback-only PostgreSQL instance with a random independent password.
    Remove-Item Env:PGSSLROOTCERT -ErrorAction SilentlyContinue
    $env:PGSSLMODE = 'disable'
    $env:PGCONNECT_TIMEOUT = '5'
    $secret = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($secret) } finally { $rng.Dispose() }
    $env:PGPASSWORD = ([BitConverter]::ToString($secret)).Replace('-', '')
    [Array]::Clear($secret, 0, $secret.Length)
    $passwordFile = Join-Path $work 'local-verifier-password'
    try {
        $env:PGPASSWORD | Set-Content -LiteralPath $passwordFile -Encoding ASCII
        Invoke-Checked $pg.initdb @(
            '-D',$cluster,'--username=arcade_restore','--auth=scram-sha-256',"--pwfile=$passwordFile",
            '--no-locale','--encoding=UTF8','--no-instructions'
        )
    } finally {
        Remove-Item -LiteralPath $passwordFile -Force -ErrorAction SilentlyContinue
    }

    $port = Get-LoopbackPort
    $pgLog = Join-Path $work 'restore-server.log'
    Invoke-Checked $pg.pg_ctl @('-D',$cluster,'-l',$pgLog,'-o',"-h 127.0.0.1 -p $port",'-w','start')
    $running = $true
    $localhost = @('--host=127.0.0.1',"--port=$port",'--username=arcade_restore','--no-password')
    $serverDataDirectory = & $pg.psql @localhost -X -qAt -v ON_ERROR_STOP=1 --dbname=postgres -c 'show data_directory'
    if ($LASTEXITCODE -ne 0 -or [IO.Path]::GetFullPath($serverDataDirectory) -ne $cluster) {
        throw 'The verification server did not identify the newly initialized local directory.'
    }
    Invoke-Checked $pg.psql ($localhost + @(
        '-X','-v','ON_ERROR_STOP=1','--dbname=postgres','-c','create database arcade_restore_check'
    ))
    $bootstrap = @'
create schema extensions;
create extension pgcrypto with schema extensions;
create extension "uuid-ossp" with schema extensions;
create extension pg_stat_statements with schema extensions;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create role authenticator nologin;
create role postgres nologin;
create role dashboard_user nologin;
create role supabase_admin nologin;
create role supabase_auth_admin nologin;
create role supabase_storage_admin nologin;
create role supabase_read_only_user nologin;
'@
    $bootstrapFile = Join-Path $work 'restore-bootstrap.sql'
    $bootstrap | Set-Content -LiteralPath $bootstrapFile -Encoding ASCII
    Invoke-Checked $pg.psql ($localhost + @(
        '-X','-v','ON_ERROR_STOP=1','--dbname=arcade_restore_check',"--file=$bootstrapFile"
    ))
    # initdb already supplied public. Exclude only its CREATE SCHEMA entry
    # from this rehearsal. Keep the original inventory and archive intact.
    $restoreList = Join-Path $work 'restore.list'
    $lines = [IO.File]::ReadAllLines((Join-Path $restoredFiles 'archive.list'))
    $entries = @($lines -notmatch '^\d+;\s+\d+\s+\d+\s+SCHEMA - public\s')
    [IO.File]::WriteAllLines($restoreList, [string[]]$entries)
    Write-Host 'Restoring the verified archive into the isolated local PostgreSQL instance.'
    Invoke-Checked $pg.pg_restore ($localhost + @(
        '--dbname=arcade_restore_check','--no-owner','--no-privileges','--exit-on-error',
        '--single-transaction',"--use-list=$restoreList",(Join-Path $restoredFiles 'database.dump')
    ))
    $probes = foreach ($table in $requiredTables) { "select '$table',count(*) from $table" }
    $probeSql = 'begin read only; ' + ($probes -join ' union all ') + '; rollback;'
    $localCounts = & $pg.psql @localhost -X -qAt -v ON_ERROR_STOP=1 --dbname=arcade_restore_check -c $probeSql
    if ($LASTEXITCODE -ne 0 -or @($localCounts).Count -ne $requiredTables.Count) {
        throw 'The isolated restore did not return all required table counts.'
    }
    Move-Item -LiteralPath $unverified -Destination $verified
    $finalHash = (Get-FileHash -LiteralPath $verified -Algorithm SHA256).Hash
    $receipt = @(
        'PASS: encrypted package extracted, member hashes matched, isolated restore completed.',
        "Production project: $project",
        "Backup started UTC: $utc",
        "Encrypted archive SHA-256: $finalHash",
        'Schemas: public, arcade_private, auth, supabase_migrations.',
        'Verification used standalone PostgreSQL with placeholder roles and omitted applying archived ACLs.',
        'Restored row counts (no row contents):'
    ) + $localCounts
    $receipt | Set-Content -LiteralPath (Join-Path $run 'verification.txt') -Encoding ASCII
    Write-Host "PASS. Encrypted backup and verification receipt: $run"
} finally {
    if ($running) {
        & $pg.pg_ctl -D $cluster -w -m fast stop
        if ($LASTEXITCODE -ne 0) {
            Write-Warning 'The temporary PostgreSQL server did not stop. Keep this folder private until you stop that server.'
        } else { $running = $false }
    }
    foreach ($name in $environment.Keys) {
        if ($null -eq $environment[$name]) {
            Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue
        } else {
            [Environment]::SetEnvironmentVariable($name, $environment[$name], 'Process')
        }
    }
    if (!$running -and (Test-Path -LiteralPath $work)) {
        Remove-Item -LiteralPath $work -Recurse -Force
    }
}
