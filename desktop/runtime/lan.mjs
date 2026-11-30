import { readFile } from "node:fs/promises";
import { request as requestHttp } from "node:http";
import { createServer } from "node:https";
import path from "node:path";

export async function lanConfig(data) {
  const file = await readFile(path.join(data, "lan.json"), "utf8").catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!file) return null;
  const cfg = JSON.parse(file);
  if (cfg.enabled !== true) return null;
  const address = String(cfg.bind).split(".").map(Number);
  const privateAddress = address.length === 4 && address.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)
    && (address[0] === 10 || (address[0] === 192 && address[1] === 168)
       || (address[0] === 172 && address[1] >= 16 && address[1] <= 31));
  const origin = new URL(cfg.origin);
  if (!privateAddress || origin.protocol !== "https:" || origin.username || origin.password
      || origin.pathname !== "/" || origin.search || origin.hash || !origin.port || Number(origin.port) < 1024) {
    throw new Error("LAN mode needs a private interface and a trusted HTTPS origin with an explicit port above 1023.");
  }
  const cert = await readFile(path.join(data, "lan-cert.pem"));
  const key = await readFile(path.join(data, "lan-key.pem"));
  return { bind: address.join("."), origin, cert, key };
}

export async function startLan(cfg, webPort) {
  if (!cfg) return;
  const server = createServer({ cert: cfg.cert, key: cfg.key, minVersion: "TLSv1.2" }, (incoming, outgoing) => {
    if (incoming.headers.host !== cfg.origin.host || !incoming.url?.startsWith("/") || incoming.url.startsWith("//")) {
      outgoing.writeHead(400).end();
      return;
    }
    const pathname = new URL(incoming.url, cfg.origin).pathname;
    if (pathname === "/api/desktop-control" || pathname.startsWith("/api/desktop-control/")) {
      outgoing.writeHead(404).end();
      return;
    }
    const headers = { ...incoming.headers, "x-forwarded-host": cfg.origin.host, "x-forwarded-proto": "https",
      "x-forwarded-port": cfg.origin.port, "x-forwarded-for": incoming.socket.remoteAddress };
    delete headers["x-manav-internal"];
    delete headers["x-manav-control"];
    const upstream = requestHttp({ host: "127.0.0.1", port: webPort, path: incoming.url, method: incoming.method, headers },
      (response) => {
        outgoing.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(outgoing);
      });
    upstream.on("error", () => {
      if (!outgoing.headersSent) outgoing.writeHead(502);
      outgoing.end();
    });
    outgoing.on("close", () => upstream.destroy());
    incoming.pipe(upstream);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(Number(cfg.origin.port), cfg.bind, resolve);
  });
  return server;
}
