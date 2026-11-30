# Performance and build verification

Source revision `15bc6284155364ec004788910cf4d057ea24d4a4`. This is a verification status report. Source-derived risks and published platform behavior do not establish performance.

| Acceptance measure | Budget | Web baseline | Desktop after |
|---|---:|---|---|
| Cold launch to interactive | ≤3 s | Unmeasured | Unmeasured |
| Idle app and associated WebView2 memory | ≤300 MB | Unmeasured | Unmeasured |
| Heaviest screen app and associated WebView2 memory | ≤500 MB | Unmeasured | Unmeasured |
| Common interaction latency | ≤100 ms | Unmeasured | Unmeasured |
| Longest list scroll | 60 fps | Unmeasured | Unmeasured |
| Longest common-flow main-thread task | ≤50 ms | Unmeasured | Unmeasured |
| 30-minute soak vs post-warm-up memory | ≤+10% | Unmeasured | Unmeasured |
| Chromium / WebView2 visual baseline | 2 resolutions × 3 DPI settings | Blocked | No build |
| Installer, install/uninstall and missing WebView2 | Windows 10 1809+ x86 and x64, Windows 11 x64 | N/A | No installers |

## Evidence from this workspace

- The lockfile specifies Next.js 16.3.7, React 19.3.0 and Turbo 2.11.5. None of those exact packages were found in the checked npm or pnpm caches.
- `npm ci` exited 1. Windows denied workspace-link creation with `EPERM`. Fetching Next.js separately failed with `ENOTFOUND registry.npmjs.org`.
- `npm run build -w @varchasv/web` exited 1 because the Next CLI was unavailable. Typecheck, unit tests, bundle analysis, smoke tests against the ERP, and screenshots require a runnable exact-revision baseline.
- Edge and WebView2 executables and an x64 Rust toolchain were present. Both Playwright Chromium and Edge launch attempts exited before opening a page in the managed Windows environment. There was no desktop source, app executable or NSIS installer in the Next workspace. The independent Flutter installation does not measure this work.
- The standalone CSV probe confirmed an embedded CR leaves a cell unquoted. Both validation scripts passed syntax checks. The memory sampler wrote six rows in both a real fallback check and a simulated empty process-tree check. These checks exercised tools on a PowerShell process rather than measuring the app.
- A constrained VM and actual receipt printers or barcode scanners were unavailable. The included [manual test script](WINDOWS_MANUAL_TEST.md) describes evidence collection.

## Standalone whole-stack targets

| Metric | Starting ceiling | x64 Standalone | x86 Terminal |
|---|---:|---|---|
| Shell plus associated WebView2, idle / heavy | 300 MB / 500 MB | Unmeasured | Unmeasured |
| Fastify plus embedded Node | 120 MB | Unmeasured | Server-side only |
| PostgreSQL process tree at idle | 250 MB | Unmeasured | Server-side only |
| Whole Manav stack at idle | 800 MB | Unmeasured | Report terminal and server separately |
| Whole Manav stack under POS load | 1.1 GB | Unmeasured | Report terminal and server separately |

Sample the complete app, WebView2, Node sidecar, PostgreSQL process tree and relevant maintenance children on the same clock. Attribute by launch identity and recorded PID lineage, never by summing every `postgres.exe` on the PC. Report decimal MB and separate working set and private bytes; working-set sums can count shared pages more than once. For concurrent POS and backup, include backup processes and note shared-cache effects. For Terminal record local resource use and server use under the same workload plus LAN latency.

On a clean 4 GB, four-thread target, compare the initial tune after clean boot, warm idle, heavy list, POS load, 30-minute soak, backup while billing, crash recovery, and cold initialization. Report interactive shell time separately from first database initialization and first completed sign-in, and measure standard cold launch end to end. Adjust memory and pool settings before reporting alternatives if any budget misses. No new performance runs occurred in this change request. The Manav baseline PowerShell, API entry point and browser harness passed syntax checks; the workflow remains unrun. The old build and browser blockers remain, and the [Windows baseline checklist](tools/windows-validation/README.md) is the next evidence collection step.

## Windows sidecar implementation update

The first Windows milestone uses the Next SSR sidecar. The starting idle ceiling is **1.0 GB total**, with **120 MB Fastify** and **250 MB PostgreSQL** sub-budgets. M3 keeps **800 MB idle** and **1.1 GB POS load**. The full budget remains unmeasured. The [whole-stack sampler](tools/windows-validation/Measure-ManavStack.ps1) records the shell and associated WebView2, Next, Fastify, the supervisor tree, and the app-owned PostgreSQL process tree.

The build script stopped locally because `rustup.exe` was missing. Offline Cargo could not resolve `reqwest`, and global TypeScript could not typecheck the app without workspace dependencies and Node types. No product builds, PostgreSQL migrations, screenshots or 4 GB benchmarks were run in this pass.
