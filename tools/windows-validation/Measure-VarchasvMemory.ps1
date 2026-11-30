[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [int] $AppProcessId,

    [Parameter(Mandatory)]
    [ValidateNotNullOrEmpty()]
    [string] $Output,

    [ValidateRange(5, 14400)]
    [int] $DurationSeconds = 1800,

    [ValidateRange(1, 60)]
    [int] $IntervalSeconds = 5
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (Test-Path -LiteralPath $Output) {
    throw 'Output already exists. Choose a new file for each run.'
}

$target = Get-Process -Id $AppProcessId
$targetStart = $target.StartTime
$started = [Diagnostics.Stopwatch]::StartNew()
$treeAvailable = $true

function Measure-Bytes([object[]] $Processes, [string] $Property) {
    if ($Processes.Count -eq 0) { return 0 }
    return ($Processes | Measure-Object -Property $Property -Sum).Sum
}

do {
    $current = Get-Process -Id $AppProcessId -ErrorAction SilentlyContinue
    if (!$current -or $current.StartTime -ne $targetStart) {
        throw 'App process exited or restarted during capture.'
    }

    $webviews = @(Get-Process -Name msedgewebview2 -ErrorAction SilentlyContinue)
    $owned = @()
    if ($treeAvailable) {
        try {
            $all = @(Get-CimInstance -ClassName Win32_Process -Property ProcessId,ParentProcessId)
            $family = [Collections.Generic.HashSet[int]]::new()
            $queue = [Collections.Generic.Queue[int]]::new()
            $children = $all | Group-Object -Property ParentProcessId -AsHashTable
            [void] $family.Add($AppProcessId)
            $queue.Enqueue($AppProcessId)
            while ($queue.Count) {
                $parent = $queue.Dequeue()
                foreach ($child in $children[[uint32] $parent]) {
                    if ($family.Add([int] $child.ProcessId)) { $queue.Enqueue([int] $child.ProcessId) }
                }
            }
            $owned = @($webviews | Where-Object { $family.Contains($_.Id) })
        } catch {
            $treeAvailable = $false
            Write-Warning 'Process tree is unavailable. Recording the app and machine-wide WebView2 totals.'
        }
    }

    $working = $current.WorkingSet64
    $private = $current.PrivateMemorySize64
    [pscustomobject] @{
        Utc = (Get-Date).ToUniversalTime().ToString('o')
        ElapsedSeconds = [math]::Round($started.Elapsed.TotalSeconds, 2)
        AppPid = $AppProcessId
        AppWorkingSetBytes = $working
        AppPrivateBytes = $private
        TreeAvailable = $treeAvailable
        AppWebView2Pids = if ($treeAvailable) { (($owned | ForEach-Object Id) -join ',') } else { $null }
        AppAndTreeWorkingSetBytes = if ($treeAvailable) { $working + (Measure-Bytes $owned 'WorkingSet64') } else { $null }
        AppAndTreePrivateBytes = if ($treeAvailable) { $private + (Measure-Bytes $owned 'PrivateMemorySize64') } else { $null }
        MachineWebView2Count = $webviews.Count
        AppAndAllWebView2WorkingSetBytes = $working + (Measure-Bytes $webviews 'WorkingSet64')
        AppAndAllWebView2PrivateBytes = $private + (Measure-Bytes $webviews 'PrivateMemorySize64')
    } | Export-Csv -LiteralPath $Output -Append -NoTypeInformation

    if ($started.Elapsed.TotalSeconds -ge $DurationSeconds) { break }
    Start-Sleep -Seconds $IntervalSeconds
} while ($true)
