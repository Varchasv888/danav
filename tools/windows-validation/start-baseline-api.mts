const port = Number(process.env.API_PORT);
if (process.env.MANAV_BASELINE_FIXTURE !== "1" || !Number.isSafeInteger(port) || port < 1024 || port > 65535) {
  throw new Error("Expected an isolated baseline fixture and a valid API port.");
}

const { createRuntime } = await import("../../apps/api/src/runtime.ts");
const { app, close } = await createRuntime();
try {
  await app.listen({ host: "127.0.0.1", port });
} catch (error) {
  await app.close();
  await close();
  throw error;
}
