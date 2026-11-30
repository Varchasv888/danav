# Manav baseline on your Windows PC

This runs the original ERP from the audited revision against a dedicated, synthetic PostgreSQL business. Use a separate local source copy from `danav-main.zip` at upstream revision `15bc6284155364ec004788910cf4d057ea24d4a4`. Copy the supplied `tools/windows-validation` directory into that copy. Leave the old product branding and GST screens in place for the before screenshots.

## Prerequisites

1. Use x64 Windows, a local NTFS path writable by your Windows user, Microsoft Edge or a supplied Chromium executable, and PowerShell 7.2 or newer. Run from a regular interactive desktop session. Use a clean source copy without `.env` files other than `.env.example`.
2. Install x64 Node.js 24 LTS and check `node -v` and `npm.cmd -v`. This checkout pins npm 11.13.0. If needed, update with `npm.cmd install --global npm@11.13.0 --fetch-retries=0` in a terminal allowed to write the npm installation.
3. If workspace links fail, open **Settings → System → Advanced → For developers** on current Windows 11 builds, or search Settings for **Developer Mode** on your version. Enable Developer Mode if permitted. Leave Device Portal and Device Discovery off. Open a new shell. The script separately tests a Windows junction, which npm uses, because Developer Mode alone does not resolve every `EPERM`.
4. Download the exact EDB 17.12-2 Windows x64 binaries ZIP and compare against EDB's checksum using `Get-FileHash -Algorithm SHA256 -LiteralPath <path>`. The script pins and rechecks the digest and requires valid Authenticode signatures for its downloaded executable and DLL payload before running anything. If a required signature is missing or invalid, stop and share the filename and signature status. A hash match alone does not meet the signature requirement. If Windows reports a missing CRT, verify/install the Microsoft x64 VC++ redistributable appropriate for this OS.
5. Run from the source root in a dedicated PowerShell process. The script uses generated disposable credentials, chooses independent loopback ports and stops the test processes on exit. Use an ordinary account. Older managed sessions may block junction creation, registry DNS, browser launch or bindings.

[EDB x64 ZIP](https://get.enterprisedb.com/postgresql/postgresql-17.12-2-windows-x64-binaries.zip) · [Vendor SHA-256](https://get.enterprisedb.com/postgresql/postgresql-17.12-2-windows-x64-binaries.zip.sha256) · [Windows Developer Mode](https://learn.microsoft.com/en-us/windows/apps/get-started/enable-your-device-for-development) · [Microsoft VC++ redistributable](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist)

```powershell
pwsh -NoProfile -File .\tools\windows-validation\Start-ManavBaseline.ps1 -PostgresZip "$env:USERPROFILE\Downloads\postgresql-17.12-2-windows-x64-binaries.zip"
```

Add `-ChromiumPath "C:\path\to\chrome.exe"` to use a specific Chromium executable. Add `-PauseForManualScreenshots` to capture extra pre-change workflows before shutdown. The script prints a fixture URL and disposable login when you explicitly opt into that pause. Keep those values local.

The script checks npm access, installs the lockfile, builds the shared domain and DB packages, starts the original API over loopback, seeds a synthetic business, builds the production UI and captures the six requested DPI and resolution combinations. It stores screenshots and a manifest in a unique fixture folder under `%LOCALAPPDATA%\ManavBaseline`. That folder also has local test data and runtime logs. Send the screenshots and manifest only. Include extra manual captures for native DPI, return and invoice dialogs, existing GST fields, and Settings workflows if those are absent from the automated matrix.

### If the run stops

| First failing step | What to check |
|---|---|
| Signature or hash | Compare the exact vendor filename and SHA-256. Send the signature status for the failing file. Do not execute an unverified binary. |
| Workspace junction or npm `EPERM` | Use a local NTFS path your Windows user owns and check the Windows policy for symlinks/junctions. Run the checklist outside the managed session. |
| npm `ENOTFOUND` or fetch failure | Verify registry DNS and any network proxy with `Resolve-DnsName registry.npmjs.org` and `npm.cmd ping --registry=https://registry.npmjs.org/`. |
| PostgreSQL launch | Check the fixture's local `postgres.log` for missing DLLs, permissions or a port race. Keep your existing service and data untouched. |
| Seed, Next build or browser capture | Share the failing step and a redacted error. Verify that the exact source snapshot is in use, the business is synthetic and Edge starts in the session. |

[Windows release acceptance script](../../WINDOWS_MANUAL_TEST.md) · [Build and packaging decisions](../../ARCHITECTURE.md)
