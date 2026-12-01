#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string] $DistDirectory,
    [Parameter(Mandatory)] [string] $ResultsDirectory,
    [Parameter(Mandatory)] [string] $Node,
    [switch] $SkipScreenshots
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($env:GITHUB_ACTIONS -ne 'true' -or !$env:RUNNER_TEMP) {
    throw 'Installer installation tests are restricted to a disposable GitHub Actions Windows runner.'
}

$registration = 'HKCU:\Software\Manav\Installations\{B72F6DF8-4303-43CE-BD0D-29655D645313}'
$uninstallRegistration = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Manav'
if ((Test-Path -LiteralPath $registration) -or (Test-Path -LiteralPath $uninstallRegistration) -or
    (Test-Path -LiteralPath (Join-Path $env:LOCALAPPDATA 'Manav'))) {
    throw 'Manav already exists in the runner profile. Refusing to install over it.'
}

$runnerTemp = (Resolve-Path -LiteralPath $env:RUNNER_TEMP).Path
$root = Join-Path $runnerTemp ('manav-installed-smoke-' + [guid]::NewGuid().ToString('N'))
[void](New-Item -ItemType Directory -Path $root)
$report = Join-Path $ResultsDirectory 'installed-packages.txt'
Set-Content -LiteralPath $report -Value 'Manav installer smoke test'

function Get-PEMachine([string] $Executable) {
    $stream = [IO.File]::OpenRead($Executable)
    $reader = [IO.BinaryReader]::new($stream)
    try {
        if ($reader.ReadUInt16() -ne 0x5A4D -or $stream.Length -lt 70) {
            throw "Missing PE executable signature: $Executable"
        }
        $stream.Position = 0x3C
        $offset = $reader.ReadUInt32()
        if ($offset -gt ($stream.Length - 6)) { throw "Invalid PE header offset: $Executable" }
        $stream.Position = $offset
        if ($reader.ReadUInt32() -ne 0x00004550) { throw "Invalid PE header: $Executable" }
        return $reader.ReadUInt16()
    } finally { $reader.Dispose() }
}

function Invoke-Setup([string] $File, [string] $Arguments) {
    $process = Start-Process -FilePath $File -ArgumentList $Arguments -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "$File returned exit code $($process.ExitCode)." }
}

try {
    foreach ($edition in @(
        @{ Name = 'Standalone'; Setup = 'Manav-Standalone-x64-Setup.exe'; Machine = 0x8664 },
        @{ Name = 'Terminal'; Setup = 'Manav-Terminal-x86-Setup.exe'; Machine = 0x014c }
    )) {
        $target = Join-Path $root $edition.Name
        $setup = (Resolve-Path -LiteralPath (Join-Path $DistDirectory $edition.Setup)).Path
        $uninstaller = Join-Path $target 'uninstall.exe'
        try {
            # NSIS requires the unquoted /D value to be the last argument.
            Invoke-Setup $setup "/S /NS /D=$target"
            $installed = (Get-ItemProperty -LiteralPath $registration -Name Path).Path
            if ((Resolve-Path -LiteralPath $installed).Path -ne (Resolve-Path -LiteralPath $target).Path) {
                throw 'The installer did not register the requested disposable directory.'
            }
            $shell = Join-Path $target 'manav.exe'
            $runtime = Join-Path $target 'runtime'
            if ((Get-PEMachine $shell) -ne $edition.Machine) {
                throw "$($edition.Name) installed an executable for the wrong CPU architecture."
            }
            Add-Content -LiteralPath $report -Value "$($edition.Name): installer registered and installed shell architecture verified."

            if ($edition.Name -eq 'Standalone') {
                foreach ($entry in 'node/node.exe','postgres/bin/postgres.exe','next/apps/web/server.js',
                    'next/apps/web/.next/static','api/server.mjs','api/migrate.mjs','migrations/meta/_journal.json') {
                    if (!(Test-Path -LiteralPath (Join-Path $runtime $entry))) {
                        throw "The installed Standalone package is missing $entry."
                    }
                }
                $env:MANAV_SHELL_EXE = $shell
                $mode = if ($SkipScreenshots) { 'skip-screenshots' } else { 'capture' }
                $smoke = Join-Path $PSScriptRoot 'smoke-manav.mjs'
                $env:MANAV_SMOKE_PREPARED_DIR = Join-Path $env:LOCALAPPDATA 'Manav'
                try { & $Node $smoke $runtime $ResultsDirectory $mode }
                finally { Remove-Item Env:MANAV_SMOKE_PREPARED_DIR }
                if ($LASTEXITCODE) { throw "Installed Standalone runtime smoke failed with exit code $LASTEXITCODE." }
                Add-Content -LiteralPath $report -Value 'Standalone: installed runtime, DPAPI, database, app APIs and backup/restore smoke passed.'
            } elseif (Test-Path -LiteralPath $runtime) {
                throw 'The Terminal package included the Standalone runtime.'
            }
        } finally {
            if (Test-Path -LiteralPath $uninstaller) {
                Invoke-Setup $uninstaller '/S'
                if ((Test-Path -LiteralPath $registration) -or (Test-Path -LiteralPath (Join-Path $target 'manav.exe'))) {
                    throw "$($edition.Name) remained registered or executable after uninstall."
                }
                Add-Content -LiteralPath $report -Value "$($edition.Name): uninstalled successfully."
            }
        }
    }
} catch {
    Add-Content -LiteralPath $report -Value "FAILED: $($_.Exception.Message)"
    throw
}
Get-Content -LiteralPath $report
