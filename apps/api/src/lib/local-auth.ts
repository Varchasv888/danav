import type { Db } from "@varchasv/db";
import { sql } from "drizzle-orm";

export type LocalRole = "master" | "staff";

/**
 * Reads the local role for a session directly from the DB.
 * Called by loadSession() to populate AuthContext.localRole.
 */
export async function getSessionLocalRole(db: Db, tokenHash: string): Promise<LocalRole | null> {
  try {
    const rows = await db.execute(sql`
      SELECT local_role FROM sessions WHERE token_hash = ${tokenHash} LIMIT 1
    `) as { local_role: string | null }[];
    const role = rows[0]?.local_role ?? null;
    if (role === "master" || role === "staff") return role;
    return null;
  } catch {
    return null;
  }
}
