# Windows desktop architecture

**Status:** proposed migration from the audited source. The current app has no Tauri entry point or static export target.

## Product assumptions

| Area | Decision or assumption |
|---|---|
| Product | Varchasv ERP Systems for accounting, tax, sales, inventory, purchasing, payroll and retail POS. |
| Data and offline | Hosted Fastify API and Postgres via Drizzle with row-level security stay authoritative. The packaged frontend can open offline. First sign-in and ordinary transaction posting need connectivity. A limited read cache is a candidate after permission scope and expiry are defined. Existing full or specialized offline workflows already live in the Flutter app and are outside this port. |
| Auth | Keep existing web cookie sessions. Preserve the master/staff and ordinary membership rules in the desktop token exchange. |
| Hardware | Cover the existing receipt, invoice and label print routes, direct print agent and optional cash drawer, scanner input as a keyboard wedge, and file import/export. Verify on the actual hardware in use. |
| Distribution | Ship separate per-user x64 and x86 NSIS installers with architecture-matched offline WebView2 setup. x86 is for 32-bit Windows 10 1809+; test x64 on Windows 10 and Windows 11. No signing certificate or updater requirements were supplied. |
| Fidelity | Reuse the shared UI, CSS, icons, language catalogues and formatting rules. Compare against a captured baseline before changing visuals. |

## Build and dependency direction

Keep the Next App Router web target deployed with its request-time rendering and headers. Add a desktop build target with Next.js static export and locally bundled HTML, CSS, scripts and fonts. Tauri v2 serves the export in one WebView2 window. Native code holds credentials and provides narrowly scoped Windows integration and approved network access. The frontend can start with zero backend requests on its sign-in surface. Keep business rules in the existing TypeScript domain and API. Native code initially supplies shell, session, network and hardware boundaries. A measured bottleneck can justify moving compute. Compare a Worker, better API projection or pagination, and Rust where appropriate. Use coarse calls, compact pages or streams, and events in place of IPC polling. No Node process, local Fastify server, cloud WebView wrapper or Electron process is planned. The existing Node API runs remotely and is compatible with a Rust HTTP client.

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

Plan to package the existing app icon at `apps/varchasv/windows/runner/resources/app_icon.ico`, use 0.1.0 as the initial version, register the single-instance plugin first and restore window bounds clamped to the monitor work area. Candidate minimum content size is 800×420 logical pixels. Confirm it against the 1366×768 screen at 150% scaling, including title bar and taskbar. Keep devtools off in production, use least-privilege capabilities and leave WebView2 arguments at defaults until measurements justify changes. Bundle WebView2 Evergreen through `offlineInstaller`, avoid requiring elevation for the normal user install, and test Windows 10 1809 x86 and x64 and Windows 11 x64 in separate clean snapshots. Define app data retention at uninstall while preserving shared WebView2.

If required, a bounded SQLite cache should use WAL, batched writes and indexes matching tenant, user, role, query and data version. Keep sensitive fields out of the initial cache. Clear protected data on logout or tenant change, and test schema migration, disk-full and power interruption. Offline posting requires separate product scope and validation of idempotency, document numbering, inventory and fiscal-period conflicts against the existing sync rules.

[Next.js static exports](https://nextjs.org/docs/14/app/building-your-application/deploying/static-exports) · [Tauri Windows installer](https://v2.tauri.app/distribute/windows-installer/) · [Tauri single instance](https://v2.tauri.app/plugin/single-instance/) · [Tauri window state](https://v2.tauri.app/plugin/window-state/) · [Microsoft WebView2 distribution](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution)
