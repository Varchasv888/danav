#Requires -Version 7.2
[CmdletBinding()]
param(
    [switch] $SkipScreenshots,
    [switch] $VerifyInstalledPackages,
    [switch] $PreflightOnly,
    [string] $RustToolchainDirectory
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
Set-StrictMode -Version Latest

$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$desktop = Join-Path $root 'desktop'
$results = Join-Path $root 'dist/results'
$summary = Join-Path $results 'summary.txt'
$stage = Join-Path $desktop '.windows-stage'
$runtime = Join-Path $stage 'standalone'
$step = 'prerequisites'
$log = Join-Path $results 'build.log'

function Run-Step([string] $Name, [string] $Exe, [string[]] $Arguments) {
    $script:step = $Name
    Write-Host "== $Name =="
    $script:firstError = $null
    & $Exe @Arguments 2>&1 | ForEach-Object {
        $line = $_.ToString()
        if (!$script:firstError -and $line -match '(?i)\b(error|failure|fatal|exception)\b') {
            $script:firstError = $line
        }
        Add-Content -LiteralPath $log -Value $line
        Write-Output $line
    } | Out-Host
    if ($LASTEXITCODE -ne 0) {
        $detail = if ($script:firstError) { $script:firstError } else { "Exit $LASTEXITCODE. See $log." }
        throw "$Name failed. $detail"
    }
}

function Require-Command([string] $Name, [string] $Fix) {
    $command = Get-Command $Name -ErrorAction SilentlyContinue
    if (!$command) { throw "$Name is missing. $Fix" }
    return $command.Source
}

function Assert-WindowsBuildVolume([string] $Checkout) {
    $pathRoot = [IO.Path]::GetPathRoot($Checkout)
    if ($pathRoot.StartsWith('\\')) {
        throw "The checkout is on a network share ($pathRoot). Copy or clone it to a local NTFS folder such as C:\src\manav, then rerun this script there."
    }
    try {
        $drive = [IO.DriveInfo]::new($pathRoot)
        $format = $drive.DriveFormat
        $isNetwork = $drive.DriveType -eq [IO.DriveType]::Network
    } catch {
        # Some managed hosts deny volume metadata. The live junction check will still run.
        return
    }
    if ($isNetwork -or $format -ne 'NTFS') {
        throw "The checkout volume $pathRoot reports $format ($($drive.DriveType)). Copy or clone the checkout to a local NTFS folder such as C:\src\manav, then rerun this script there."
    }
}

function Assert-WorkspaceJunction([string] $NodeExecutable, [string] $Checkout) {
    $probeScript = @'
const fs = require("node:fs");
const path = require("node:path");
let directory, target, junction, linked = false;
try {
    directory = fs.mkdtempSync(path.join(process.argv[2], ".manav-junction-"));
    target = path.join(directory, "target");
    junction = path.join(directory, "link");
    fs.mkdirSync(target);
    fs.symlinkSync(target, junction, "junction");
    linked = true;
} catch (error) {
    process.stdout.write(String(error.code || "UNKNOWN"));
    process.exitCode = 1;
} finally {
    try {
        if (linked) fs.unlinkSync(junction);
        if (target && fs.existsSync(target)) fs.rmdirSync(target);
        if (directory) fs.rmdirSync(directory);
    } catch (error) {
        if (!process.exitCode) {
            process.stdout.write("CLEANUP_" + (error.code || "UNKNOWN"));
            process.exitCode = 1;
        }
    }
}
'@
    $output = $probeScript | & $NodeExecutable - $Checkout 2>&1
    if ($LASTEXITCODE -eq 0) { return }
    $code = ($output | Out-String).Trim()
    if ($code -notmatch '^[A-Z][A-Z0-9_]*$') { $code = 'UNKNOWN' }

    $regularShell = 'Open Windows Terminal or PowerShell 7 directly, outside the managed session, then rerun the script from a writable local NTFS checkout.'
    if ($code -in 'EPERM', 'EACCES' -and $env:CODEX_WINDOWS_SANDBOX_PACKAGE_FAMILY) {
        throw "Windows blocked workspace junction creation ($code) in the managed session. $regularShell"
    }
    if ($code -in 'EPERM', 'EACCES') {
        $devMode = Get-ItemPropertyValue -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock' `
            -Name 'AllowDevelopmentWithoutDevLicense' -ErrorAction SilentlyContinue
        if ($devMode -ne 1) {
            throw "Windows blocked workspace junction creation ($code). In a regular PowerShell terminal run Start-Process ms-settings:developers, enable Developer Mode if your policy permits it, open a fresh terminal, and rerun this script. If the setting is managed, use the GitHub Actions Windows workflow."
        }
        throw "Windows blocked workspace junction creation ($code) with Developer Mode enabled. $regularShell If the regular terminal still gets access denied, use the GitHub Actions Windows workflow."
    }
    throw "Workspace junction check failed ($code). $regularShell"
}

function Verify-Download([string] $Url, [string] $Sha256, [string] $Destination) {
    if (!(Test-Path -LiteralPath $Destination)) {
        $pending = "$Destination.part"
        Invoke-WebRequest -Uri $Url -OutFile $pending
        if ((Get-FileHash -LiteralPath $pending -Algorithm SHA256).Hash -ne $Sha256) {
            throw "Checksum mismatch for $Url. No binary was executed."
        }
        Move-Item -LiteralPath $pending -Destination $Destination -Force
    }
    if ((Get-FileHash -LiteralPath $Destination -Algorithm SHA256).Hash -ne $Sha256) {
        throw "Cached archive checksum mismatch. Remove the exact cache file $Destination and run again."
    }
}

function Verify-Authenticode([string] $Path) {
    $signature = Get-AuthenticodeSignature -LiteralPath $Path
    if ($signature.Status -eq 'Valid') { return }
    throw "Authenticode verification failed on $Path ($($signature.Status))."
}

function Copy-Tree([string] $Source, [string] $Destination) {
    if (!(Test-Path -LiteralPath $Source -PathType Container)) { throw "Missing build output: $Source" }
    [void](New-Item -ItemType Directory -Force -Path $Destination)
    Get-ChildItem -LiteralPath $Source -Force | Copy-Item -Destination $Destination -Recurse -Force
}

Push-Location -LiteralPath $root
try {
    if (!$IsWindows -or ![Environment]::Is64BitOperatingSystem) { throw 'Build on an x64 Windows machine.' }
    Assert-WindowsBuildVolume $root
    [void](New-Item -Path $results -ItemType Directory -Force)
    Set-Content -LiteralPath $log -Value 'Manav Windows build'
    Set-Content -LiteralPath $summary -Value 'Manav Windows build in progress'
    $node = Require-Command 'node.exe' 'Install x64 Node 24 LTS from https://nodejs.org/.'
    if ((& $node -p 'process.versions.node.split(".")[0]+":"+process.arch') -ne '24:x64') {
        throw 'Use x64 Node 24 LTS for this build.'
    }
    Assert-WorkspaceJunction $node $root
    if ($RustToolchainDirectory) {
        $toolchain = (Resolve-Path -LiteralPath $RustToolchainDirectory).Path
        $cargoHome = Join-Path $toolchain 'cargo'
        $rustupHome = Join-Path $toolchain 'rustup'
        $toolBin = Join-Path $cargoHome 'bin'
        if (!(Test-Path -LiteralPath (Join-Path $toolBin 'rustup.exe') -PathType Leaf) -or
            !(Test-Path -LiteralPath $rustupHome -PathType Container)) {
            throw 'The portable Rust directory must contain cargo/bin/rustup.exe and a rustup directory.'
        }
        $env:CARGO_HOME = $cargoHome
        $env:RUSTUP_HOME = $rustupHome
        $env:Path = $toolBin + [IO.Path]::PathSeparator + $env:Path
    }
    $npm = Require-Command 'npm.cmd' 'Install npm with Node 24 LTS.'
    $git = Require-Command 'git.exe' 'Install Git for Windows and reopen PowerShell.'
    $rustup = Require-Command 'rustup.exe' 'Install rustup from https://rustup.rs/ and reopen PowerShell.'
    $cargo = Require-Command 'cargo.exe' 'Install the stable MSVC Rust toolchain: rustup default stable-x86_64-pc-windows-msvc.'
    $targets = @(& $rustup target list --installed)
    foreach ($target in @('x86_64-pc-windows-msvc', 'i686-pc-windows-msvc')) {
        if ($targets -notcontains $target) { throw "Install $target with rustup target add $target." }
    }
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
    if (!(Test-Path -LiteralPath $vswhere) -or
        !(& $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath)) {
        throw 'Install Visual Studio Build Tools, then select Desktop development with C++, MSVC x86/x64 and the Windows SDK.'
    }
    $webViewInstalled = @(Get-ChildItem -LiteralPath @(
        (Join-Path ${env:ProgramFiles(x86)} 'Microsoft/EdgeWebView/Application'),
        (Join-Path $env:LOCALAPPDATA 'Microsoft/EdgeWebView/Application')
    ) -ErrorAction SilentlyContinue | Where-Object { $_.PSIsContainer }).Count -gt 0
    if (!$webViewInstalled) { throw 'Install Evergreen WebView2 Runtime from https://developer.microsoft.com/microsoft-edge/webview2/.' }

    if ($PreflightOnly) {
        $message = 'Windows build prerequisites passed.'
        Set-Content -LiteralPath $summary -Value $message
        Write-Output $message
        return
    }

    [void](New-Item -ItemType Directory -Force -Path $stage)

    $env:NEXT_TELEMETRY_DISABLED = '1'
    Run-Step 'npm dependency install' $npm @('ci','--include=dev','--fetch-retries=0')
    Run-Step 'POS allocation invariants' $node @('--test','scripts/test-pos-allocation.mjs')
    Run-Step 'Domain tests' $npm @('run','test','-w','@varchasv/domain')
    Run-Step 'Domain compile' $npm @('run','build','-w','@varchasv/domain')
    Run-Step 'Database compile' $npm @('run','build','-w','@varchasv/db')
    Run-Step 'API typecheck' $npm @('run','typecheck','-w','@varchasv/api')
    $env:MANAV_DESKTOP_BUILD = '1'
    $env:API_URL = 'http://127.0.0.1:4100'
    Run-Step 'Next SSR standalone build' $npm @('run','build','-w','@varchasv/web')
    Remove-Item Env:MANAV_DESKTOP_BUILD, Env:API_URL -ErrorAction SilentlyContinue

    $step = 'verify and stage vendor runtime'
    $archives = Join-Path $stage 'downloads'
    [void](New-Item -ItemType Directory -Force -Path $archives, $runtime)
    $postgres = Join-Path $archives 'postgresql-17.12-2-windows-x64-binaries.zip'
    $nodeArchive = Join-Path $archives 'node-v24.22.1-win-x64.zip'
    Verify-Download 'https://get.enterprisedb.com/postgresql/postgresql-17.12-2-windows-x64-binaries.zip' '520c8c6f19abb3b31fa83ec5e486e2f769eedd7593d94e60a7cda8a5bfb4df91' $postgres
    Verify-Download 'https://nodejs.org/dist/v24.22.1/node-v24.22.1-win-x64.zip' 'd2046d28c2c3dcd211ac5145c0bf30e2047ef9dfb306693c8c6e2eccd8b95fa5' $nodeArchive
    $extracted = Join-Path $stage ('extract-' + [guid]::NewGuid().ToString('N'))
    Expand-Archive -LiteralPath $nodeArchive -DestinationPath (Join-Path $extracted 'node')
    Expand-Archive -LiteralPath $postgres -DestinationPath (Join-Path $extracted 'postgres')
    $nodeSource = Join-Path $extracted 'node/node-v24.22.1-win-x64'
    Verify-Authenticode (Join-Path $nodeSource 'node.exe')
    $postgresExe = @(Get-ChildItem (Join-Path $extracted 'postgres') -File -Recurse -Filter postgres.exe)
    if ($postgresExe.Count -ne 1) { throw 'Expected one official postgres.exe.' }
    $pgSource = $postgresExe[0].Directory.Parent.FullName
    $pgRuntime = Join-Path $runtime 'postgres'
    $pgBin = Join-Path $pgRuntime 'bin'
    $nodeRuntime = Join-Path $runtime 'node'
    [void](New-Item -ItemType Directory -Force -Path $pgBin,$nodeRuntime)
    foreach ($binary in @('postgres','pg_ctl','initdb','psql','pg_dump','pg_restore','pg_isready')) {
        $source = Join-Path $pgSource "bin/$binary.exe"
        Verify-Authenticode $source
        Copy-Item -LiteralPath $source -Destination $pgBin -Force
    }
    foreach ($binary in (Get-ChildItem -LiteralPath (Join-Path $pgSource 'bin') -Filter '*.dll' -File)) {
        Verify-Authenticode $binary.FullName
        Copy-Item -LiteralPath $binary.FullName -Destination $pgBin -Force
    }
    Copy-Tree (Join-Path $pgSource 'lib') (Join-Path $pgRuntime 'lib')
    foreach ($binary in (Get-ChildItem -LiteralPath (Join-Path $pgRuntime 'lib') -Filter '*.dll' -File -Recurse)) {
        Verify-Authenticode $binary.FullName
    }
    Copy-Tree (Join-Path $pgSource 'share') (Join-Path $pgRuntime 'share')
    $pgLicenses = @(Get-ChildItem -LiteralPath $pgSource -File -Recurse | Where-Object { $_.Name -match 'license|copyright|legalnotice|copying' -and $_.Extension -notin '.exe','.dll' })
    if (!$pgLicenses.Count) { throw 'The archived PostgreSQL licensing notices were not found.' }
    $licenseFolder = Join-Path $pgRuntime 'notices'
    [void](New-Item -ItemType Directory -Force -Path $licenseFolder)
    foreach ($entry in $pgLicenses) {
        $relative = [IO.Path]::GetRelativePath($pgSource, $entry.FullName)
        $notice = Join-Path $licenseFolder $relative
        [void](New-Item -ItemType Directory -Force -Path (Split-Path -Parent $notice))
        Copy-Item -LiteralPath $entry.FullName -Destination $notice -Force
    }
    Copy-Item -LiteralPath @((Join-Path $nodeSource 'node.exe'), (Join-Path $nodeSource 'LICENSE')) -Destination $nodeRuntime -Force
    Run-Step 'Check bundled PostgreSQL and VC runtime' (Join-Path $pgBin 'postgres.exe') @('--version')
    Copy-Item -Path (Join-Path $desktop 'runtime/*') -Destination $runtime -Force
    Copy-Tree (Join-Path $root 'apps/web/.next/standalone') (Join-Path $runtime 'next')
    Copy-Tree (Join-Path $root 'apps/web/.next/static') (Join-Path $runtime 'next/apps/web/.next/static')
    if (Test-Path (Join-Path $root 'apps/web/public')) {
        Copy-Tree (Join-Path $root 'apps/web/public') (Join-Path $runtime 'next/apps/web/public')
    }
    if (!(Test-Path (Join-Path $runtime 'next/apps/web/server.js'))) { throw 'Next output did not contain the monorepo standalone entrypoint.' }
    Copy-Tree (Join-Path $root 'packages/db/migrations') (Join-Path $runtime 'migrations')
    (& $git rev-parse HEAD) | Set-Content -LiteralPath (Join-Path $runtime 'build-id.txt') -Encoding ascii
    $apiOutput = Join-Path $runtime 'api'
    [void](New-Item -ItemType Directory -Force -Path $apiOutput)
    $esbuild = @('exec','--yes','--package=esbuild@0.28.2','--','esbuild','--bundle','--platform=node','--target=node24','--format=esm','--banner:js=import { createRequire } from ''node:module''; const require = createRequire(import.meta.url);')
    Run-Step 'Bundle Fastify sidecar' $npm ($esbuild + @('apps/api/src/desktop-server.ts',"--outfile=$apiOutput/server.mjs"))
    Run-Step 'Bundle migration runner' $npm ($esbuild + @('packages/db/src/migrate.ts',"--outfile=$apiOutput/migrate.mjs"))
    Run-Step 'Check Fastify bundle syntax' (Join-Path $nodeRuntime 'node.exe') @('--check', (Join-Path $apiOutput 'server.mjs'))
    Run-Step 'Check migration bundle syntax' (Join-Path $nodeRuntime 'node.exe') @('--check', (Join-Path $apiOutput 'migrate.mjs'))

    Push-Location -LiteralPath $desktop
    try {
        $env:CARGO_TARGET_DIR = Join-Path $stage 'cargo'
        $tauri = @('exec','--yes','--package=@tauri-apps/cli@2.9.6','--','tauri','build','--bundles','nsis')
        Run-Step 'Build x64 Standalone NSIS' $npm ($tauri + @('--target','x86_64-pc-windows-msvc','--config','src-tauri/tauri.standalone.json','--','--locked'))
        Run-Step 'Build x86 Terminal NSIS' $npm ($tauri + @('--target','i686-pc-windows-msvc','--','--locked'))
        foreach ($entry in @(@{ Target = 'x86_64-pc-windows-msvc'; Name = 'Manav-Standalone-x64-Setup.exe' },
                             @{ Target = 'i686-pc-windows-msvc'; Name = 'Manav-Terminal-x86-Setup.exe' })) {
            $files = @(Get-ChildItem -LiteralPath (Join-Path $env:CARGO_TARGET_DIR "$($entry.Target)/release/bundle/nsis") -File -Filter '*setup.exe')
            if ($files.Count -ne 1) { throw "Expected one installer for $($entry.Target)." }
            Copy-Item -LiteralPath $files[0].FullName -Destination (Join-Path $root "dist/$($entry.Name)") -Force
        }
    } finally { Pop-Location }

    if (!$SkipScreenshots) {
        $browserTools = Join-Path $stage 'browser-tools'
        Run-Step 'Install pinned Chromium test client' $npm @('install','--prefix',$browserTools,'--no-save','--no-package-lock','--fetch-retries=0','playwright-core@1.49.0')
        $env:PLAYWRIGHT_CORE_PATH = Join-Path $browserTools 'node_modules/playwright-core'
        $env:MANAV_CANDIDATE_REVISION = (& $git rev-parse HEAD)
    }
    if ($VerifyInstalledPackages) {
        $test = Join-Path $PSScriptRoot 'test-manav-installers.ps1'
        $arguments = @('-NoProfile','-File',$test,'-DistDirectory',(Join-Path $root 'dist'),'-ResultsDirectory',$results,'-Node',$node)
        if ($SkipScreenshots) { $arguments += '-SkipScreenshots' }
        Run-Step 'Installed x64 and x86 package tests' (Join-Path $PSHOME 'pwsh.exe') $arguments
    } else {
        $env:MANAV_SHELL_EXE = Join-Path $env:CARGO_TARGET_DIR 'x86_64-pc-windows-msvc/release/manav.exe'
        Run-Step 'Staged standalone runtime smoke test' $node @('scripts/smoke-manav.mjs', $runtime, $results, $(if($SkipScreenshots){'skip-screenshots'}else{'capture'}))
    }
    if (!$SkipScreenshots) {
        $step = 'original baseline capture'
        $baseline = (& $git log --all '--grep=^Import archive snapshot 15bc6284155364ec004788910cf4d057ea24d4a4$' --format=%H | Select-Object -Last 1)
        if (!$baseline) { throw 'Original imported snapshot commit is missing from Git history. Fetch full history.' }
        $baselineTree = Join-Path $stage ('baseline-' + [guid]::NewGuid().ToString('N'))
        Run-Step 'Check out original baseline worktree' $git @('worktree','add','--detach',$baselineTree,$baseline)
        Copy-Tree (Join-Path $root 'tools/windows-validation') (Join-Path $baselineTree 'tools/windows-validation')
        $baselineScript = Join-Path $baselineTree 'tools/windows-validation/Start-ManavBaseline.ps1'
        Run-Step $step (Join-Path $PSHOME 'pwsh.exe') @('-NoProfile','-File',$baselineScript,'-PostgresZip',$postgres,'-ResultsDirectory',(Join-Path $results 'baseline'))
    }
    Get-ChildItem -LiteralPath (Join-Path $root 'dist') -Filter '*.exe' | Get-FileHash |
        Select-Object Path,Hash | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $results 'sha256.json')
    $verification = if ($VerifyInstalledPackages) { 'installed package tests' } else { 'staged runtime smoke' }
    "Built both setup executables and passed $verification. Installer UI, Windows shutdown and target hardware budgets require manual acceptance." | Set-Content -LiteralPath $summary
    Get-Content -LiteralPath $summary
} catch {
    $message = "$step failed. $($_.Exception.Message)"
    if (Test-Path -LiteralPath $results -PathType Container) {
        Set-Content -LiteralPath $summary -Value $message -ErrorAction SilentlyContinue
        Add-Content -LiteralPath $log -Value $message -ErrorAction SilentlyContinue
    }
    [Console]::Error.WriteLine($message)
    exit 1
} finally { Pop-Location }
