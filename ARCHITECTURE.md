# Manav Windows desktop architecture

**Status:** proposed migration from the audited source. The current app has no Tauri entry point or static export target.

## Product assumptions

| Area | Decision or assumption |
|---|---|
| Product | Manav for accounting, sales, inventory, purchasing, payroll and retail POS. The release removes all tax features. |
| Data and offline | In x64 Standalone, the embedded Fastify and Postgres stack supports first launch and local work without internet. Terminal uses a Manav LAN API. The hosted web and existing Flutter deployments remain separate compatibility targets. |
| Auth | Keep existing web cookie sessions. Preserve the master/staff and ordinary membership rules in the desktop token exchange. |
| Hardware | Cover the existing receipt, invoice and label print routes, direct print agent and optional cash drawer, scanner input as a keyboard wedge, and file import/export. Verify on the actual hardware in use. |
| Distribution | Ship separate per-user x64 and x86 NSIS installers with architecture-matched offline WebView2 setup. x86 is for 32-bit Windows 10 1809+; test x64 on Windows 10 and Windows 11. The x86 package is Terminal-only. Release signing credentials have not been supplied. |
| Fidelity | Reuse the shared UI, CSS, icons, language catalogues and formatting rules. Compare against a captured baseline before changing visuals. |

## Build and dependency direction

Keep the Next App Router web target deployed with its request-time rendering and headers. Add a desktop build target with Next.js static export and locally bundled HTML, CSS, scripts and fonts. Tauri v2 serves the export in one WebView2 window. Native code holds credentials and provides narrowly scoped Windows integration and approved network access. The frontend can start with zero backend requests on its sign-in surface. Keep business rules in the existing TypeScript domain and API. Native code initially supplies shell, session, network and hardware boundaries. A measured bottleneck can justify moving compute. Compare a Worker, better API projection or pagination, and Rust where appropriate. Use coarse calls, compact pages or streams, and events in place of IPC polling. The static UI needs no Next.js web server. Standalone runs the existing Fastify business logic as a local Node sidecar; Terminal and the web use their configured API host.

The large conversion is request-time data access, including 55 dynamic route files and a shared shell built from the session. Use shared feature views and typed loaders. A production desktop build requires coverage for every current core screen, its actions and its navigation. Migrate in vertical slices and validate each slice against the same web fixtures.

| Current entry point | Web | Desktop |
|---|---|---|
| `next.config.ts` rewrites and headers | Keep first-party API rewrite and headers. | Build-specific `output: "export"`; serve locally with Tauri CSP. Route network operations through Rust with method, path, host and response size restrictions. Keep the trusted HTTPS host configured per deployment. |
| `server-api.ts` request cookies and no-store SSR | Keep server loader and first-party cookie handling. | Shared views load data through scoped client loaders backed by Rust. Keep authorization decisions on the API. Build-time code imports neither the desktop session nor a live tenant. |
| Request layouts, `redirect()`, `useSearchParams` | Keep current protected layout and URL behavior. | Export a neutral shell. Resolve the session before reading protected data, render unauthorized/no-business/error states, and handle redirects in the client. Wrap build-time search-parameter readers at the correct Suspense boundary. |
| Record, report, print and token paths | Keep current dynamic paths. | Export fixed entry routes by record kind. Translate internal links to fixed paths with validated parameters, and validate reload/back/forward and record IDs. Keep public share links pointing to the public web URLs and route signed-in print previews inside the current window. Never enumerate business IDs or invite/reset tokens during the build. |
| `next-intl/server`, theme and work-date cookies | Keep the current request semantics. | Load the selected packaged catalogue at runtime, apply safe validated prefs before first paint, preserve two-language prints and regular date permissions. |
| `client-api.ts` and raw `fetch`/asset paths | Keep the web adapter. | Funnel JSON, binary downloads, protected image reads and mutations through one bridge with cancellation, structured errors and per-session authorization. Avoid unrestricted filesystem, shell and HTTP plugins. |
| Cookies, login, step-up, passcode, tenant switching | Apply the audited fixes across both clients. | Add a native-compatible exchange to the local-login contract and reuse the existing bearer session model where compatible. Keep bearer tokens outside the WebView, in memory by default or Windows Credential Manager for persistent sign-in. Revoke and clear them on logout. Invalidate old requests and cached data on tenant change. |
| Browser print popups and local print agent | Keep browser print behavior. | Open an in-window preview and use WebView2/Windows print integration. Validate restricted local direct print settings and leave the original screen ready after print. Use user-mediated file dialogs and scoped downloads. |
| API routes, server actions, middleware, ISR, image optimizer | None found in the frontend scan. | No companion process required for these features. Images and WOFF2 stay local where they are static assets. Business images are authorized remote data and follow the normal data policy. |

Plan to use 0.1.0 as the initial version, register the single-instance plugin first and restore window bounds clamped to the monitor work area. Candidate minimum content size is 800×420 logical pixels. Confirm it against the 1366×768 screen at 150% scaling, including title bar and taskbar. Keep devtools off in production, use least-privilege capabilities and leave WebView2 arguments at defaults until measurements justify changes. Bundle WebView2 Evergreen through `offlineInstaller`, avoid requiring elevation for the normal user install, and test Windows 10 1809 x86 and x64 and Windows 11 x64 in separate clean snapshots. Define app data retention at uninstall while preserving shared WebView2.

Standalone posts to its local authoritative Postgres. Terminal needs LAN connectivity to post. Terminal-side offline writes and a second persistent cache require separate scope and sync verification.

[Next.js static exports](https://nextjs.org/docs/14/app/building-your-application/deploying/static-exports) · [Tauri Windows installer](https://v2.tauri.app/distribute/windows-installer/) · [Tauri single instance](https://v2.tauri.app/plugin/single-instance/) · [Tauri window state](https://v2.tauri.app/plugin/window-state/) · [Microsoft WebView2 distribution](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution)

## Standalone database and API

**Runtime pin:** PostgreSQL major **17** matches the existing development image. The candidate binary artifact is EDB PostgreSQL **17.12-2 Windows x64** at the time of this review. Build inputs record exact source URL, trusted SHA-256, Authenticode or signed manifest verification per runtime binary, and component licences. The release pipeline rejects unsigned or unverifiable payloads and never vendors binaries in Git. Keep the required DLL and extension closure, including `pgcrypto` and `pg_trgm` until schema review proves they are unnecessary. Remove docs, pgAdmin, StackBuilder, headers and debug symbols only after an unpack/launch/restore test. Verify Microsoft VC runtime availability and target support, and bundle a permitted signed runtime or app-local dependencies as appropriate.

**Default layout and lifecycle:** Per-user install, executable delivery separate from mutable data, canonical data root `%LOCALAPPDATA%\Manav` partitioned into cluster, backups, logs and host state. Per-user ACL and DPAPI current-user scope fit standalone stores and require no shared-account service. Use a per-install lifecycle mutex, `initdb` plus locked `pg_ctl` start/stop, and readiness at the SQL, migration and API layers. Allocate a loopback port and retry a bounded number of times on a bind race. Keep existing Postgres clusters untouched and keep application, migration and backup roles separate. Use SCRAM and separate random secrets, fail closed without them, keep them out of command lines and logs, and use one-time bootstrap authorization for the first-run business/admin wizard. Preserve Postgres durability and make restart, stop and maintenance bounded. On exit or end-of-session, quiesce API writes then use PostgreSQL fast shutdown with a timeout and recover via WAL after abrupt power loss.

**Sidecar:** Build the current Fastify business logic with its minimal dependency closure, starting with bundled JavaScript and an independently verified, pinned x64 Node 24 runtime. A single executable is an alternative only after compatibility, licensing, size, startup and memory tests. Run a desktop entry point with explicit loopback binding and shutdown rather than shipping the public listener unchanged. Keep the PostgreSQL authentication and restricted application role server-side. Use stable IPC auth and endpoint allowlisting. Loopback callers other than Manav must still authenticate. Sidecar readiness checks include a scoped SQL query and expected schema version. Keep the HTTPS web adapter and independently deployed cloud app available for current clients. Retain required business scheduling with bounded, deadline-driven work and idempotency. Audit the existing periodic background scheduler before enabling jobs in the desktop sidecar.

**Starting tuning, subject to measurements:** `shared_buffers=32MB`, `work_mem=2MB`, `maintenance_work_mem=32MB`, `autovacuum_work_mem=16MB`, `max_connections=12`, app pool 4, `autovacuum_max_workers=2`, `min_wal_size=64MB`, `max_wal_size=256MB`. These are trial values, and `max_wal_size` is not a disk quota. Keep `fsync`, `full_page_writes`, `synchronous_commit` and autovacuum on. Measure checkpoints, disk spill and POS latency alongside memory so smaller buffers do not hide throughput problems.

**Backups:** Run a nightly custom-format `pg_dump` and pre-upgrade and pre-migration backups. Preflight disk space, publish atomically with SHA-256, record DB/schema versions, verify the archive and regularly restore into a fresh cluster. Protect backup ACLs, retain seven nightly backups plus protected rollback backups with configurable limits, and preserve the latest verified backup. A scheduled maintenance invocation may run while the user is signed in and the app is closed. On a powered-off or logged-out PC, record a missed run and catch up on next launch. Always-on scheduling as a Windows service requires a separate operational decision. Never restore or alter a real DB destructively without a verified backup and explicit approval.

**Modes:** x64 Standalone hosts both components. x64 and **x86 Terminal** pin and authenticate to a configured HTTPS Manav LAN API, with no local Postgres, Fastify or Node process. The official linked distribution and supported vendor list show Windows x64 binaries and no supported Windows x86 binaries, so x86 gets no standalone mode. Standalone hosting for LAN terminals is a separate, off-by-default host-admin switch. PostgreSQL remains loopback-only; expose only the authenticated HTTPS API. Scope any explicit Windows Firewall rule to the app, private network, configured interface/port and local subnet, and remove it on disable. Test an invalid or changed TLS pin without unsafe fallback. A host must stay signed in for the initial design.

## Release identity and installer

| Item | Fixed choice |
|---|---|
| Display name, title, shortcuts and uninstall label | `Manav` |
| Tauri identifier | `com.manav.erp.desktop` |
| Installer AppId | `{B72F6DF8-4303-43CE-BD0D-29655D645313}` |
| Per-user mutable data | `%LOCALAPPDATA%\Manav` |

Use the fixed GUID for product registration and upgrade detection for both architectures, and one installed architecture per user. Tauri's default NSIS template uses its own registration conventions. Pin and validate the customization that uses the GUID instead of assuming Tauri exposes an NSIS AppId option. Use signed binaries/updater metadata when release signing is configured. Stage upgrades with verified backups and preserve the data root. Interactive uninstall defaults to keeping data and asks before deleting. Silent install/uninstall flags are to be implemented and verified, with default retention. Install matching offline WebView2 or report a prerequisite failure before launch.

## Rebrand, Settings and release order

Source scope is in [CHANGE_SCOPE_INVENTORY.tsv](CHANGE_SCOPE_INVENTORY.tsv). Search for `Varchasv`, `Varchasv ERP Systems`, `varchasverp`, `danav` and localized brand terms, including `वर्चस्व`. Replace display titles, header/sidebar/login, translations, printed documents, exports, mail display names/templates, launchers, installers and user-facing documentation. Keep project aliases, DB/RLS roles, routes, application IDs of existing Flutter products, and legacy backup readers compatible. Existing mail domains and endpoint URLs need a verified replacement before any operational rename. There is an existing launcher icon asset and an on-screen brand mark. If the graphic contains the prior brand, replace it with a Manav asset or a neutral M placeholder at the rebrand stage. Asset locations to review include `apps/varchasv/windows/runner/resources/app_icon.ico`, Flutter launcher icons, and the future Tauri icon resource.

Reuse the existing shell, Settings rail and mobile navigation components. General, Database, Printing and hardware, Performance, Network, Updates, Diagnostics and About definitions and permissions are in [FEATURES.md](FEATURES.md). Apply authorization and step-up in the host/API as well as the UI. Auth and onboarding views can expose safe settings without access to host management. Reserve destructive confirmation for restore, reset and data deletion. The [visual register](DEGRADATIONS.md) documents the three permitted design changes.

1. Capture the old UI against a disposable test cluster using the same vendor runtime chosen for the future bundle.
2. Refactor static export and auth, then integrate the database and Fastify sidecar.
3. Remove all tax features with Flutter compatibility and migration checks. Convert explicitly inclusive catalogue rates to their pre-GST base for new bills. Preserve posted amounts.
4. Rebrand, implement Settings and produce installers. Then validate the existing and whole-stack budgets.

[PostgreSQL Windows package guidance](https://www.postgresql.org/download/windows/) · [PostgreSQL support policy](https://www.postgresql.org/support/versioning/) · [EDB binary archives](https://www.enterprisedb.com/download-postgresql-binaries) · [Tauri NSIS customization](https://v2.tauri.app/distribute/windows-installer/)
