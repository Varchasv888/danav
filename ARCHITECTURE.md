# Manav Windows architecture

The first Windows release uses Tauri v2, one WebView2 window and Next standalone SSR. It retains request-time cookies, dynamic pages, document rendering and the same API contracts. Static export is a later measured change. The original imported commit is the screenshot baseline. Build verification recreates it in a detached worktree.

| Component | x64 Standalone | x86 Terminal |
|---|---|---|
| Window | Bundled bootstrap opens the local Next origin after health checks | Bundled bootstrap accepts and checks a trusted HTTPS Manav origin |
| Node runtime | Pinned Node 24.22.1 hosts the supervisor, Next SSR and Fastify | Omitted |
| Database | Trimmed EDB PostgreSQL 17.12-2 x64 with the existing migrations | Omitted |
| Data and secrets | Per-user `%LOCALAPPDATA%\Manav`, restricted database role and DPAPI CurrentUser | Saved server origin under the current user |
| Release identity | `com.manav.erp.desktop`, AppId `{B72F6DF8-4303-43CE-BD0D-29655D645313}` | Same identity, one installed edition per user |

## Runtime boundaries

Rust opens the one window and starts the x64 supervisor with its stdin attached to the shell. The supervisor initializes its own database, probes free ports, health-checks the sidecars, and requests bounded shutdown and restart. It retains a preferred Next port so browser storage persists where the port remains available. Postgres uses a 32 MB shared buffer, 2 MB work memory, 12 connections, small application pool, autovacuum and durable WAL settings. Shutdown and port handling need Windows acceptance testing.

Next forwards browser traffic from its own origin over loopback. Fastify uses a per-boot internal token, and administrative database controls require a local host request, valid session and admin role. The first-run owner form consumes an ephemeral setup token with a database transaction guard. Account login and password verification use the same database credentials. The legacy route remains addressable for compatible clients.

Optional LAN serving uses a separate HTTPS listener on an explicitly configured private IPv4 interface. Only authenticated web/API traffic is forwarded. Desktop host controls and PostgreSQL stay local. Operators supply the trusted TLS certificate and firewall settings. Windows installer resources never include the host's data or credentials.

## Recovery, upgrades and next steps

Nightly and manual custom-format backups have a saved SHA-256 and retention. The runtime takes a backup before changing schema build revision, and a restore rehearsal loads the dump into a separate database. This does not replace an active database. The uninstall hook retains the per-user data. An installer-time dump and interactive keep/delete process remain open.

Manav starts with a new business. The desktop API and Next checkout use the same tax-free POS calculation. GST-shaped fields temporarily carry zero or empty values in the existing storage and response shapes. The hosted legacy API still supports its existing Flutter client. Manav Standalone rejects offline device POS writes until that client uses the same pricing. See the [tax scope](GST_REMOVAL_REPORT.md) for the remaining schema, invoice and Flutter work. Before optimizing or choosing static export, measure the full process tree and key POS interactions on the target machine.

The [build command](README.md) assembles both editions from pinned vendor archives, generates NSIS packages, and runs a disposable smoke and capture flow. Windows CI exercises the installed packages and gates installer artifact publication on a successful run. [STATUS.md](STATUS.md) records verification and release gaps.

Linux validation used the production Next standalone and Fastify bundles, PostgreSQL 17.12, and a scratch replacement for the native credential helper. PostgreSQL explicitly disables Unix sockets and binds to IPv4 loopback. The smoke uses a one-year fixture within normal API rate limits, exercises database-backed credential checks, and fails if shutdown leaves the PostgreSQL PID or runtime publication file. The actual Windows run is still required for packaging, DPAPI integration and native lifecycle behavior.
