# Manav Windows status

**Both Windows setup executables are pending.** The locked source built in Linux and the staged runtime passed its synthetic PostgreSQL, auth, backup and shutdown smoke. Windows junction creation returned `EPERM` on the connected G: checkout and in the writable local C: temporary directory. Windows installer and 4 GB acceptance remain unverified.

| Milestone | Item | Status | Evidence or gap |
|---|---|---|---|
| M1 | Tauri shell and NSIS configuration for both targets | DONE-UNVERIFIED | Single window, WebView2, per-user NSIS, AppId registry hook. Upgrade registration and installed behavior need Windows tests. |
| M1 | x64 and x86 setup executables | NOT DONE | This run produced source and build entry points. Neither executable exists. |
| M1 | x64 supervised PostgreSQL, Fastify, and Next sidecars | DONE-UNVERIFIED | Loopback startup, readiness, restarts and shutdown source. Windows logoff/shutdown, crash recovery, VC runtime on a clean PC, and packaged dependencies need validation. |
| M1 | Pinned runtime verification and bootstrap | DONE-UNVERIFIED | Both Windows vendor archive checksums passed. OpenJS Node and all 124 staged PostgreSQL executables and DLLs returned valid Windows Authenticode signatures. Native Windows DPAPI, generated secrets, and single-owner signup are implemented in source. Built-in login fallbacks were removed. |
| M1 | x86 HTTPS Terminal | DONE-UNVERIFIED | Setup app verifies the server using trusted HTTPS and a health marker. Packaging and live connection need testing. |
| M1 | Branding and Settings | DONE-UNVERIFIED | Manav branding, icon, settings controls, startup opt-in, scanner field and local status. UI tests pending. |
| M1 | Settings and installer gaps | NOT DONE | Separate DB start/stop controls, automatic firewall setup and signed update delivery, installer-time pre-upgrade backup and interactive data deletion. The current uninstall retains the cluster. |
| M1 | Backups and isolated restore | DONE-UNVERIFIED | Nightly, manual, before-migration dump paths, checksum, retention, verified archive intake and isolated restore source. In-place production restore is not implemented. |
| M1 | Build command, CI, and capture scripts | DONE-UNVERIFIED | Preflight handles non-NTFS volumes and junction denial with targeted instructions. Workflow YAML and artifact paths verified locally. GitHub Actions must run to produce both verified installers and the Windows browser captures. |
| M2 | Fresh-install pricing for Standalone POS | DONE-UNVERIFIED | First-run setup, checkout, POS tax-free calculations and browser/ESC-POS receipt source updated. Domain compilation and direct pricing/printing probes passed. Installed app smoke remains unrun. |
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
| Desktop management auth | DONE-UNVERIFIED | Unauthenticated management API requests now return JSON 401 instead of page redirects. Access remains restricted to local owners/admins. The Linux staged smoke verified the rejection and the authenticated owner path. |

## Linux continuation

| Item | Status | Evidence |
|---|---|---|
| Production web and Next standalone | DONE-VERIFIED | Locked npm install, regular production build, standalone Next build, domain and DB compile, API and web TypeScript checks, and staged Fastify and migration bundles succeeded on Linux. |
| Domain, auth, POS and warehouse tests | DONE-VERIFIED | 395 Vitest domain tests, 3 stand-alone allocation tests, and 46 API tests against PostgreSQL 17.12 passed. |
| Staged local stack | DONE-VERIFIED | Verified first-run business setup, login, unlock, step-up, unauthenticated backup denial, backup and isolated restore and clean PostgreSQL shutdown. The Linux fixture uses a scratch credential-helper substitute. |
| Browser and brand | DONE-VERIFIED | Chromium login/logout and key screens passed all six viewport/DPI combinations on both revisions. Candidate checks opened Settings through the header. Native UI and device verification are pending. |
| Windows Rust metadata and native credential module | DONE-VERIFIED | Installed both MSVC targets, compiled the isolated DPAPI module for both, and ran locked Cargo metadata. Fixed a conflicting `tauri-build` pin and checked in the resolved lockfile. |
| Native Windows PostgreSQL bootstrap | DONE-VERIFIED | The pinned EDB 17.12 binary initialized a disposable cluster, launched with loopback-only tuning, authenticated with a generated SCRAM password, answered `SELECT 1`, and stopped cleanly. This standalone database probe did not run through Tauri. |
| Windows Tauri compile | NOT DONE | Cargo resolved the dependency graph, then Windows denied access while canonicalizing a crate extraction directory. |
| Windows packages and Windows performance | NOT DONE | Both setup executables and target-machine acceptance remain pending. The build preflight still fails at junction creation with `EPERM`. |
| Full tax removal and Flutter cutover | NOT DONE | Sales, purchase and other modules still include tax code and columns. Legacy import and rollback are no longer release requirements. |

## Windows CI handoff

The managed session ran the prerequisite check with `-PreflightOnly`. It stopped before npm, Cargo or packaging with exit code 1 and a single line identifying junction `EPERM` and the regular NTFS terminal fix. Use the GitHub Windows workflow for installer generation.

| Check | Result | Evidence |
|---|---|---|
| Volume and junction diagnostics | Passed | Detected the real managed-session denial. Exercised the non-NTFS and network-path messages and simulated permission denials with Developer Mode off and on. |
| Build logging | Passed | Fixed the incompatible PowerShell `Tee-Object` parameter combination. A native process fixture verified stdout and stderr are saved and a nonzero exit names the failed step. |
| Windows workflow definition | Passed locally | Parsed the YAML and checked the branch trigger, both MSVC targets, installer names, and separate uploads for screenshots and logs. Both setup executables publish after the Windows smoke step succeeds. The workflow has not run against this checkout. |
| TypeScript `--noEmit` | Passed | Domain, database, API and web source passed in an isolated copy with lockfile packages. The web check skipped generated Next route declarations, which the Windows Next build regenerates and checks. |
| `cargo check --locked --offline` | Blocked | Both x64 and x86 stopped with Windows access denied while unpacking `adler2`. Locked Cargo metadata loaded successfully. Tauri compilation remains unverified. |
| Lint and local tests | Passed where available | No npm `lint` script is configured. PowerShell and Node syntax checks, workflow YAML checks, translation validation (7,980 keys across 12 languages), all 397 domain tests, and all three POS allocation tests passed. |

This checkout has no Git remote configured. Push `desktop/windows-tauri` to your GitHub repository to start the workflow. Download `Manav-Windows-Installers`, `Manav-Windows-Screenshots` and `Manav-Windows-Results` from that run.
