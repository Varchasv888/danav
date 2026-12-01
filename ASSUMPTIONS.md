# Manav assumptions

- The source import of upstream `15bc6284155364ec004788910cf4d057ea24d4a4` is the visual baseline. A detached worktree and the candidate produced Linux Chromium captures from one-year synthetic fixtures. Native WebView2 comparison still requires Windows.
- The first release uses Next SSR and real database credentials. The legacy login route remains addressable. Prior environment-only logins require a real account/password reset.
- One installer edition per Windows user. x64 Standalone owns data in `%LOCALAPPDATA%\Manav`; x86 Terminal needs a trusted HTTPS host and ships without a local runtime.
- LAN is off by default. Host operators provide a private interface, trusted TLS certificate and scoped firewall rule explicitly. The app stays open on the serving PC.
- Backups run while the app is available and catch up at launch. Restore rehearsals create a separate DB. Data is retained at uninstall and no production data was migrated.
- Manav will launch with a fresh business. Enter prices directly. Legacy catalogue conversion and migration of old business data are outside this release scope. Existing Flutter offline POS is unported.
- Release signing keys, LAN certificates and target-class Windows measurements were not provided.
