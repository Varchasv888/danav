# Pre-change web baseline and Windows validation

The browser harness runs against an already running exact-revision web app and a disposable account. It captures 8 representative authenticated screens plus sign-in and invalid credentials in the six requested viewport and DPI combinations. It checks the protected-route redirect, invalid and valid sign-in, loaded page routes and sign-out. One bad login reaches the real API; the other five capture that error state with a controlled response to avoid the API rate limit. Use the [manual acceptance script](../../WINDOWS_MANUAL_TEST.md) for additional screens, states, real hardware and verification of the desktop candidate.

## Start the original web application

Obtain upstream commit `15bc6284155364ec004788910cf4d057ea24d4a4`. In a Windows environment with network access to npm, Node 24+, npm 11, an active Docker engine and writable workspace link support:

```powershell
npm ci
Copy-Item -LiteralPath .env.example -Destination .env
npm run db:up
npm run db:migrate
npm run dev -w @varchasv/api
```

Start the web server in a second terminal. For a release baseline, prefer the production build.

```powershell
$env:API_URL = 'http://localhost:4100'
$env:NEXT_TELEMETRY_DISABLED = '1'
npm run build -w @varchasv/web
npm run start -w @varchasv/web
```

Configure the demo fixture and account on this isolated backend before running the capture. The frontend's sign-in posts to `/auth/local-login`. The database seed alone supplies ordinary accounts, so obtain a disposable local-login identity with the intended seeded membership from the test environment owner. A plain-HTTP test API must allow non-Secure cookies in its isolated environment. Avoid using production data, credentials or the committed fallback passwords.

## Capture

```powershell
$baselineTools = Join-Path $env:TEMP 'varchasv-baseline-tools'
npm install --prefix $baselineTools --no-save --no-package-lock playwright-core@1.49.0
$env:PLAYWRIGHT_CORE_PATH = Join-Path $baselineTools 'node_modules/playwright-core'
$env:BASELINE_URL = 'http://localhost:3100'
$env:BASELINE_FIXTURE_CONFIRMED = 'yes'
$env:BASELINE_LOGIN = '<test account email>'
$securePassword = Read-Host 'Disposable password' -AsSecureString
$env:BASELINE_PASSWORD = [Net.NetworkCredential]::new('', $securePassword).Password
try { node tools/windows-validation/capture-web-baseline.cjs }
finally {
  Remove-Item Env:BASELINE_PASSWORD,Env:BASELINE_LOGIN,Env:BASELINE_FIXTURE_CONFIRMED
}
```

The script starts Microsoft Edge in headless Chromium mode. Set `BASELINE_CHROMIUM_PATH` if it is installed somewhere nonstandard. It writes screenshots and a manifest to a new timestamped directory. Set `BASELINE_OUTPUT` to control the parent directory. These emulated device-scale captures cover matching CSS viewport widths, but still need the native DPI and app-window tests in the manual script.

Desktop build and installer commands cannot be verified until the Tauri source and export target are implemented. The intended Windows release prerequisites are MSVC C++ Build Tools, Windows SDK, pinned Rust/Cargo and Tauri, and access to package registries and the Evergreen WebView2 offline installer. The intended Tauri target triples are `x86_64-pc-windows-msvc` and `i686-pc-windows-msvc`. Install both via `rustup target add x86_64-pc-windows-msvc i686-pc-windows-msvc` on the build machine and include the Visual Studio x64/x86 C++ component. The localhost web commands above are current repository entry points; the release pipeline will invoke the pinned Tauri CLI separately with `--target` for each architecture. See [ARCHITECTURE.md](../../ARCHITECTURE.md).
