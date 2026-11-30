import "server-only";

/**
 * The API base URL for server-side fetches.
 *
 * In production this MUST be set via the API_URL environment variable
 * in your deployment configuration.
 * In local dev it falls back to http://localhost:4100.
 *
 * Import this instead of reading process.env.API_URL directly, so the
 * production guard fires at build time rather than silently using localhost.
 */
if (!process.env.API_URL && process.env.NODE_ENV === "production") {
  throw new Error(
    "API_URL env var is not set. " +
    "Set API_URL to the Manav API origin in your deployment configuration."
  );
}

export const serverApiUrl: string = process.env.API_URL ?? "http://localhost:4100";

export function manavHeaders(): Record<string, string> {
  const key = process.env.MANAV_DESKTOP_API_KEY;
  return key ? { "x-manav-internal": key } : {};
}
