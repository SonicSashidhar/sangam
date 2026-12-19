import { createApp } from "./app.ts";
import { resolve } from "node:path";
const app = createApp();
if (process.argv.includes("--production")) {
  await app.register(import("@fastify/compress"), {
    threshold: 256,
    encodings: ["gzip", "deflate"],
  });
  await app.register(import("@fastify/static"), {
    root: resolve("dist"),
    setHeaders(res, path) {
      res.setHeader(
        "Cache-Control",
        path.endsWith(".html")
          ? "no-cache"
          : "public, max-age=31536000, immutable",
      );
    },
  });
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    server: { middlewareMode: true, hmr: { server: app.server } },
  });
  await app.register(import("@fastify/middie"));
  app.use((req, res, next) =>
    /^\/(messages|events)(\?|$)/.test(req.url || "")
      ? next()
      : vite.middlewares(req, res, next),
  );
}
console.log(
  "AgentGroups running at",
  await app.listen({
    host: "127.0.0.1",
    port: Number(process.env.PORT || 3000),
  }),
);
