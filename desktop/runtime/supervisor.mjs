import { execFile, spawn } from "node:child_process";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, mkdir, open, readFile, readdir, rename, rm, stat, statfs, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { lanConfig, startLan } from "./lan.mjs";
import { diagnosticsZip } from "./diagnostics.mjs";
import { createServer as createPortProbe } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";

const root = path.dirname(fileURLToPath(import.meta.url));
const data = process.argv[2];
const prepare = process.argv[3] === "--prepare";
if (!data || !path.isAbsolute(data)) throw new Error("A private, absolute data directory is required.");
const cluster = path.join(data, "postgres");
const backups = path.join(data, "backups");
const logs = path.join(data, "logs");
const pg = (command) => path.join(root, "postgres", "bin", command + ".exe");
const shellExe = process.env.MANAV_SHELL_EXE ?? path.join(root, "..", "manav.exe");
const windows = process.env.SystemRoot ?? "C:\\Windows";
const node = process.execPath;
const appRole = "varchasv_app";
const owner = "manav_owner";
const database = "varchasv";
const envBase = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  /^(systemroot|windir|path|temp|tmp|localappdata|appdata|userprofile|comspec|systemdrive|pathext)$/i.test(name)));
const random = () => randomBytes(32).toString("hex");
const bootKey = random();
const setupKey = random();
const controlKey = random();
const manifest = path.join(data, "runtime.json");
const schemaMarker = path.join(data, "schema-build.txt");
let lan, lanSettings;
let secrets, dbPort, apiPort, webPort, control, api, web, logStream;
let stopping = false, databaseStarted = false, pgStartedOnce = false, task, stage = "starting";
let lastBackup = null;
let lastNightlyAttempt = "";
let backupSchedule = true;

const exists = (file) => access(file).then(() => true, () => false);
const local = (port) => "http://127.0.0.1:" + port;
const tell = (value) => process.stdout.write(JSON.stringify(value) + "\n");
const note = (message) => logStream?.write(new Date().toISOString() + " " + message + "\n");

async function atomic(file, contents) {
  const temporary = file + "." + randomBytes(6).toString("hex");
  await writeFile(temporary, contents, { flag: "wx", mode: 0o600 });
  try { await rename(temporary, file); }
  finally { await rm(temporary, { force: true }); }
}

function run(command, args, { input, env = {}, timeout = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(command, args, {
      windowsHide: true, env: { ...envBase, ...env }, timeout, maxBuffer: 1024 * 1024,
    }, (error, stdout) => error
      ? reject(new Error(path.basename(command) + " failed (" + (error.code ?? "unknown") + ")."))
      : resolve(stdout.trim()));
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });
}

function newPort(preferred = 0) {
  return new Promise((resolve, reject) => {
    const server = createPortProbe();
    server.once("error", reject);
    server.listen(preferred, "127.0.0.1", () => {
      const { port } = server.address();
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

async function dpapi(mode, input) {
  if (!shellExe || !path.isAbsolute(shellExe)) throw new Error("The native Manav DPAPI helper is unavailable.");
  return new Promise((resolve, reject) => {
    const child = spawn(shellExe, ["--dpapi", mode], {
      windowsHide: true, env: envBase, stdio: ["pipe", "pipe", "ignore"],
    });
    const parts = [];
    const timer = setTimeout(() => child.kill(), 15000);
    child.stdout.on("data", (part) => parts.push(part));
    child.stdin.on("error", () => {});
    child.once("error", reject);
    child.once("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(parts));
      else reject(new Error("Windows DPAPI operation failed."));
    });
    child.stdin.end(input);
  });
}

async function loadSecrets() {
  const file = path.join(data, "secrets.dpapi");
  if (await exists(file)) return JSON.parse(await dpapi("Unprotect", await readFile(file)));
  if (await exists(path.join(cluster, "PG_VERSION"))) throw new Error("Database credentials are missing.");
  const value = { owner: random(), app: random(), api: randomBytes(32).toString("base64") };
  await atomic(file, await dpapi("Protect", Buffer.from(JSON.stringify(value))));
  return value;
}

const dbArgs = ["-h", "127.0.0.1"];
const connection = (role = owner) => [...dbArgs, "-p", String(dbPort), "-U", role];
const dbEnv = (role = owner) => ({ PGPASSWORD: role === owner ? secrets.owner : secrets.app });
const dbUrl = (role) => "postgres://" + role + ":" + (role === owner ? secrets.owner : secrets.app) +
  "@127.0.0.1:" + dbPort + "/" + database;

async function sql(query, name = database) {
  return run(pg("psql"), [...connection(), "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-d", name],
    { input: query + "\n", env: dbEnv() });
}

async function startDatabase() {
  const initialized = await exists(path.join(cluster, "PG_VERSION"));
  const needsProvisioning = !initialized || !await exists(schemaMarker);
  if (!initialized) {
    if (await exists(cluster)) throw new Error("An incomplete database directory requires recovery.");
    const pending = path.join(data, "initializing-" + randomBytes(6).toString("hex"));
    const passwordFile = path.join(data, "init-" + randomBytes(6).toString("hex") + ".tmp");
    await writeFile(passwordFile, secrets.owner, { flag: "wx", mode: 0o600 });
    try {
      await run(pg("initdb"), ["-D", pending, "-U", owner, "--pwfile=" + passwordFile,
        "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C"], { timeout: 120000 });
      await rename(pending, cluster);
      await rm(schemaMarker, { force: true });
    } finally { await rm(passwordFile, { force: true }); }
  }
  if (await exists(path.join(cluster, "postmaster.pid"))) {
    const running = await run(pg("pg_ctl"), ["-D", cluster, "status"]).then(() => true, () => false);
    if (running) await run(pg("pg_ctl"), ["-D", cluster, "-m", "fast", "-w", "-t", "25", "stop"]);
  }
  const tuning = [
    "listen_addresses=127.0.0.1", "unix_socket_directories=", "port=" + dbPort, "shared_buffers=32MB",
    "work_mem=2MB", "maintenance_work_mem=32MB", "autovacuum_work_mem=16MB",
    "max_connections=12", "autovacuum_max_workers=2", "min_wal_size=64MB",
    "max_wal_size=256MB", "fsync=on", "full_page_writes=on", "synchronous_commit=on",
    "autovacuum=on", "password_encryption=scram-sha-256",
  ];
  const pgLog = path.join(logs, "postgres.log");
  if ((await stat(pgLog).catch(() => null))?.size > 4 * 1024 * 1024) {
    await rename(pgLog, path.join(logs, "postgres.previous.log"));
  }
  const startArgs = ["-D", cluster, "-l", pgLog, "-o",
    tuning.map((setting) => "-c " + setting).join(" "), "-w", "-t", "40", "start"];
  // The Windows postmaster inherits pipe handles from pg_ctl and can keep execFile open.
  await new Promise((resolve, reject) => {
    const startup = spawn(pg("pg_ctl"), startArgs, {
      windowsHide: true, env: envBase, stdio: "ignore", signal: AbortSignal.timeout(45000),
    });
    startup.once("error", reject);
    startup.once("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error("PostgreSQL could not start. See " + pgLog + " for details."));
    });
  });
  databaseStarted = true;
  pgStartedOnce = true;
  if (!needsProvisioning) return;
  if (await sql("SELECT 1 FROM pg_roles WHERE rolname = '" + appRole + "';", "postgres") !== "1") {
    await sql("CREATE ROLE " + appRole + " LOGIN PASSWORD '" + secrets.app + "' NOSUPERUSER NOBYPASSRLS;", "postgres");
  }
  if (await sql("SELECT 1 FROM pg_database WHERE datname = '" + database + "';", "postgres") !== "1") {
    await sql("CREATE DATABASE " + database + ";", "postgres");
  }
  await sql("CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE EXTENSION IF NOT EXISTS pg_trgm;");
}

async function stopDatabase() {
  if (!databaseStarted && !await exists(path.join(cluster, "postmaster.pid"))) return;
  await run(pg("pg_ctl"), ["-D", cluster, "-m", "fast", "-w", "-t", "25", "stop"]);
  databaseStarted = false;
}

async function digest(file) {
  const hash = createHash("sha256");
  for await (const part of createReadStream(file)) hash.update(part);
  return hash.digest("hex");
}

async function backup(reason) {
  const disk = await statfs(backups, { bigint: true });
  const bytes = BigInt(await sql("select pg_database_size(current_database());"));
  if (disk.bavail * disk.bsize < bytes * 2n + 128n * 1024n * 1024n) {
    throw new Error("Not enough disk space for a verified backup.");
  }
  const id = new Date().toISOString().replace(/[:.]/g, "-") + "-" + reason;
  const dump = path.join(backups, id + ".dump");
  const pending = dump + ".part";
  try {
    await run(pg("pg_dump"), [...connection(), "-Fc", "-f", pending, database],
      { env: dbEnv(), timeout: 30 * 60 * 1000 });
    await run(pg("pg_restore"), ["--list", pending]);
    const sha256 = await digest(pending);
    await rename(pending, dump);
    lastBackup = { file: path.basename(dump), sha256, at: new Date().toISOString() };
    await atomic(dump + ".json", JSON.stringify(lastBackup));
    const nightly = (await readdir(backups)).filter((name) => name.endsWith("-nightly.dump.json")).sort().reverse();
    for (const expired of nightly.slice(7)) {
      await rm(path.join(backups, expired), { force: true });
      await rm(path.join(backups, expired.slice(0, -5)), { force: true });
    }
    return lastBackup;
  } finally { await rm(pending, { force: true }); }
}

async function restoreToNewDatabase(name) {
  if (typeof name !== "string" || !/^\d{4}-[\dTZ-]+-(?:nightly|manual|upgrade)\.dump$/.test(name)) {
    throw new Error("Choose a verified Manav backup.");
  }
  const file = path.join(backups, name);
  const meta = JSON.parse(await readFile(file + ".json", "utf8"));
  if (await digest(file) !== meta.sha256) throw new Error("Backup checksum verification failed.");
  const target = "manav_restore_" + randomBytes(5).toString("hex");
  await sql("CREATE DATABASE " + target + ";", "postgres");
  await run(pg("pg_restore"), [...connection(), "--exit-on-error", "--single-transaction", "-d", target, file],
    { env: dbEnv(), timeout: 30 * 60 * 1000 });
  if (await sql("select to_regclass('public.users') is not null;", target) !== "t") {
    throw new Error("Restored database does not contain the expected schema.");
  }
  return { restoredDatabase: target };
}

async function migrate(version) {
  if (await sql("select to_regclass('public.users') is not null;") === "t") await backup("upgrade");
  await run(node, [path.join(root, "api", "migrate.mjs")], {
    env: { DATABASE_OWNER_URL: dbUrl(owner) }, timeout: 120000,
  });
  await sql("ALTER TABLE sessions ADD COLUMN IF NOT EXISTS local_role varchar(10);");
  await atomic(schemaMarker, version);
}

function startNode(entry, env, ipc = false) {
  const child = spawn(node, [entry], {
    cwd: path.dirname(entry), windowsHide: true, env: { ...envBase, NODE_ENV: "production", ...env },
    stdio: ipc ? ["ignore", "ignore", "ignore", "ipc"] : "ignore",
  });
  child.on("error", () => note(path.basename(entry) + " could not start"));
  return child;
}

async function reached(url, child, headers = {}) {
  const started = performance.now();
  while (!stopping && performance.now() - started < 45000) {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) break;
    if (await healthy(url, headers)) return;
    await wait(performance.now() - started < 4000 ? 100 : 400);
  }
  throw new Error("Service failed readiness: " + new URL(url).pathname);
}

async function healthy(url, headers = {}) {
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(2500) });
    await response.body?.cancel();
    return response.ok;
  } catch { return false; }
}

const apiHeaders = { "x-manav-internal": bootKey };
async function startApi() {
  api = startNode(path.join(root, "api", "server.mjs"), {
    API_PORT: String(apiPort), APP_DATABASE_URL: dbUrl(appRole), WEB_ORIGIN: [local(webPort), lanSettings?.origin.origin].filter(Boolean).join(","),
    COOKIE_SECURE: "false", SECRETS_KEY: secrets.api, DB_POOL_MAX: "4",
    MANAV_DESKTOP_API_KEY: bootKey, MANAV_DESKTOP_SETUP_KEY: setupKey,
  }, true);
  await reached(local(apiPort) + "/manav-ready", api, apiHeaders);
}

async function startApps() {
  const apiReady = startApi();
  web = startNode(path.join(root, "next", "apps", "web", "server.js"), {
    HOSTNAME: "127.0.0.1", PORT: String(webPort), API_URL: local(apiPort),
    MANAV_DESKTOP_API_KEY: bootKey, MANAV_LAN_ORIGIN: lanSettings?.origin.origin ?? "", NEXT_TELEMETRY_DISABLED: "1",
    MANAV_CONTROL_URL: local(control.address().port), MANAV_CONTROL_KEY: controlKey,
  });
  await Promise.all([apiReady, reached(local(webPort) + "/manav-health", web)]);
}

async function stopChild(child, graceful) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exit = new Promise((resolve) => child.once("exit", resolve));
  if (graceful && child.connected) {
    child.send("stop", () => {});
    await Promise.race([exit, wait(3500)]);
  }
  if (child.exitCode === null && child.signalCode === null) child.kill();
  await Promise.race([exit, wait(2000)]);
}

async function stopApps() {
  await stopChild(web, false);
  await stopChild(api, true);
}

const startupKey = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const registry = path.join(windows, "System32", "reg.exe");
async function startOnLogin() {
  return run(registry, ["query", startupKey, "/v", "Manav"]).then(() => true, () => false);
}

async function status() {
  return { stage, data, autoStart: await startOnLogin(), pgPort: dbPort, databaseVersion: "17", version: "0.1.0",
    backupSchedule, lastBackup, lanOrigin: lanSettings?.origin.origin ?? null, backups: (await readdir(backups))
      .filter((name) => name.endsWith(".dump.json")).map((name) => name.slice(0, -5)).sort().reverse() };
}

async function exclusive(fn) {
  if (stopping || task || stage !== "ready") throw new Error("Manav is busy or shutting down.");
  task = Promise.resolve().then(fn);
  try { return await task; } finally { task = undefined; }
}

function keyMatches(received) {
  return typeof received === "string" && Buffer.byteLength(received) === Buffer.byteLength(controlKey)
    && timingSafeEqual(Buffer.from(received), Buffer.from(controlKey));
}

async function startControl() {
  control = createServer(async (request, response) => {
    const send = (code, body) => {
      response.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
      response.end(JSON.stringify(body));
    };
    if (!keyMatches(request.headers["x-manav-control"])) return send(401, { error: "unauthorized" });
    try {
      if (request.method === "GET" && request.url === "/status") return send(200, await status());
      if (request.method !== "POST") return send(405, { error: "method_not_allowed" });
      let body = "";
      for await (const part of request) {
        body += part;
        if (body.length > 4096) return send(413, { error: "request_too_large" });
      }
      const args = JSON.parse(body || "{}");
      if (request.url === "/diagnostics") {
        const summary = { stage, version: "0.1.0", postgres: "17", os: process.platform, arch: process.arch,
          lastBackup: lastBackup?.at ?? null, services: { web: web?.exitCode === null, api: api?.exitCode === null } };
        const archive = diagnosticsZip("runtime.json", JSON.stringify(summary, null, 2));
        response.writeHead(200, { "content-type": "application/zip", "content-disposition": "attachment; filename=manav-diagnostics.zip", "cache-control": "no-store" });
        return response.end(archive);
      }
      const result = await exclusive(async () => {
        switch (request.url) {
          case "/backup": return await backup("manual");
          case "/restore": return await restoreToNewDatabase(args.file);
          case "/schedule":
            if (typeof args.enabled !== "boolean") throw new Error("Invalid backup schedule setting.");
            await atomic(path.join(data, "backup-enabled.txt"), String(args.enabled));
            backupSchedule = args.enabled;
            return await status();
          case "/autostart":
            if (typeof args.enabled !== "boolean" || !shellExe || !path.isAbsolute(shellExe) ||
                path.basename(shellExe).toLowerCase() !== "manav.exe") throw new Error("The installed Manav shell is required.");
            if (args.enabled) await run(registry, ["add", startupKey, "/v", "Manav", "/t", "REG_SZ", "/d", '"' + shellExe + '"', "/f"]);
            else if (await startOnLogin()) await run(registry, ["delete", startupKey, "/v", "Manav", "/f"]);
            return await status();
          case "/test": return { connected: await sql("SELECT 1;") === "1" };
          case "/restart":
            // Keep Next available while restarting the backend. The request must finish before
            // the server is eligible for health-triggered restart.
            await stopChild(api, true);
            await stopDatabase();
            await startDatabase();
            await startApi();
            await publishRuntime();
            return { restarting: true };
          default: throw new Error("Unknown Manav operation.");
        }
      });
      send(200, result);
    } catch (error) { send(409, { error: error.message }); }
  });
  await new Promise((resolve, reject) => {
    control.once("error", reject);
    control.listen(0, "127.0.0.1", resolve);
  });
}

async function cleanup() {
  if (prepare && !logStream) return;
  if (task) await Promise.race([task.catch(() => {}), wait(9000)]);
  control?.close();
  lan?.close();
  await stopApps();
  if (pgStartedOnce || await exists(path.join(cluster, "postmaster.pid"))) {
    await stopDatabase().catch(() => note("Database shutdown did not complete"));
  }
  await rm(manifest, { force: true });
  logStream?.end();
}

function requestStop() { stopping = true; }
if (!prepare) {
  process.stdin.on("data", requestStop);
  process.stdin.on("end", requestStop);
  process.stdin.resume();
}
process.on("SIGTERM", requestStop);
process.on("SIGINT", requestStop);

async function publishRuntime() {
  await atomic(manifest, JSON.stringify({ url: local(webPort), webPid: web.pid, apiPid: api.pid }));
}

async function main() {
  if (prepare && await exists(path.join(cluster, "PG_VERSION"))) return;
  await Promise.all([mkdir(logs, { recursive: true }), mkdir(backups, { recursive: true })]);
  const logFile = path.join(logs, "supervisor.log");
  if ((await stat(logFile).catch(() => null))?.size > 1024 * 1024) {
    await rename(logFile, path.join(logs, "supervisor.previous.log"));
  }
  logStream = createWriteStream(logFile, { flags: "a" });
  logStream.on("error", () => {});
  const version = (await readFile(path.join(root, "build-id.txt"), "utf8")).trim();
  if (!version) throw new Error("The Manav runtime build ID is missing.");
  secrets = await loadSecrets();
  if (prepare) {
    dbPort = await newPort();
    await startDatabase();
    await migrate(version);
    const ports = new Set([dbPort]);
    while (ports.size < 3) ports.add(await newPort());
    [, webPort, apiPort] = ports;
    await startControl();
    await startApps();
    for (const screen of ["/signup", "/login"]) {
      const response = await fetch(local(webPort) + screen, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error("Could not prepare the Manav startup page.");
      await response.text();
    }
    await stopApps();
    await stopDatabase();
    tell({ prepared: true });
    return;
  }
  lanSettings = await lanConfig(data);
  backupSchedule = await readFile(path.join(data, "backup-enabled.txt"), "utf8").catch(() => "true") !== "false";
  const previousBackup = (await readdir(backups)).filter((name) => name.endsWith(".dump.json")).sort().at(-1);
  if (previousBackup) lastBackup = JSON.parse(await readFile(path.join(backups, previousBackup), "utf8"));
  const portFile = path.join(data, "web-port.txt");
  const existingPort = Number(await readFile(portFile, "utf8").catch(() => ""));
  const preferredPort = Number.isInteger(existingPort) && existingPort > 1023 && existingPort <= 65535 ? existingPort : 0;
  webPort = await newPort(preferredPort).catch(() => newPort());
  await atomic(portFile, String(webPort));
  const ports = new Set([webPort]);
  while (ports.size < 3) ports.add(await newPort());
  [, dbPort, apiPort] = ports;
  const started = performance.now();
  const dbReady = async () => {
    await startDatabase();
    note("PostgreSQL ready ms: " + Math.round(performance.now() - started));
    return await sql("select exists(select 1 from users);") === "f";
  };
  let setup;
  try {
    const currentSchema = await readFile(schemaMarker, "utf8").catch(() => "") === version &&
      await exists(path.join(cluster, "PG_VERSION"));
    if (currentSchema) {
      // Existing schema allows HTTP processes to start while PostgreSQL acquires its listener.
      const appReady = startControl().then(startApps);
      const [database, services] = await Promise.allSettled([dbReady(), appReady]);
      if (database.status === "rejected") throw database.reason;
      if (services.status === "rejected") throw services.reason;
      setup = database.value;
    } else {
      await startDatabase();
      if (stopping) return;
      await migrate(version);
      setup = await sql("select exists(select 1 from users);") === "f";
      await startControl();
      await startApps();
    }
  } finally {
    note("Startup processes settled ms: " + Math.round(performance.now() - started));
  }
  lan = await startLan(lanSettings, webPort);
  stage = "ready";
  const url = local(webPort) + (setup ? "/signup#setup=" + setupKey : "/login");
  await publishRuntime();
  tell({ url });
  lastNightlyAttempt = await readFile(path.join(data, "nightly-date.txt"), "utf8").catch(() => "");
  let consecutive = 0;
  let lastFailure = 0;
  while (!stopping) {
    await wait(2000);
    if (stopping || task) continue;
    const checks = await Promise.all([
      healthy(local(webPort) + "/manav-health"),
      healthy(local(apiPort) + "/manav-ready", apiHeaders),
    ]);
    if (!checks.every(Boolean)) {
      if (Date.now() - lastFailure > 60000) consecutive = 0;
      lastFailure = Date.now();
      if (++consecutive > 3) throw new Error("Local services repeatedly failed their health checks.");
      note("Restarting local services after a health failure");
      await stopApps();
      if (await sql("select 1;").catch(() => "") !== "1") await startDatabase();
      await startApps();
      await publishRuntime();
    }
    const localNow = new Date();
    const scheduled = new Date(localNow);
    scheduled.setHours(2, 0, 0, 0);
    if (localNow < scheduled) scheduled.setDate(scheduled.getDate() - 1);
    const dueDate = scheduled.toLocaleDateString("en-CA");
    if (backupSchedule && lastNightlyAttempt !== dueDate) {
      lastNightlyAttempt = dueDate;
      void exclusive(async () => {
        await backup("nightly");
        await atomic(path.join(data, "nightly-date.txt"), dueDate);
      }).catch((error) => note(error.message));
    }
  }
}

try { await main(); }
catch (error) {
  note(error.message);
  if (!stopping) tell({ error: error.message });
  process.exitCode = 1;
} finally { await cleanup(); }
process.stdin.pause();
