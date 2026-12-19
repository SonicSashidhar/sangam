import { test, expect } from "@playwright/test";
test("360px store chat, reconnect, retry after lost acknowledgement", async ({
  page,
  browser,
}) => {
  const other = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  await Promise.all([page.goto("/"), other.goto("http://127.0.0.1:4173/")]);
  for (const p of [page, other])
    await expect(p.getByText("Connected")).toBeVisible();
  await page.screenshot({ path: "test-results/empty.png" });
  await other.getByRole("button", { name: "Rahul" }).click();
  const message = "नमस्ते! Dukaan khuli hai?";
  await other.getByRole("textbox").fill(message);
  await other.getByRole("button", { name: "Send" }).click();
  await expect(page.locator("article")).toContainText(message);
  await other.reload();
  await expect(other.locator("article.mine")).toContainText(message);
  await other.context().setOffline(true);
  await other.getByRole("textbox").fill("offline draft");
  await other.getByRole("button", { name: "Send" }).click();
  await expect(other.getByRole("alert")).toBeVisible();
  await page.getByRole("textbox").fill("Haan ji 😊");
  await page.getByRole("textbox").press("Enter");
  await expect(page.locator("article")).toHaveCount(2);
  await other.context().setOffline(false);
  await other.getByRole("button", { name: "Retry" }).click();
  await expect(other.locator("article")).toHaveCount(3, { timeout: 12000 });
  await page.route(
    "**/messages",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByRole("textbox").fill("x".repeat(250));
  await page.getByRole("textbox").press("Enter");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("textbox")).toHaveValue("");
  await expect(other.locator("article")).toHaveCount(4);
  await other.reload();
  await expect(other.locator("article")).toHaveCount(4);
  expect(await other.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
  await other.screenshot({ path: "test-results/chat.png" });
  await other.close();
});
test("cold composer on constrained connection", async ({ page }) => {
  const session = await page.context().newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.setCacheDisabled", { cacheDisabled: true });
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 300,
    downloadThroughput: 50000,
    uploadThroughput: 18750,
  });
  await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const timings = [];
  for (let i = 0; i < 5; i++) {
    const start = Date.now();
    await page.goto("/", { waitUntil: "commit" });
    await page.getByRole("textbox").fill("Test");
    timings.push(Date.now() - start);
  }
  console.log("Cold load to text entry (ms)", timings);
});
