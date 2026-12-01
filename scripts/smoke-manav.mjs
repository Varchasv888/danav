import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import readline from "node:readline";

const [, , runtimePath, resultsPath, mode] = process.argv;
const runtime = path.resolve(runtimePath);
const results = path.resolve(resultsPath);
const preparedFixture = process.env.MANAV_SMOKE_PREPARED_DIR;
if (preparedFixture && process.env.GITHUB_ACTIONS !== "true") {
  throw new Error("Installer-created fixture testing requires a disposable GitHub Actions runner.");
}
const fixture = preparedFixture ? path.resolve(preparedFixture) : await mkdtemp(path.join(tmpdir(), "manav-runtime-smoke-"));
const email = "tester-" + randomBytes(6).toString("hex") + "@example.test";
const password = randomBytes(30).toString("hex");
const report = [];
await mkdir(results, { recursive: true });
if (preparedFixture) {
  const [installedBuild, schemaBuild, pgVersion] = await Promise.all([
    readFile(path.join(runtime, "build-id.txt"), "utf8"),
    readFile(path.join(fixture, "schema-build.txt"), "utf8"),
    readFile(path.join(fixture, "postgres", "PG_VERSION"), "utf8"),
  ]);
  assert.ok(installedBuild.trim());
  assert.equal(schemaBuild.trim(), installedBuild.trim(), "The installer must prepare the schema for this build.");
  assert.equal(pgVersion.trim(), "17");
  await assert.rejects(readFile(path.join(fixture, "postgres", "postmaster.pid")), { code: "ENOENT" });
  report.push("The installer published a prepared, stopped PostgreSQL cluster.");
}

function command(exe, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { env: { ...process.env, ...env }, windowsHide: true, stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) => code === 0 ? resolve() : reject(new Error("Child exited " + code + " (" + args[0] + ").")));
  });
}

const startTime = performance.now();
const processHandle = spawn(path.join(runtime, "node", "node.exe"), [path.join(runtime, "supervisor.mjs"), fixture],
  { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
processHandle.stdin.on("error", () => {});
const closed = new Promise((resolve) => processHandle.once("close", (code, signal) => resolve({ code, signal })));
let startupError;
processHandle.once("error", (error) => { startupError = error; });
const lines = readline.createInterface({ input: processHandle.stdout });

async function startup() {
  const deadline = setTimeout(() => processHandle.kill(), 180000);
  try {
    for await (const line of lines) {
      const value = JSON.parse(line);
      if (value.error) throw new Error(value.error);
      if (value.url) return new URL(value.url);
    }
    throw startupError ?? new Error("Standalone runtime exited before readiness.");
  } finally { clearTimeout(deadline); }
}

let smokePassed = false;
try {
  const start = await startup();
  const origin = start.origin;
  assert.equal(start.pathname, "/signup");
  const setupPage = await fetch(start, { signal: AbortSignal.timeout(20000) });
  assert.equal(setupPage.status, 200);
  await setupPage.text();
  report.push("Startup to signup HTML response: " + Math.round(performance.now() - startTime) + " ms.");
  const key = new URLSearchParams(start.hash.slice(1)).get("setup");
  assert.ok(key, "Native bootstrap should supply an ephemeral setup token.");
  assert.equal((await fetch(origin + "/manav-health")).headers.get("x-manav-service"), "1");
  report.push("Supervisor, PostgreSQL, migrations and both sidecars became ready.");
  const unauthenticated = await fetch(origin + "/api/auth/me");
  assert.equal(unauthenticated.status, 401);
  const blockedSetup = await fetch(origin + "/api/auth/signup", {
    method: "POST", headers: { "content-type": "application/json", origin }, body: "{}",
  });
  assert.equal(blockedSetup.status, 403);
  const invalidSetup = await fetch(origin + "/api/auth/signup", {
    method: "POST", headers: { "content-type": "application/json", origin },
    body: JSON.stringify({
      name: "Disposable Owner", email, password, businessName: "Manav Disposable Baseline",
      desktopSetupKey: key, locale: "en-u-nu-latn", stateCode: "00", industry: "tiles",
    }),
  });
  assert.equal(invalidSetup.status, 400);
  const { issues } = await invalidSetup.json();
  assert.deepEqual(issues.map(({ path }) => path), ["stateCode"],
    "The formatted locale from released setup screens must be accepted.");
  report.push("Owner setup accepts English with the browser's Latin-digit locale extension.");
  await command(process.execPath, ["--import", "tsx", "apps/api/scripts/seed-demo.ts",
    "--url", origin + "/api", "--email", email, "--business", "Manav Disposable Baseline", "--years", "0"],
    { MANAV_SMOKE_SETUP_KEY: key, DEV_DEMO_PASSWORD: password });
  const login = await fetch(origin + "/api/auth/local-login", {
    method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  const session = login.headers.getSetCookie()[0];
  assert.ok(session && session.startsWith("vsid="));
  const cookie = session.split(";")[0];
  const me = await fetch(origin + "/api/auth/me", { headers: { cookie } });
  assert.equal(me.status, 200);
  const identity = await me.json();
  assert.equal(identity.role, "owner");
  assert.equal(identity.user.email, email);
  for (const [action, candidate, expected] of [["unlock", "incorrect fixture password", 400],
    ["unlock", password, 200], ["step-up", password, 200]]) {
    const response = await fetch(origin + "/api/auth/" + action, {
      method: "POST", headers: { "content-type": "application/json", cookie, origin },
      body: JSON.stringify({ password: candidate }),
    });
    assert.equal(response.status, expected, "Credential check failed: " + action);
  }
  report.push("First business and owner creation, restricted setup and database-account login passed.");
  report.push("The same database account passed unlock and step-up; unlock rejected a wrong password.");

  const billingSettings = await fetch(origin + "/api/pos/settings", { headers: { cookie } });
  assert.equal(billingSettings.status, 200);
  assert.equal((await billingSettings.json()).taxFreePricing, true);
  const bills = await fetch(origin + "/api/pos/bills", { headers: { cookie } });
  assert.equal(bills.status, 200);
  const seededBills = await bills.json();
  assert.ok(Array.isArray(seededBills) && seededBills.length > 0);
  for (const bill of seededBills) {
    assert.equal(bill.pricesIncludeTax, false);
    for (const field of ["cgst", "sgst", "cess"]) assert.equal(bill[field], "0.00");
    assert.deepEqual(bill.taxByRate, []);
  }
  report.push("A fresh Manav business posted POS bills with no GST or cess.");

  async function admin(action, payload = {}) {
    const response = await fetch(origin + "/api/desktop-control?action=" + action, {
      method: "POST", headers: { "content-type": "application/json", cookie, origin }, body: JSON.stringify(payload),
      signal: AbortSignal.timeout(120000),
    });
    assert.equal(response.status, 200, "Admin action failed: " + action);
    return response;
  }
  const noSession = await fetch(origin + "/api/desktop-control?action=backup", {
    method: "POST", headers: { "content-type": "application/json", origin }, body: "{}",
  });
  assert.equal(noSession.status, 401);
  assert.equal((await noSession.json()).error, "Sign in required.");
  const backup = await (await admin("backup")).json();
  assert.match(backup.sha256, /^[a-f0-9]{64}$/);
  const restore = await (await admin("restore", { file: backup.file })).json();
  assert.match(restore.restoredDatabase, /^manav_restore_[a-f0-9]+$/);
  const archive = Buffer.from(await (await admin("diagnostics")).arrayBuffer());
  assert.equal(archive.readUInt32LE(), 0x04034b50);
  report.push("Manual dump, SHA-256 and isolated restore rehearsal passed.");
  if (mode === "capture") {
    await command(process.execPath, ["tools/windows-validation/capture-web-baseline.cjs"], {
      BASELINE_URL: origin, BASELINE_LOGIN: email, BASELINE_PASSWORD: password,
      BASELINE_FIXTURE_CONFIRMED: "yes", BASELINE_OUTPUT: path.join(results, "candidate"),
      BASELINE_REVISION: process.env.MANAV_CANDIDATE_REVISION ?? "candidate", BASELINE_MANAV_SETTINGS: "1",
    });
    report.push("Candidate Chromium screenshots captured.");
  }
  smokePassed = true;
} catch (error) {
  report.push("FAILED: " + error.message);
  throw error;
} finally {
  processHandle.stdin.end("stop\n");
  const force = setTimeout(() => processHandle.kill(), 45000);
  const exit = await closed;
  clearTimeout(force);
  const stillPresent = await Promise.all(["runtime.json", "postgres/postmaster.pid"].map(async (file) => {
    try {
      await readFile(path.join(fixture, file));
      return true;
    } catch (error) {
      return error.code !== "ENOENT";
    }
  }));
  const stopped = exit.code === 0 && stillPresent.every((value) => !value);
  if (smokePassed) report.push(stopped ? "Supervisor exited cleanly and PostgreSQL removed its PID file."
    : "FAILED: Supervisor or PostgreSQL did not stop cleanly.");
  await writeFile(path.join(results, "smoke.txt"), report.join("\n") + "\n");
  if (smokePassed) assert.ok(stopped, "Manav shutdown was incomplete.");
}
