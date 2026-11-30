const fs = require("node:fs/promises");
const path = require("node:path");

const screens = [
  ["dashboard", "/dashboard"],
  ["pos-billing", "/pos/billing"],
  ["inventory-items", "/inventory/items"],
  ["sales-invoices", "/sales/invoices"],
  ["purchase-order-new", "/purchase/orders/new"],
  ["daily-sales", "/reports/daily-sales"],
  ["pos-settings", "/settings/pos"],
  ["print-receipt-sample", "/print/sample/receipt"],
  ["print-invoice-sample", "/print/sample/invoice"],
];

async function visit(page, base, route) {
  const response = await page.goto(new URL(route, base).href, { waitUntil: "load" });
  if (new URL(page.url()).origin !== base.origin) {
    throw new Error("The baseline application redirected outside its configured origin.");
  }
  if (!response?.ok()) {
    throw new Error(`${route} returned HTTP ${response?.status() ?? "unknown"}`);
  }
}

function onRoute(page, base, route) {
  return page.waitForURL((url) => url.origin === base.origin && url.pathname.replace(/\/$/, "") === route);
}

async function capture(page, output, name) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: path.join(output, `${name}.png`), animations: "disabled" });
}

async function run() {
  const {
    BASELINE_URL, BASELINE_LOGIN, BASELINE_PASSWORD, BASELINE_OUTPUT,
    BASELINE_CHROMIUM_PATH, BASELINE_FIXTURE_CONFIRMED,
    PLAYWRIGHT_CORE_PATH = "playwright-core",
  } = process.env;
  if (!BASELINE_URL || !BASELINE_LOGIN || !BASELINE_PASSWORD || BASELINE_FIXTURE_CONFIRMED !== "yes") {
    throw new Error("Set BASELINE_URL, BASELINE_LOGIN, BASELINE_PASSWORD and confirm the disposable fixture with BASELINE_FIXTURE_CONFIRMED=yes.");
  }
  const base = new URL(BASELINE_URL);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if (base.protocol !== "https:" && !(loopback && base.protocol === "http:")) {
    throw new Error("Use HTTPS for staging or HTTP on loopback.");
  }
  if (base.username || base.password || base.search || base.hash || base.pathname !== "/") {
    throw new Error("BASELINE_URL must be an origin without credentials.");
  }

  const outputRoot = path.resolve(BASELINE_OUTPUT ?? "baseline-captures");
  const output = path.join(outputRoot, new Date().toISOString().replace(/[:.]/g, "-"));
  await fs.mkdir(outputRoot, { recursive: true });
  await fs.mkdir(output);
  const { chromium } = require(PLAYWRIGHT_CORE_PATH);
  const browser = await chromium.launch(BASELINE_CHROMIUM_PATH
    ? { executablePath: BASELINE_CHROMIUM_PATH }
    : { channel: "msedge" });
  const captureManavSettings = process.env.BASELINE_MANAV_SETTINGS === "1";
  const manifest = {
    browser: browser.version(),
    origin: base.origin,
    expectedSourceRevision: process.env.BASELINE_REVISION ?? "15bc6284155364ec004788910cf4d057ea24d4a4",
    runs: [],
  };

  try {
    for (const [width, height] of [[1366, 768], [1920, 1080]]) {
      for (const scale of [1, 1.25, 1.5]) {
        const key = `${width}x${height}-${scale * 100}dpi`;
        const folder = path.join(output, key);
        await fs.mkdir(folder);
        const viewport = { width: Math.round(width / scale), height: Math.round(height / scale) };
        const context = await browser.newContext({
          viewport, deviceScaleFactor: scale, colorScheme: "light",
          locale: "en-IN", timezoneId: "Asia/Kolkata",
        });
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        const pageErrors = [];
        page.on("pageerror", (error) => pageErrors.push(error.name));

        try {
          await visit(page, base, "/dashboard");
          await onRoute(page, base, "/login");
          await capture(page, folder, "login");
          await page.getByLabel("Login ID", { exact: true }).fill(BASELINE_LOGIN);
          const realFailureCheck = width === 1366 && scale === 1;
          const loginEndpoint = new URL("/api/auth/local-login", base).href;
          // Keep the full run below the source API's sign-in limit.
          if (!realFailureCheck) {
            await page.route(loginEndpoint, (route) => route.fulfill({
              status: 401, json: { error: "invalid_credentials" },
            }));
          }
          await page.getByLabel("Password", { exact: true }).fill("Invalid baseline test input");
          await page.getByRole("button", { name: "Sign in", exact: true }).click();
          await page.getByText("Incorrect login ID or password.", { exact: true }).waitFor();
          await capture(page, folder, "login-error");
          if (!realFailureCheck) await page.unroute(loginEndpoint);
          await page.getByLabel("Password", { exact: true }).fill(BASELINE_PASSWORD);
          await page.getByRole("button", { name: "Sign in", exact: true }).click();
          await onRoute(page, base, "/dashboard");

          for (const [key, route] of screens) {
            await visit(page, base, route);
            await onRoute(page, base, route);
            if (key === "sales-invoices") await page.getByRole("heading", { name: "Sales invoices", exact: true }).waitFor();
            if (captureManavSettings && key === "pos-billing") await page.getByRole("link", { name: "Settings", exact: true }).waitFor();
            await capture(page, folder, key);
          }

          await visit(page, base, "/dashboard");
          if (captureManavSettings) {
            await page.getByRole("link", { name: "Settings", exact: true }).click();
            await onRoute(page, base, "/settings/manav");
            await page.getByRole("heading", { name: "Manav Settings", exact: true }).waitFor();
            await capture(page, folder, "manav-settings");
            await visit(page, base, "/dashboard");
          }
          await page.getByRole("button", { name: "Sign out", exact: true }).click();
          await onRoute(page, base, "/login");
          await visit(page, base, "/dashboard");
          await onRoute(page, base, "/login");
          if (pageErrors.length) throw new Error(`Uncaught page errors: ${pageErrors.join(", ")}`);
          manifest.runs.push({ key, viewport, deviceScaleFactor: scale, serverInvalidLoginChecked: realFailureCheck, status: "passed" });
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
    await fs.writeFile(path.join(output, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  }

  process.stdout.write(`Captured ${manifest.runs.length} viewport/DPI runs in ${output}\n`);
}

run().catch((error) => {
  process.stderr.write(`Baseline capture failed: ${error.message}\n`);
  process.exitCode = 1;
});
