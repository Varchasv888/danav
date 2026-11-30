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
| Chromium / WebView2 visual baseline | 2 resolutions × 3 DPI settings | Captured in Linux Chromium | Native WebView2 pending |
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

## Linux engineering validation

Both versions built from their locked dependencies. Chromium 158.0.8127.0 ran the imported baseline and candidate with disposable one-year datasets at 1366×768 and 1920×1080, each with simulated 100%, 125% and 150% scaling. The 1366×768/150% browser image was 1367×768 because of CSS viewport rounding. All 66 paired images had matching pixel dimensions. Each pair differed by at most 1.24% of pixels at a per-channel threshold greater than 16 on a 0–255 scale. The candidate also captured six Settings screens via its header control. Major initial invoice differences came from capture before the loading skeleton finished. After waiting for the invoice heading, all invoice pairs fell within the comparison range. The raw captures were in the Linux workspace, which disconnected before the images were saved to the shared archive.

A separate Linux sample used the staged SSR supervisor with PostgreSQL 17.12 and headless Chromium at 1366×768/125%. These timed HTTP readiness and browser events, and sampled RSS and PSS in MiB. They are engineering observations on an unconstrained environment. Windows WebView2 working-set/private-byte limits and the soak budget require the actual 4 GB machine or VM.

| Measure | Linux sample |
|---|---:|
| Fresh database initialization through HTTP readiness | 2.94 s |
| Existing database launch through HTTP readiness | 1.65 s |
| Direct POS navigation to Billing heading | 224 ms |
| Combined dashboard idle PSS / summed RSS | 623 / 992 MiB |
| Combined POS catalogue open PSS / summed RSS | 671 / 1,039 MiB |
| Fastify dashboard idle PSS / RSS | 143 / 166 MiB |
| PostgreSQL dashboard idle PSS / summed RSS | 36 / 117 MiB |

PSS proportionally accounts for shared pages. Summed RSS counts shared pages in multiple processes. The preliminary Fastify numbers exceed the numeric 120 MB starting target even by PSS. The proper Windows measurement is still due. No React Profiler run, constrained Windows measurement, scrolling benchmark or 30-minute soak was completed. This sampling did not justify a production change to V8 flags, the CSS, or a static export cutover.
