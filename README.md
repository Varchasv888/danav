# Manav ERP

Manav provides sales, POS, inventory, purchasing, accounting and payroll. This checkout includes Windows release source. See [STATUS.md](STATUS.md) for completed work and release gaps.

## Build on Windows

If you downloaded the source archive, extract it and run `git clone --branch desktop/windows-tauri .\Manav-Windows-Source.bundle .\manav` from the extracted directory. Use the new `manav` checkout for the build.

From the repository root in PowerShell 7.2+ on x64 Windows:

```powershell
pwsh -NoProfile -File .\scripts\build-windows.ps1
```

Use `-PreflightOnly` to run the prerequisite checks without starting a build. A checkout with the portable Rust toolchain can add `-RustToolchainDirectory G:\manav\build-toolchain` to use that installation. For a local build, open PowerShell 7 directly in a writable local NTFS checkout. If preflight reports a junction permissions error with Developer Mode off, run `Start-Process ms-settings:developers` and enable Developer Mode if your device policy permits. [Windows Developer Mode settings](https://learn.microsoft.com/en-us/windows/advanced-settings/developer-mode)

### Build on GitHub Actions

Push this branch to your GitHub repository as `desktop/windows-tauri`. That push starts **Manav Windows installers**. The [Windows runner](.github/workflows/windows-build.yml) builds and smoke-tests both installers. The run publishes **Manav-Windows-Installers** after success. **Manav-Windows-Screenshots** contains the available baseline and candidate browser captures. **Manav-Windows-Results** contains the build log, test output and result summaries, including those produced before a failed step.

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
