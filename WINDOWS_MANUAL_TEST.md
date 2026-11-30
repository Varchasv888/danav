# Manav Windows acceptance script

Run against a seeded, disposable business. Use synthetic customers, inventory, reports and payments. Send receipts to a test printer or a print-to-PDF queue. Record product revision, installer SHA-256, Windows edition/build, WebView2 version, CPU, RAM, storage, GPU, physical resolution, DPI, app scale and network latency.

## 1. Installation and lifecycle

1. Use a Windows 10 1809+ x64 snapshot or physical PC and repeat on Windows 11 x64. Repeat the Terminal workload matrix with the x86 installer on a 32-bit Windows 10 1809+ machine or VM. Record usable RAM and WebView2 version by architecture. The performance machine must have four logical threads and 4 GB RAM. Reserve approximately 1.2–1.5 GB free before launch.
2. At a standard user account with WebView2 absent, disconnect the network and run the offline NSIS installer. Check whether elevation is requested and whether the app starts. In a second clean snapshot, repeat with WebView2 already present.
3. Start the app twice, including from the pinned shortcut. Confirm one app window and one associated WebView instance, with the first window restored and focused. Resize, move, maximize, close and reopen. Repeat after removing a monitor.
4. Confirm production devtools are off. Verify version and icon in the installer, installed apps and taskbar. Uninstall from Settings and verify the executable and shortcuts are removed according to the installer policy. Confirm shared WebView2 remains available. Reinstall and verify the documented data-retention behavior.

## 2. Visual parity and workflows

At **both 1366×768 and 1920×1080**, run at Windows **100%, 125% and 150%** scaling with a fresh app profile. Set the in-app screen scale and browser zoom to 100% initially. Record the actual content viewport. Compare web and desktop at equal content sizes. Test both themes, English, a representative Indic script and a bilingual invoice.

| Screen or flow | Exercise |
|---|---|
| Sign-in and business selection | Unauthenticated redirect, bad credentials, correct login, a second business, restricted role, lock/unlock, sign-out, stale session, disconnect and recovery. |
| Dashboard and navigation | Header, side rail, keyboard shortcuts, menus, hover, focus and disabled styles. Deep-link, back, reload and switch modules. |
| POS billing | Choose counter and warehouse, open shift, scan synthetic barcode, search, add/remove lines, switch branch, use account and loyalty lookup, split tender, hold/resume and retry. Check exactly one committed test bill, stock movement and audit entry. |
| Inventory and invoices | Long, empty and error states. Search, sort, scroll, filters, columns, date ranges, row selection, accurate totals, exports and focused row after navigation. |
| Sales and purchasing | Create valid test drafts, validate invalid quantities, switch customer and price list quickly, save, reload and open the detail. Check draft retention during a forced API error. |
| Accounting and reports | Trial balance and daily sales with exact totals. Apply date filters, export CSV and XLSX, and verify output. Cover step-up, wrong passcode, dismissal and two overlapping sensitive actions. |
| Print and devices | A4 invoice, 58/80 mm receipt, labels and print preview. Check QR readability, page breaks, margin, cancel, scanner keyboard behavior and agent/printer disconnect. |
| Settings, files and connectivity | Theme, language, scale and permission-limited settings. Upload/download synthetic files. Disconnect and recover, confirming the expected online/offline behavior for each operation. |

For changes to routes or visual state, permit a difference only if it is explained by an intentionally changed control or dynamic content mask. Capture screenshots before and after with the same seed, time zone, date filter, locale and window content area. For print views, also compare the generated PDF or physical test output. Separate normal, focused, hover, disabled, loading, empty and error cases. Save only synthetic evidence.

## 3. Measure budgets

Optional live CSV capture from an elevated or standard PowerShell account that can query process ancestry. Use a fresh output path per run.

```powershell
.\tools\windows-validation\Measure-VarchasvMemory.ps1 -AppProcessId <pid> -Output .\performance-run.csv -DurationSeconds 1800 -IntervalSeconds 5
```

1. **Cold start.** Reboot between independent runs if true cold disk startup is required. Record five launches from process creation to the first action whose result paints. Record launch to login and, separately, authenticated resume to an enabled dashboard. Report median, slowest run and each network condition. Budget ≤3 s.
2. **Memory.** Use Task Manager or PerfMon and capture the app and all of its WebView2 browser, renderer, utility and GPU processes. Close other WebView2 apps where practical. Report total working set in decimal MB and separate private bytes to clarify shared pages. Budget ≤300 MB idle after warm-up and ≤500 MB on the heaviest screen. The optional [sampler](tools/windows-validation/Measure-VarchasvMemory.ps1) records the app, the identified tree, and a machine-wide WebView2 total for cross-checking.
3. **Interaction.** Record Chromium/WebView2 performance traces for a barcode scan, cart edit, warehouse switch, register filter and menu open. Measure input-to-next-paint and report the network-complete time separately. Record React commit time in a profiling build, and recheck the shipping production binary. Budget ≤100 ms per common interaction and no main-thread task above 50 ms.
4. **Scrolling.** Populate 10k and 50k synthetic item fixtures where APIs support them. Scroll the longest register for 30 seconds at 60 Hz with the window at 1366×768/150%. Record presented FPS, frame-time percentiles, dropped frames and long tasks. Check keyboard focus and totals throughout.
5. **Soak.** Warm the app by exercising each screen once. Wait five minutes on the dashboard and record a 30-second median. For 30 minutes repeat the same sequence every three minutes: dashboard, 30 seconds of inventory search and scrolling, open checkout and edit an unsaved cart, reports, print preview and cancel, then idle on dashboard. Minimize for the last 30 seconds of each loop. End on the dashboard, allow 30 seconds to settle and compare the final 30-second median with the post-warm-up median. Budget ≤+10%. Inspect trend, running handles and CPU in minimized periods.
6. **Record.** Store CSV, React/Chromium traces, screenshot differences, exact fixture size and observed failures with the installer version. Fill every row of [PERF_REPORT.md](PERF_REPORT.md) with before/after measurements or the specific reason no measurement was possible.

## 4. Bundled stack and network acceptance

- Run the x64 installer on a clean standard-user Windows 10 1809 x64 snapshot and on Windows 11 x64. Start disconnected with neither PostgreSQL nor WebView2 installed. Check prerequisites, first-run wizard, creation of a new business/owner, unique credentials, restart persistence, and correct product name through Windows Settings.
- Repeat with an unrelated PostgreSQL instance listening on 5432. Confirm Manav chooses a separate loopback port and only its own cluster changes. Test short disk, cancelled bootstrap, reboot, abrupt termination, normal shutdown and recovery before a second write. Verify the earlier transaction commits exactly once.
- Open Settings at both target resolutions and all three DPI values. Test General, Database, Printing and hardware, Performance, Network, Updates, Diagnostics and About. Check that unauthorized users and stale admin sessions cannot invoke host actions. Verify confirmations for restore, reset and data deletion.
- Create a backup during POS load, verify its checksum, then restore to a fresh disposable cluster. Check roles, schema version, sequence values, stock, document count and GL totals. Simulate a failed backup and ensure rotation preserves the latest verified backup. Test a missed nightly run and catch-up.
- Enable LAN serving explicitly on the x64 host. Confirm the API is reachable over authenticated TLS from a terminal while PostgreSQL stays loopback-only. Check terminal reconnection, host version compatibility, untrusted certificate rejection and firewall cleanup on disable. On 32-bit Windows, verify x86 connects in Terminal mode and starts no local Node or PostgreSQL processes.
- Upgrade clean and already populated synthetic installs. Verify the backup before each migration, upgrade identity, paid documents, product icon, shortcuts and data retained after restart. Run silent install and uninstall with the final build's documented flags. Exercise interactive keep/delete choices only with disposable data.
- For POS, verify tax-free totals, conversion from 118.00 inclusive to 100.00 pre-GST base on new bills, and tax-free thermal/A4 copies and exports. Check discounts, rounding, returns, historical totals, and retained ordinary payroll and book depreciation. Verify that TDS, TCS, payroll tax and tax depreciation are removed. Exercise the approved Flutter client/backend cutover or check documented legacy behavior.
- Use Task Manager, Resource Monitor or PerfMon to record the exact shell/WebView2, Fastify/Node, PostgreSQL and backup PIDs. Confirm sums for **300 MB shell idle**, **500 MB shell heavy**, **120 MB sidecar**, **250 MB PostgreSQL idle**, **800 MB total idle**, and **1.1 GB total under POS load**. Exclude unrelated processes. Record working set and private bytes, plus backup overlap and local/host use in Terminal mode. If ceilings are missed, tune and retest before making a recommendation.

## Current source and sampler

For the SSR standalone edition, run `pwsh -NoProfile -File .\tools\windows-validation\Measure-ManavStack.ps1 -ShellPid <pid> -Output .\manav-stack.csv`. Use a clean output path. Check the 1.0 GB M1 idle budget first, then 800 MB/1.1 GB M3 budgets. Verify that app-scoped PIDs exclude other PostgreSQL and WebView2 instances. The first smoke validates restore against a separate disposable database. Do not attempt active-cluster replacement or an uncompleted tax cutover. The build generates the baseline from the original Git worktree. Six Linux Chromium viewport/DPI runs are summarized in [PERF_REPORT.md](PERF_REPORT.md). Repeat them with OS display scaling and the installed WebView2 window before accepting the Windows release.
