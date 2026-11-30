import { serverApi, type Me } from "@/lib/server-api";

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
  const me = await serverApi<Me>("/auth/me");
  if (!me.tenantId || !["owner", "admin"].includes(me.role ?? "")) {
    return Response.json({ error: "Administrator access required." }, { status: 403 });
  }
  const action = request.method === "GET" ? "status" : new URL(request.url).searchParams.get("action");
  if (!action || (request.method === "POST" && !supported.has(action))) return new Response(null, { status: 400 });
  const body = request.method === "POST" ? await request.text() : undefined;
  if (body && body.length > 4096) return new Response(null, { status: 413 });
  const result = await fetch(endpoint + "/" + action, {
    method: request.method, body, headers: { "x-manav-control": key, "content-type": "application/json" },
    cache: "no-store",
  });
  const headers = new Headers({ "cache-control": "no-store" });
  for (const name of ["content-type", "content-disposition"]) {
    const value = result.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(result.body, { status: result.status, headers });
}

export const GET = route;
export const POST = route;
