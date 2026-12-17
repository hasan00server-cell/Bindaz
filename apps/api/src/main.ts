import { buildServer } from "./server.js";

const { app, close } = await buildServer();
const port = Number(process.env.PORT ?? 4000);
await app.listen({ port, host: "0.0.0.0" });

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => void close().then(() => process.exit(0)));
}
