import { createApp } from "./app.ts";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { deepseek } from "./society.ts";
if (existsSync(".env")) process.loadEnvFile();
const minutes = Number(process.env.ESCALATION_TIMEOUT_MINUTES || 15);
if (!(minutes > 0)) throw Error("ESCALATION_TIMEOUT_MINUTES must be above 0.");
const app = createApp(
  process.env.SANGAM_DB || "data/sangam.sqlite",
  deepseek(process.env.DEEPSEEK_API_KEY),
  minutes * 60_000,
);
if (process.argv.includes("--production")) {
  await app.register(import("@fastify/compress"), {
    threshold: 256,
    encodings: ["gzip", "deflate"],
  });
  await app.register(import("@fastify/static"), {
    root: resolve("dist"),
    // Revalidate HTML while allowing hashed assets to stay cached.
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
    server: {
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          "**/data/**",
          "**/*.sqlite*",
        ],
      },
      middlewareMode: true,
      hmr: { server: app.server },
    },
  });
  await app.register(import("@fastify/middie"));
  // Route API requests to Fastify and development assets to Vite.
  app.use((req, res, next) =>
    /^\/(messages|events|direct(?:\/agent)?|invites(?:\/[^/?]+)?|(?:agents|rooms)(?:\/[^/?]+)?|notes(?:\/\d+)?|escalations(?:\/\d+\/resolve)?|auth\/[^\/]+|users\/me)(\?|$)/.test(
      req.url || "",
    )
      ? next()
      : vite.middlewares(req, res, next),
  );
}
console.log(
  "Sangam running at",
  await app.listen({
    host: "127.0.0.1",
    port: Number(process.env.PORT || 3000),
  }),
);
