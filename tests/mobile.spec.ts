import { login } from "./login";
import { test, expect } from "@playwright/test";
test("360px society chat, reconnect, retry after lost acknowledgement", async ({
  page,
  browser,
}) => {
  const other = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  await login(page, "/");
  await expect(
    page.getByRole("heading", { name: "Gulmohar Heights" }),
  ).toBeVisible();
  await login(other, "http://127.0.0.1:4173/", "9000000002");
  const message = "नमस्ते! Clubhouse khula hai?";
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
  await login(page, "/");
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

test("register, rename, log out and return to a saved profile", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByLabel("Mobile number")).toBeVisible();
  await page.screenshot({ path: "test-results/signin.png" });
  await login(page, "/", "9000000033");
  await page.getByLabel("Display name").fill("Nisha");
  await page.getByLabel("Preferred language").selectOption("hinglish");
  await page.getByRole("button", { name: "Enter chat" }).click();
  await expect(page.getByText(/No chats yet/)).toBeVisible();
  await page.getByRole("button", { name: "My profile" }).click();
  await expect(page.getByLabel("Mobile number")).toHaveAttribute(
    "readonly",
    "",
  );
  await expect(page.getByLabel("Preferred language")).toHaveValue("hinglish");
  await page.screenshot({ path: "test-results/profile.png" });
  await page.getByLabel("Display name").fill("Nisha K");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTitle("Nisha K · Profile")).toBeVisible();
  await page.getByRole("button", { name: "My profile" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByLabel("Mobile number")).toBeEditable();
  await login(page, "/", "9000000033");
  await expect(page.getByTitle("Nisha K · Profile")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
});

test("logging out closes the same session in a second tab", async ({
  page,
  context,
}) => {
  await login(page, "/");
  const second = await context.newPage();
  await second.goto("/");
  await expect(second.getByText("Connected")).toBeVisible();
  await page.getByLabel("Chats", { exact: true }).click();
  await page.getByRole("button", { name: "My profile" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(second.getByLabel("Mobile number")).toBeEditable();
});

test("mention suggestion and labelled unavailable reply survive refresh", async ({
  page,
}) => {
  await login(page, "/");
  const input = page.getByRole("textbox");
  await input.fill("@so");
  await page
    .getByRole("button", { name: "@Society · Society Sahayak" })
    .click();
  await expect(input).toHaveValue("@Society ");
  await input.pressSequentially("When does the gym open?");
  await input.press("Enter");
  const agent = page.locator("article.agent").last();
  await expect(agent).toContainText("unavailable");
  await expect(agent.locator("em")).toHaveText("AI");
  await expect(agent.locator(".quote")).toContainText("gym open");
  await page.reload();
  await expect(agent).toContainText("Society Sahayak");
  await page.screenshot({ path: "test-results/society.png" });
});

test("Tab and Enter complete a mention before sending", async ({ page }) => {
  await login(page, "/");
  const input = page.getByRole("textbox");
  for (const key of ["Tab", "Enter"]) {
    await input.fill("Hi @so");
    await input.press(key);
    await expect(input).toHaveValue("Hi @Society ");
    await expect(input).toBeFocused();
  }
  await input.pressSequentially("Pool hours?");
  await input.press("Enter");
  await expect(page.locator("article.mine").last()).toContainText(
    "Hi @Society Pool hours?",
  );
});
