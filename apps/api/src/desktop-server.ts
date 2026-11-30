import { sql } from "drizzle-orm";
import { createRuntime } from "./runtime.js";

const key = process.env.MANAV_DESKTOP_API_KEY;
const port = Number(process.env.API_PORT);
if (!key || !process.env.MANAV_DESKTOP_SETUP_KEY || !process.env.SECRETS_KEY ||
    !process.env.APP_DATABASE_URL || !Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error("Invalid or missing Manav desktop configuration.");
}

const { app, db, close } = await createRuntime();
app.get("/manav-ready", async () => {
  await db.execute(sql`select 1`);
  return { ready: true };
});
let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await app.close();
  await close();
  if (process.connected) process.disconnect();
}
process.on("message", (message) => { if (message === "stop") void shutdown(); });
process.on("disconnect", () => void shutdown());
await app.listen({ host: "127.0.0.1", port });
