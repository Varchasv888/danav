# Manav plug-and-play features

This register tracks the requested release behavior and the reason for each feature. [STATUS.md](STATUS.md) records verification and open items.

| Feature | Reason and required behavior |
|---|---|
| First-run wizard | Create a business and named owner/admin only after the standalone database and API are ready. Establish unique local secrets and recover safely if setup is interrupted. Terminal connects to a server and signs in with a server account. |
| Runtime health, recovery and safe shutdown | Show database/API status, debounce state transitions, bound restart attempts, stop during update or maintenance, and use graceful Fastify and PostgreSQL shutdown plus WAL recovery. Show actionable errors for missing runtime, low disk space, and unsupported architecture. |
| Persistent Settings entry | Reuse the existing shell/header and Settings rail components. Keep Settings visible across interactive navigation and supported unauthenticated entry states with a limited surface. Print and exported documents exclude app chrome. |
| General | Business profile, language, theme and working date. Reuse existing rules and preferences. |
| Database | Show health, start/stop/restart, data location, port, test connection, backup now, restore, automatic schedule, last verified backup time, and maintenance state. Native calls and API check locally authenticated administrator permissions and step-up for destructive actions. Terminal displays server connection status and omits host operations. |
| Printing and hardware | Local printer selection, receipt width, sample receipt print, and keyboard-wedge scanner test. Preview uses the approved UI and never logs scan contents. |
| Performance | Lite-mode toggle and opt-in Windows login startup. Preserve prior performance budgets, hide/minimize handling, and the fidelity rules. Windows login launches under the current user. |
| Network | Standalone creates local data. Terminal connects to a trusted LAN API and can show connection loss without silently starting a local database. A separate LAN hosting control is explicit and restricted to a host admin. |
| Updates | Show installed/latest version and signed-update status. Pre-update snapshot and verified backup, recoverable migration, and data preservation. The release feed needs signing keys and release approval before activation. |
| Diagnostics and About | Administrator can export a locally generated, redacted zip of bounded logs and summary versions/status. No tokens, credentials, raw environment variables, customer records, raw PostgreSQL dumps, or telemetry. About shows Manav and database/server version. |
| Nightly backups and restore | Custom-format `pg_dump` with disk checks, checksum, retained PG version and archive metadata, atomic publish, retention, missed-run status, and a restore rehearsal. Also back up before upgrades and migrations. |
| Installer lifecycle | One x64 standalone/terminal installer plus an x86 terminal-only build, offline WebView2, normal per-user installation, IT silent flags, data-preserving upgrades, and explicit data choice at uninstall. |
| Intentional visual changes | Record approved branding, Settings and removed tax fields against the same screenshot fixture so other differences remain visible. Details are in [DEGRADATIONS.md](DEGRADATIONS.md). |

## Ideas pending separate approval

- Windows service or per-machine data deployment for a host expected to serve terminals while logged out. Approve this separately after verifying that a signed-in host and per-user maintenance tasks cannot meet the site requirements.
- Off-machine backup destinations, centralized fleet administration, and automatic discovery of LAN hosts.

## Implementation status

The Windows branch includes the shell, runtime supervision, optional LAN config, Settings controls, startup opt-in, diagnostics summary export and isolated backup restore path in source. Separate Database stop/start permissions, UI-managed firewall rules, update delivery, installer-time backups and interactive data deletion remain open. See [STATUS.md](STATUS.md) for verification by feature.

The Windows CI path now installs and uninstalls both packages under a disposable profile, verifies each installed shell architecture, and checks that x86 excludes local service binaries. It exercises x64 from the installed payload before publishing verified installers. The CI path remains unrun.
