#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [int] $ShellPid,
    [Parameter(Mandatory)] [string] $Output,
    [ValidateRange(5, 14400)] [int] $Seconds = 1800,
    [ValidateRange(1, 60)] [int] $Interval = 5,
    [string] $RuntimeDirectory = (Join-Path $env:LOCALAPPDATA 'Manav')
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (Test-Path -LiteralPath $Output) { throw 'Choose a new CSV output path.' }
$clock = [Diagnostics.Stopwatch]::StartNew()
$shell = Get-Process -Id $ShellPid
$shellStart = $shell.StartTime
function Tree([int] $RootId, [hashtable] $Children) {
    $seen = [Collections.Generic.HashSet[int]]::new()
    $queue = [Collections.Generic.Queue[int]]::new()
    [void]$seen.Add($RootId)
    $queue.Enqueue($RootId)
    while ($queue.Count) {
        $parentId = $queue.Dequeue()
        foreach ($child in $Children[[uint32]$parentId]) {
            $id = [int]$child.ProcessId
            if ($seen.Add($id)) { $queue.Enqueue($id) }
        }
    }
    return ,$seen
}
function Add-Bytes([object[]]$Processes, [string]$Metric) {
    if (!$Processes.Count) { return 0L }
    return [long](($Processes | Measure-Object -Property $Metric -Sum).Sum)
}
do {
    $current = Get-Process -Id $ShellPid
    if ($current.StartTime -ne $shellStart) { throw 'The original Manav shell exited.' }
    $processes = Get-CimInstance -ClassName Win32_Process -Property ProcessId,ParentProcessId
    $children = $processes | Group-Object ParentProcessId -AsHashTable
    $owned = Tree $ShellPid $children
    $snapshot = Get-Process
    $runtimeManifest = Join-Path $RuntimeDirectory 'runtime.json'
    $postgresPidFile = Join-Path $RuntimeDirectory 'postgres/postmaster.pid'
    $runtime = if (Test-Path -LiteralPath $runtimeManifest) { Get-Content -Raw -LiteralPath $runtimeManifest | ConvertFrom-Json } else { $null }
    $pgProcessId = if (Test-Path -LiteralPath $postgresPidFile) { [int](Get-Content -LiteralPath $postgresPidFile -TotalCount 1) } else { 0 }
    $pgRoot = $snapshot | Where-Object { $_.Id -eq $pgProcessId -and $_.ProcessName -eq 'postgres' } | Select-Object -First 1
    $database = if ($pgRoot) { Tree $pgProcessId $children } else { ,[Collections.Generic.HashSet[int]]::new() }
    $appAndBrowser = @($snapshot | Where-Object { $_.Id -eq $ShellPid -or ($owned.Contains($_.Id) -and $_.ProcessName -eq 'msedgewebview2') })
    $service = if ($runtime) { @($snapshot | Where-Object { $owned.Contains($_.Id) -and $_.Id -eq $runtime.apiPid }) } else { @() }
    $web = if ($runtime) { @($snapshot | Where-Object { $owned.Contains($_.Id) -and $_.Id -eq $runtime.webPid }) } else { @() }
    $pg = @($snapshot | Where-Object { $database.Contains($_.Id) })
    $total = @($snapshot | Where-Object { $owned.Contains($_.Id) -or $database.Contains($_.Id) })
    [pscustomobject]@{
        TimeUtc = [DateTime]::UtcNow.ToString('o')
        ElapsedSeconds = [Math]::Round($clock.Elapsed.TotalSeconds, 2)
        ShellWebViewBytes = Add-Bytes $appAndBrowser WorkingSet64
        FastifyBytes = Add-Bytes @($service) WorkingSet64
        NextBytes = Add-Bytes @($web) WorkingSet64
        PostgresBytes = Add-Bytes $pg WorkingSet64
        StackWorkingSetBytes = Add-Bytes $total WorkingSet64
        StackPrivateBytes = Add-Bytes $total PrivateMemorySize64
        StandaloneManifestPresent = [bool]$runtime
    } | Export-Csv -LiteralPath $Output -Append -NoTypeInformation
    if ($clock.Elapsed.TotalSeconds -lt $Seconds) { Start-Sleep -Seconds $Interval }
} while ($clock.Elapsed.TotalSeconds -lt $Seconds)
