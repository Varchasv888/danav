import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { serverApiUrl, manavHeaders } from "@/lib/server-api-url";

/** Server-side call to the API, forwarding the user's session cookie. Redirects to /login on 401. */
export async function serverApi<T>(path: string): Promise<T> {
  const cookieHeader = (await cookies()).toString();
  const res = await fetch(`${serverApiUrl}${path}`, { headers: { ...manavHeaders(), cookie: cookieHeader }, cache: "no-store" });
  if (res.status === 401) redirect("/login");
  if (res.status === 403) {
    const error = await res.clone().json().catch(() => null);
    if (error?.error === "no_tenant") redirect("/choose-business");
  }
  if (!res.ok) throw new Error(`API ${path} failed with ${res.status}`);
  return res.json() as Promise<T>;
}

export interface Me {
  user: { id: string; email: string; name: string; locale: string };
  tenantId: string | null;
  role: string | null;
  permissions: string[];
  tenants: { tenantId: string; name: string; role: string }[];
  /** "master" (year-round access) or "staff" (today only); null for regular DB users. */
  localRole: "master" | "staff" | null;
}
