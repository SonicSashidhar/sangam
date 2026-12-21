import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  use: {
    channel: process.env.BROWSER_CHANNEL || "chrome",
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 360, height: 640 },
  },
  webServer: {
    command: "npm run start",
    port: 4173,
    env: { PORT: "4173", SANGAM_DB: ":memory:", DEEPSEEK_API_KEY: "" },
  },
});
