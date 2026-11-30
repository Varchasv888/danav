import { serverApiUrl, manavHeaders } from "@/lib/server-api-url";

type Context = { params: Promise<{ segments: string[] }> };
const requestHeaders = ["accept", "authorization", "content-type", "cookie", "if-match", "if-none-match", "origin", "x-business-passcode", "x-passcode", "x-request-id"];
const responseHeaders = ["cache-control", "content-disposition", "content-type", "etag", "last-modified", "x-request-id"];

async function proxy(request: Request, context: Context) {
  if (!process.env.MANAV_DESKTOP_API_KEY) return new Response(null, { status: 404 });
  const incoming = new URL(request.url);
  const host = request.headers.get("host");
  const webOrigin = "http://127.0.0.1:" + process.env.PORT;
  const lanOrigin = process.env.MANAV_LAN_ORIGIN;
  const localHost = new URL(webOrigin).host;
  const lanHost = lanOrigin ? new URL(lanOrigin).host : undefined;
  const validHost = host === localHost || (lanHost && host === lanHost);
  if (!validHost) return new Response(null, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin && origin !== (host === localHost ? webOrigin : lanOrigin)) {
    return new Response(null, { status: 403 });
  }

  const { segments } = await context.params;
  if (segments.some((part) => part === "." || part === ".." || /[\/\\]/.test(part))) {
    return new Response(null, { status: 400 });
  }
  const target = serverApiUrl + "/" + segments.map(encodeURIComponent).join("/") + incoming.search;
  const headers = new Headers(manavHeaders());
  for (const key of requestHeaders) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }
  const init: RequestInit & { duplex?: "half" } = { method: request.method, headers, redirect: "manual", cache: "no-store" };
  if (request.body) {
    init.body = request.body;
    init.duplex = "half";
  }
  let upstream: Response;
  try { upstream = await fetch(target, init); }
  catch { return Response.json({ error: "desktop_api_unavailable" }, { status: 502 }); }
  const outgoing = new Headers();
  for (const key of responseHeaders) {
    const value = upstream.headers.get(key);
    if (value) outgoing.set(key, value);
  }
  for (const cookie of upstream.headers.getSetCookie()) {
    outgoing.append("set-cookie", host === lanHost && !/;\s*Secure(?:;|$)/i.test(cookie) ? cookie + "; Secure" : cookie);
  }
  return new Response(upstream.body, { status: upstream.status, headers: outgoing });
}

export const GET = proxy;
export const HEAD = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const PUT = proxy;
export const DELETE = proxy;
