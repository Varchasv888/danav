import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import readline from "node:readline";

const [, , runtimePath, resultsPath, mode] = process.argv;
const runtime = path.resolve(runtimePath);
const results = path.resolve(resultsPath);
const fixture = await mkdtemp(path.join(tmpdir(), "manav-runtime-smoke-"));
const email = "tester-" + randomBytes(6).toString("hex") + "@example.test";
const password = randomBytes(30).toString("hex");
const report = [];
await mkdir(results, { recursive: true });

function command(exe, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { env: { ...process.env, ...env }, windowsHide: true, stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) => code === 0 ? resolve() : reject(new Error("Child exited " + code + " (" + args[0] + ").")));
  });
}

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

async function testCatalogueRehearsal(origin, cookie, archive) {
  assert.match(archive, /^\d{4}-[\dTZ-]+-manual\.dump$/);
  const protectedFile = await readFile(path.join(fixture, "secrets.dpapi"));
  // Read only the temporary fixture credentials encrypted by this smoke process.
  const protectedResult = spawnSync(process.env.MANAV_SHELL_EXE, ["--dpapi", "Unprotect"], {
    input: protectedFile, windowsHide: true, timeout: 15000,
  });
  assert.equal(protectedResult.status, 0, "Unable to open the synthetic fixture credentials.");
  const ownerPassword = JSON.parse(protectedResult.stdout).owner;
  assert.match(ownerPassword, /^[0-9a-f]{64}$/);
  const status = await fetch(origin + "/api/desktop-control", { headers: { cookie } });
  assert.equal(status.status, 200);
  const { pgPort } = await status.json();
  assert.ok(Number.isInteger(pgPort) && pgPort >= 1024 && pgPort <= 65535);

  function psql(database, args, environment = {}) {
    const command = path.join(runtime, "postgres", "bin", "psql.exe");
    const result = spawnSync(command, ["-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1",
      "-h", "127.0.0.1", "-p", String(pgPort), "-U", "manav_owner", "-d", database, ...args], {
      encoding: "utf8", windowsHide: true, timeout: 120000,
      env: { ...process.env, PGPASSWORD: ownerPassword, ...environment },
    });
    assert.equal(result.status, 0, "Synthetic catalogue SQL failed.");
    return result.stdout.trim();
  }

  const clone = "manav_tax_test_" + randomBytes(6).toString("hex");
  psql("postgres", ["-c", "CREATE DATABASE " + clone]);
  const restoreCommand = path.join(runtime, "postgres", "bin", "pg_restore.exe");
  await command(restoreCommand, ["-h", "127.0.0.1", "-p", String(pgPort), "-U", "manav_owner",
    "--exit-on-error", "--single-transaction", "-d", clone, path.join(fixture, "backups", archive)],
    { PGPASSWORD: ownerPassword });
  const itemId = psql(clone, ["-c", "select id from public.items order by id limit 1"]);
  assert.match(itemId, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
  psql(clone, ["-c", "update public.items set sale_rate = 118 where id = '" + itemId + "'"]);
  const callRehearsal = (file) => psql(clone, ["-f", path.join("packages", "db", "manav-tax-rehearsal", file)],
    { PGOPTIONS: "-c manav.allow_tax_rehearsal=yes" });
  const testPrice = (expected) => assert.equal(
    psql(clone, ["-c", "select sale_rate from public.items where id = '" + itemId + "'"]), expected);
  callRehearsal("prepare.sql");
  psql(clone, ["-c", "insert into manav_tax_rehearsal.catalogue (item_id, company_id, original_sale_rate, effective_rate, assessed_on, reason)" +
    " select id, company_id, sale_rate, 18, current_date, 'Manav synthetic installer smoke' from public.items where id = '" + itemId + "'"]);
  callRehearsal("apply-prices.sql");
  testPrice("100.0000");
  callRehearsal("apply-prices.sql");
  testPrice("100.0000");
  callRehearsal("revert-prices.sql");
  testPrice("118.0000");
}

let smokePassed = false;
try {
  const start = await startup();
  const origin = start.origin;
  assert.equal(start.pathname, "/signup");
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
  await testCatalogueRehearsal(origin, cookie, backup.file);
  report.push("On a separate database, catalogue conversion 118.0000 to 100.0000 was idempotent and restored 118.0000.");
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
