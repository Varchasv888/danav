import type { Me } from "@/lib/server-api";
import { manavHeaders, serverApiUrl } from "@/lib/server-api-url";

const supported = new Set(["backup", "restore", "schedule", "test", "restart", "diagnostics", "autostart"]);

async function route(request: Request) {
  const endpoint = process.env.MANAV_CONTROL_URL;
  const key = process.env.MANAV_CONTROL_KEY;
  if (!endpoint || !key) return Response.json({ error: "Standalone only" }, { status: 404 });
  const local = "http://127.0.0.1:" + process.env.PORT;
  if (request.headers.get("host") !== new URL(local).host ||
      (request.method === "POST" && request.headers.get("origin") !== local)) {
    return Response.json({ error: "Open database administration on the host PC." }, { status: 403 });
  }
  const cookie = request.headers.get("cookie");
  if (!cookie) return Response.json({ error: "Sign in required." }, { status: 401 });
  const identity = await fetch(serverApiUrl + "/auth/me", {
    headers: { ...manavHeaders(), cookie }, cache: "no-store", signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!identity || identity.status >= 500) {
    return Response.json({ error: "Local service status is unavailable." }, { status: 503 });
  }
  if (identity.status === 401) return Response.json({ error: "Sign in required." }, { status: 401 });
  const me = identity.ok ? (await identity.json() as Me) : null;
  if (!me?.tenantId || !["owner", "admin"].includes(me.role ?? "")) {
    return Response.json({ error: "Administrator access required." }, { status: 403 });
  }
  const action = request.method === "GET" ? "status" : new URL(request.url).searchParams.get("action");
  if (!action || (request.method === "POST" && !supported.has(action))) return new Response(null, { status: 400 });
  const body = request.method === "POST" ? await request.text() : undefined;
  if (body && body.length > 4096) return new Response(null, { status: 413 });
  const result = await fetch(endpoint + "/" + action, {
    method: request.method, body, headers: { "x-manav-control": key, "content-type": "application/json" },
    cache: "no-store",
  }).catch(() => null);
  if (!result) return Response.json({ error: "Local control service is unavailable." }, { status: 503 });
  const headers = new Headers({ "cache-control": "no-store" });
  for (const name of ["content-type", "content-disposition"]) {
    const value = result.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(result.body, { status: result.status, headers });
}

export const GET = route;
export const POST = route;
