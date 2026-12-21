import { login } from "./login";
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";

test("both phones recover after the server stops between commit and retry", async ({
  page,
  browser,
}, info) => {
  const db = info.outputPath("restart.sqlite");
  // Start a separate server process against the same temporary database.
  const start = async (port: string) => {
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "src/server.ts", "--production"],
      {
        env: {
          ...process.env,
          PORT: port,
          SANGAM_DB: db,
          DEEPSEEK_API_KEY: "",
        },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    const exit = once(child, "exit");
    for await (const line of createInterface({ input: child.stdout })) {
      const url = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (url)
        return {
          url,
          // Wait for the child process to exit before reusing its port.
          stop: async () => {
            child.kill();
            await exit;
          },
        };
    }
    throw Error("Test server exited before listening");
  };
  let server = await start("0");
  try {
    const other = await browser.newPage({
      viewport: { width: 360, height: 640 },
    });
    await login(page, server.url);
    await login(other, server.url, "9000000002");
    await other.route(
      "**/messages",
      async (route) => {
        const response = await route.fetch();
        expect(response.status()).toBe(201);
        await route.abort();
      },
      { times: 1 },
    );
    await other.getByRole("textbox").fill("कल खुला है?");
    await other.getByRole("textbox").press("Enter");
    await expect(other.getByRole("alert")).toBeVisible();
    await expect(page.locator("article")).toHaveCount(1);
    const port = new URL(server.url).port;
    await server.stop();
    server = await start(port);
    await other.getByRole("button", { name: "Retry" }).click();
    await expect(other.getByRole("textbox")).toHaveValue("");
    await page.reload();
    await expect(page.locator("article")).toContainText("कल खुला है?");
    await page.getByRole("textbox").fill("Haan ji");
    await page.getByRole("textbox").press("Enter");
    await expect(other.locator("article")).toHaveCount(2, { timeout: 12000 });
    await other.reload();
    await expect(other.locator("article")).toHaveCount(2);
    await expect(other.locator("article.mine")).toHaveCount(1);
    await other.close();
  } finally {
    await server.stop();
  }
});
