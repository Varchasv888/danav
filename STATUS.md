# Manav Windows status

**No setup executable was generated locally.** The build script stopped because `rustup.exe` was unavailable. An earlier offline Cargo check reached dependency resolution and stopped at missing `reqwest`. TypeScript `--noEmit` reported missing workspace dependencies and Node types. No screenshot or target performance measurement was produced.

| Milestone | Item | Status | Evidence or gap |
|---|---|---|---|
| M1 | Tauri shell and NSIS configuration for both targets | DONE-UNVERIFIED | Single window, WebView2, per-user NSIS, AppId registry hook. Upgrade registration and installed behavior need Windows tests. |
| M1 | x64 and x86 setup executables | NOT DONE | This run produced source and build entry points. Neither executable exists. |
| M1 | x64 supervised PostgreSQL, Fastify, and Next sidecars | DONE-UNVERIFIED | Loopback startup, readiness, restarts and shutdown source. Windows logoff/shutdown, crash recovery, VC runtime on a clean PC, and packaged dependencies need validation. |
| M1 | Pinned runtime verification and bootstrap | DONE-UNVERIFIED | Builds pin Node and PostgreSQL archives and check executable signatures as documented. Native Windows DPAPI, generated secrets, and single-owner signup are implemented in source. Built-in login fallbacks were removed. |
| M1 | x86 HTTPS Terminal | DONE-UNVERIFIED | Setup app verifies the server using trusted HTTPS and a health marker. Packaging and live connection need testing. |
| M1 | Branding and Settings | DONE-UNVERIFIED | Manav branding, icon, settings controls, startup opt-in, scanner field and local status. UI tests pending. |
| M1 | Settings and installer gaps | NOT DONE | Separate DB start/stop controls, automatic firewall setup and signed update delivery, installer-time pre-upgrade backup and interactive data deletion. The current uninstall retains the cluster. |
| M1 | Backups and isolated restore | DONE-UNVERIFIED | Nightly, manual, before-migration dump paths, checksum, retention, verified archive intake and isolated restore source. In-place production restore is not implemented. |
| M1 | Build command, CI, and capture scripts | DONE-UNVERIFIED | PowerShell/JS syntax checks passed. CI now installs and uninstalls both packages, checks the PE architecture of the installed binaries, and exercises the installed x64 stack. The CI run and screenshots are pending. |
| M2 | Tax-neutral math and reversible catalogue rehearsal | DONE-UNVERIFIED | Added shared line-net math, tax-free POS and partial-return calculations, and guarded clone-only apply/revert SQL. The integrated smoke verifies the 118.0000 → 100.0000 → 118.0000 catalogue path in a separate database when CI runs. |
| M2 | Full tax removal, fresh schema and Flutter cutover | NOT DONE | Shipping paths still use the legacy GST and non-GST tax schema and behavior. No destructive database migration was run. |
| M3 | CSV carriage return fix | DONE-VERIFIED | Direct Node checks passed for CR, LF, comma and plain values. |
| M3 | Diagnostics ZIP format | DONE-VERIFIED | Direct Node archive probe passed independent Python CRC and payload validation. Installed download remains unverified. |
| M3 | POS/chat/sales late results and selected warehouse checks | DONE-UNVERIFIED | Stale-result guards and scoping on selected POS and inventory paths. Full regressions and other audit fixes remain open. |
| M3 | Profiling and static export | NOT DONE | Added a whole-stack sampler. No measurements support a static-export cutover or resource claims. |

M1 targets 1.0 GB total idle, 120 MB Fastify, and 250 MB PostgreSQL. M3 targets 800 MB idle and 1.1 GB under POS load. All application budgets remain unmeasured.

Additional source verification: the native DPAPI Rust module compiled to Rust metadata in isolation. Running the original PowerShell helper was blocked by Windows authorization, so it was replaced. A subsequent standalone executable linked the same native DPAPI module with MSVC and passed a binary round trip, corrupt-input rejection and empty-input rejection. The full Tauri executable remains unbuilt. Across the three milestones, 46 changed TypeScript/TSX files parsed successfully.

## Continuation checks

| Item | Status | Evidence |
|---|---|---|
| POS allocation in paise | DONE-VERIFIED | Three Node tests passed, covering exact totals across 5,888 valid small-input combinations, no negative or oversized line shares, and large integer amounts. |
| Installer verifier helpers | DONE-VERIFIED | PowerShell parsed both scripts and the PE detector correctly identified the locally linked x64 DPAPI probe. Installation and uninstall themselves remain unrun. |
| Desktop management auth | DONE-UNVERIFIED | Unauthenticated management API requests now return JSON 401 instead of page redirects. Access remains restricted to local owners/admins. Smoke test awaits the runnable stack. |
