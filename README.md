# Manav ERP

Manav provides sales, POS, inventory, purchasing, accounting and payroll. This checkout includes Windows release source. See [STATUS.md](STATUS.md) for completed work and release gaps.

## Build on Windows

If you downloaded the source archive, extract it and run `git clone --branch desktop/windows-tauri .\Manav-Windows-Source.bundle .\manav` from the extracted directory. Use the new `manav` checkout for the build.

From the repository root in PowerShell 7.2+ on x64 Windows:

```powershell
pwsh -NoProfile -File .\scripts\build-windows.ps1
```

A checkout with the portable Rust toolchain can add `-RustToolchainDirectory G:\manav\build-toolchain` to use that installation without changing the system PATH. If junction creation is denied, run from a regular PowerShell session and a writable local NTFS checkout. The script checks Node 24, Git, Rust MSVC x64/i686, Visual Studio C++ and WebView2. It writes setup executables and a results directory to `dist`. The [Windows CI workflow](.github/workflows/windows-build.yml) also installs and uninstalls both packages in a disposable Windows profile. It publishes installation executables only if that job succeeds. Build and smoke logs are uploaded on failure as well.

| Planned artifact | Contents |
|---|---|
| `Manav-Standalone-x64-Setup.exe` | Tauri/WebView2 shell, Next SSR, Fastify and PostgreSQL 17. First launch creates the owner and business. |
| `Manav-Terminal-x86-Setup.exe` | Tauri/WebView2 terminal connecting to a trusted HTTPS Manav server. The vendor-supported Windows PostgreSQL bundle is x64. |

Standalone uses loopback until explicitly configured for LAN. To enable LAN, put a trusted matching `lan-cert.pem`, `lan-key.pem` and `lan.json` in `%LOCALAPPDATA%\Manav`. Example `lan.json`:

```json
{ "enabled": true, "bind": "192.168.1.20", "origin": "https://manav.example.test:9443" }
```

Use the host's actual private IP and certificate hostname. Restart Manav. Configure the firewall for the private interface and local subnet only. PostgreSQL stays on loopback.

Manav is planned for a fresh business and fresh data. The current branch implements tax-free counter pricing in Standalone. Full application and schema tax removal is tracked in [STATUS.md](STATUS.md).

For web development, use `npm ci`, an explicitly configured disposable `DATABASE_URL` and `DATABASE_OWNER_URL`, and `API_URL` for the web app. See [TESTING.md](TESTING.md) and the [Windows acceptance script](WINDOWS_MANUAL_TEST.md).

[Architecture](ARCHITECTURE.md) · [Assumptions](ASSUMPTIONS.md) · [Features](FEATURES.md) · [Tax scope](GST_REMOVAL_REPORT.md) · [Performance](PERF_REPORT.md)
