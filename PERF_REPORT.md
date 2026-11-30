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
