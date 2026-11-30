#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string] $PostgresZip,
    [string] $ChromiumPath,
    [string] $ResultsDirectory,
    [switch] $PauseForManualScreenshots
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Assert-Exit([string] $Operation) {
    if ($LASTEXITCODE -ne 0) { throw "$Operation failed with exit $LASTEXITCODE." }
}

function New-FixtureSecret {
    return [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
}

function Get-FixturePort([int[]] $Excluded) {
    do {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
        $listener.Start()
        try { $port = $listener.LocalEndpoint.Port } finally { $listener.Stop() }
    } while ($port -in $Excluded)
    return $port
}

function Wait-Http([string] $Url, [Diagnostics.Process] $Process, [string] $Log) {
    $limit = [DateTime]::UtcNow.AddSeconds(60)
    while ([DateTime]::UtcNow -lt $limit -and !$Process.HasExited) {
        try {
            $result = Invoke-WebRequest -Uri $Url -TimeoutSec 3 -SkipHttpErrorCheck
            if ($result.StatusCode -eq 200) { return }
        } catch { }
        Start-Sleep -Milliseconds 400
    }
    throw "Server did not become ready at $Url. See $Log."
}

function Start-FixtureNode([string[]] $Arguments, [string] $Directory, [string] $Log) {
    $quoted = ($Arguments | ForEach-Object { '"' + $_ + '"' }) -join ' '
    $options = @{
        FilePath = $node
        WorkingDirectory = $Directory
        ArgumentList = $quoted
        WindowStyle = 'Hidden'
        PassThru = $true
        RedirectStandardOutput = "$Log.stdout.log"
        RedirectStandardError = "$Log.stderr.log"
    }
    return Start-Process @options
}

if (![Environment]::Is64BitOperatingSystem) { throw 'Use 64-bit Windows for this baseline.' }
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$web = Join-Path $root 'apps/web'
$node = (Get-Command node.exe).Source
$npm = (Get-Command npm.cmd).Source
$version = & $node -p 'process.versions.node'
Assert-Exit 'Node preflight'
if ([version] $version -lt [version] '24.0.0') { throw 'Node.js 24 or later is required.' }
$npmVersion = & $npm --version
Assert-Exit 'npm preflight'
if ($npmVersion -notmatch '^11\.') { throw 'Use npm 11 for the locked workspace dependencies.' }

foreach ($folder in @($root, $web, (Join-Path $root 'apps/api'))) {
    if (Get-ChildItem -LiteralPath $folder -Force -File | Where-Object { $_.Name -match '^\.env($|\.)' -and $_.Name -ne '.env.example' }) {
        throw "Use a clean disposable source copy. An environment file exists under $folder."
    }
}

$archive = (Resolve-Path -LiteralPath $PostgresZip).Path
$expectedHash = '520c8c6f19abb3b31fa83ec5e486e2f769eedd7593d94e60a7cda8a5bfb4df91'
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expectedHash) {
    throw 'PostgreSQL archive SHA-256 differs from the pinned EDB 17.12-2 x64 checksum.'
}

$fixtureId = [guid]::NewGuid().ToString('N')
$fixture = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) "ManavBaseline/$fixtureId"
New-Item -ItemType Directory -Path $fixture | Out-Null
$unpacked = Join-Path $fixture 'postgres-runtime'
Expand-Archive -LiteralPath $archive -DestinationPath $unpacked
$pgBinaries = @(Get-ChildItem -LiteralPath $unpacked -Recurse -File -Filter postgres.exe)
if ($pgBinaries.Count -ne 1) { throw 'Expected exactly one PostgreSQL executable in the verified archive.' }
$bin = $pgBinaries[0].Directory.FullName
foreach ($binary in (Get-ChildItem -LiteralPath $unpacked -Recurse -File | Where-Object { $_.Extension -in '.exe', '.dll' })) {
    $signature = Get-AuthenticodeSignature -LiteralPath $binary.FullName
    if ($signature.Status -notin @('Valid', 'NotSigned')) {
        throw "Signature verification did not pass for $($binary.Name) ($($signature.Status)). Stop before executing it."
    }
}

$cluster = Join-Path $fixture 'cluster'
$pgctl = Join-Path $bin 'pg_ctl.exe'
$api = $null
$frontend = $null
Push-Location -LiteralPath $root
try {
    $probePath = Join-Path $root ".manav-junction-$fixtureId"
    & $node -e 'const fs=require("node:fs");fs.symlinkSync(process.argv[2],process.argv[1],"junction");fs.unlinkSync(process.argv[1]);' $probePath $fixture
    Assert-Exit 'Workspace junction preflight'
    & $npm ping --registry=https://registry.npmjs.org/ --fetch-retries=0
    Assert-Exit 'npm registry preflight'
    & $npm ci --fetch-retries=0 --include=dev
    Assert-Exit 'npm ci'
    & $npm run build -w '@varchasv/domain'
    Assert-Exit 'Domain build'
    & $npm run build -w '@varchasv/db'
    Assert-Exit 'Database package build'

    $pgPort = Get-FixturePort @()
    $apiPort = Get-FixturePort @($pgPort)
    $webPort = Get-FixturePort @($pgPort, $apiPort)
    $ownerPassword = New-FixtureSecret
    $appPassword = New-FixtureSecret
    $demoPassword = New-FixtureSecret
    $demoEmail = "baseline-$($fixtureId.Substring(0, 12))@example.test"
    $passwordFile = Join-Path $fixture 'init-password.txt'
    try {
        Set-Content -LiteralPath $passwordFile -Value $ownerPassword -Encoding ascii -NoNewline
        & (Join-Path $bin 'initdb.exe') "--pgdata=$cluster" '--username=varchasv_owner' "--pwfile=$passwordFile" '--auth=scram-sha-256' '--encoding=UTF8' '--locale=C'
        Assert-Exit 'PostgreSQL initdb'
    } finally {
        if (Test-Path -LiteralPath $passwordFile) { Remove-Item -LiteralPath $passwordFile }
    }
    Add-Content -LiteralPath (Join-Path $cluster 'postgresql.conf') -Encoding ascii -Value @(
        "listen_addresses = '127.0.0.1'",
        "port = $pgPort",
        "shared_buffers = '32MB'",
        "work_mem = '2MB'",
        'max_connections = 12',
        'fsync = on',
        'full_page_writes = on',
        'synchronous_commit = on'
    )
    & $pgctl start -D $cluster -l (Join-Path $fixture 'postgres.log') -w -t 30
    Assert-Exit 'PostgreSQL start'

    $env:PGPASSWORD = $ownerPassword
    $psql = Join-Path $bin 'psql.exe'
    $psqlOptions = @('-X', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', "$pgPort", '-U', 'varchasv_owner')
    @"
CREATE ROLE varchasv_app LOGIN PASSWORD '$appPassword' NOSUPERUSER NOBYPASSRLS;
CREATE DATABASE varchasv;
GRANT CONNECT ON DATABASE varchasv TO varchasv_app;
"@ | & $psql @psqlOptions -d postgres
    Assert-Exit 'Fixture database and restricted role'
    & $psql @psqlOptions -d varchasv -c 'CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE EXTENSION IF NOT EXISTS pg_trgm;'
    Assert-Exit 'PostgreSQL extensions'

    $env:DATABASE_OWNER_URL = "postgres://varchasv_owner:$ownerPassword@127.0.0.1:$pgPort/varchasv"
    $env:DATABASE_URL = "postgres://varchasv_app:$appPassword@127.0.0.1:$pgPort/varchasv"
    $env:APP_DATABASE_URL = $env:DATABASE_URL
    $env:API_PORT = "$apiPort"
    $env:API_URL = "http://127.0.0.1:$apiPort"
    $env:WEB_ORIGIN = "http://127.0.0.1:$webPort"
    $env:DB_POOL_MAX = '4'
    $env:COOKIE_SECURE = 'false'
    $env:NODE_ENV = 'development'
    $env:NEXT_TELEMETRY_DISABLED = '1'
    $env:SECRETS_KEY = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    $env:LOCAL_MASTER_EMAIL = $demoEmail
    $env:LOCAL_MASTER_PASSWORD = $demoPassword
    $env:LOCAL_STAFF_EMAIL = "unused-$($fixtureId.Substring(0, 12))@example.test"
    $env:LOCAL_STAFF_PASSWORD = New-FixtureSecret
    $env:DEV_DEMO_PASSWORD = $demoPassword
    foreach ($external in @('SMTP_URL', 'ANTHROPIC_API_KEY', 'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID', 'CRON_SECRET')) {
        Remove-Item -LiteralPath "Env:$external" -ErrorAction SilentlyContinue
    }

    & $npm run db:migrate
    Assert-Exit 'Original database migrations'
    & $psql @psqlOptions -d varchasv -c 'ALTER TABLE sessions ADD COLUMN IF NOT EXISTS local_role varchar(10);'
    Assert-Exit 'Original local login fixture schema'
    Remove-Item Env:PGPASSWORD
    & $npm run demo:seed -- --email $demoEmail --business 'Manav Disposable Baseline' --years 0
    Assert-Exit 'Original demo seed'
    $env:NODE_ENV = 'production'
    & $npm run build -w '@varchasv/web'
    Assert-Exit 'Original web build'

    Remove-Item Env:NODE_ENV
    $tools = Join-Path $fixture 'browser-tools'
    & $npm install --prefix $tools --no-save --no-package-lock --fetch-retries=0 playwright-core@1.49.0
    Assert-Exit 'Playwright Core installation'
    $env:NODE_ENV = 'production'
    $env:PLAYWRIGHT_CORE_PATH = Join-Path $tools 'node_modules/playwright-core'
    if ($ChromiumPath) { $env:BASELINE_CHROMIUM_PATH = (Resolve-Path -LiteralPath $ChromiumPath).Path }
    else { Remove-Item Env:BASELINE_CHROMIUM_PATH -ErrorAction SilentlyContinue }

    $env:MANAV_BASELINE_FIXTURE = '1'
    $apiLog = Join-Path $fixture 'api'
    $webLog = Join-Path $fixture 'web'
    $apiScript = Join-Path $PSScriptRoot 'start-baseline-api.mts'
    $api = Start-FixtureNode @('--import', 'tsx', $apiScript) $root $apiLog
    Wait-Http "$env:API_URL/health" $api "$apiLog.stderr.log"
    Push-Location -LiteralPath $web
    try {
        $next = & $node -p 'require.resolve("next/dist/bin/next")'
        Assert-Exit 'Next.js entry point'
    } finally { Pop-Location }
    $frontend = Start-FixtureNode @($next, 'start', '-H', '127.0.0.1', '-p', "$webPort") $web $webLog
    Wait-Http "$env:WEB_ORIGIN/login" $frontend "$webLog.stderr.log"

    $env:BASELINE_URL = $env:WEB_ORIGIN
    $env:BASELINE_LOGIN = $demoEmail
    $env:BASELINE_PASSWORD = $demoPassword
    $env:BASELINE_FIXTURE_CONFIRMED = 'yes'
    $env:BASELINE_OUTPUT = if ($ResultsDirectory) { $ResultsDirectory } else { Join-Path $fixture 'screenshots' }
    & $node (Join-Path $PSScriptRoot 'capture-web-baseline.cjs')
    Assert-Exit 'Chromium capture'
    Write-Host "Share only the synthetic screenshots and manifest from $env:BASELINE_OUTPUT."
    if ($PauseForManualScreenshots) {
        Write-Host "Fixture URL: $env:BASELINE_URL"
        Write-Host "Disposable login: $demoEmail / $demoPassword"
        [void] (Read-Host 'Press Enter when manual capture is complete')
    }
} finally {
    foreach ($process in @($frontend, $api)) {
        if ($null -ne $process -and !$process.HasExited) {
            Stop-Process -InputObject $process -ErrorAction SilentlyContinue
            [void] $process.WaitForExit(5000)
        }
    }
    if (Test-Path -LiteralPath (Join-Path $cluster 'postmaster.pid')) {
        & $pgctl stop -D $cluster -m fast -w -t 30
        if ($LASTEXITCODE -ne 0) { Write-Warning "Verify PostgreSQL stopped for this fixture: $cluster" }
    }
    Remove-Item Env:PGPASSWORD,Env:BASELINE_PASSWORD,Env:LOCAL_MASTER_PASSWORD,Env:LOCAL_STAFF_PASSWORD,Env:DEV_DEMO_PASSWORD -ErrorAction SilentlyContinue
    Pop-Location
    Write-Host "Disposable fixture and local logs: $fixture"
}
