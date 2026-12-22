import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import { createApp } from "../src/app.ts";
import { login } from "./login.ts";

test("desktop sidebar filters and receives live previews while the composer stays open", async ({
  page,
  browser,
}) => {
  const app = createApp(":memory:", async () => ({
    action: "ANSWER",
    reason: "GROUNDED",
    reply: "The clubhouse closes at 9 PM.",
  }));
  await app.register(fastifyStatic, { root: resolve("dist") });
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  const rahul = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  try {
    await page.setViewportSize({ width: 1200, height: 740 });
    await login(page, url);
    await login(rahul, url, "9000000002");
    const rows = page.locator(".roomRow");
    const active = page.locator('.roomRow[aria-current="true"]');
    await expect(active.locator(".portrait")).toHaveText("GH");
    await page.getByText("New chat", { exact: true }).click();
    await page.getByText("Chat with @Society", { exact: true }).click();
    // The group's composer stays visible until the private chat opens.
    await expect(
      page.getByRole("heading", { name: "Society Sahayak" }),
    ).toBeVisible();
    const composer = page.getByLabel("Message", { exact: true });
    await composer.fill("When does the clubhouse close?");
    await composer.press("Enter");
    await expect(page.locator("article.agent")).toContainText("9 PM");
    await rows.filter({ hasText: "Gulmohar Heights" }).click();
    await expect(active).toContainText("Gulmohar Heights");
    const input = rahul.getByLabel("Message", { exact: true });
    await input.fill("Is anyone going to the clubhouse this evening?");
    await input.press("Enter");
    await expect(page.locator("article")).toContainText("this evening");
    await composer.fill("I'll be there around 7.");
    await composer.press("Enter");
    await expect(page.locator("article.mine")).toBeVisible();
    await rahul.getByLabel("Chats", { exact: true }).click();
    await rahul.getByText("New chat", { exact: true }).click();
    await rahul.getByLabel("Recipient mobile number").fill("9000000001");
    await rahul.getByText("Start chat").click();
    await input.fill("See you there!");
    await input.press("Enter");
    await expect(rows.first()).toContainText("See you there!");
    await expect(active).toContainText("Gulmohar Heights");
    await expect(page.locator("article")).toHaveCount(2);
    await rows.first().hover();
    await expect(rows.first()).toHaveCSS(
      "background-color",
      "rgb(242, 245, 244)",
    );
    await page.screenshot({ path: "test-results/desktop-chats.png" });
    for (const [filter, name] of [
      ["Groups", "Gulmohar Heights"],
      ["People", "Rahul"],
      ["Agents", "Society Sahayak"],
    ]) {
      await page.getByRole("button", { name: filter, exact: true }).click();
      await expect(rows).toHaveCount(1);
      await expect(rows).toContainText(name);
    }
    await page.getByRole("button", { name: "All", exact: true }).click();
    await page.getByLabel("Search chats").fill("RAH");
    await expect(rows).toHaveCount(1);
    await rows.first().click();
    await expect(page.locator("article")).toContainText("See you there!");
    await composer.fill("Draft");
    await page.setViewportSize({ width: 360, height: 640 });
    await expect(page.locator("aside")).toHaveCount(0);
    await expect(composer).toHaveValue("Draft");
    await page.getByLabel("Chats", { exact: true }).click();
    await expect(rows).toHaveCount(3);
    await expect(page.locator("img")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360);
    expect(await page.locator(".chats").boundingBox()).toMatchObject({
      x: 0,
      y: 0,
      width: 360,
      height: 640,
    });
    await page.screenshot({ path: "test-results/mobile-chats.png" });
    await rows.filter({ hasText: "Rahul" }).click();
    for (let i = 1; i <= 12; i++) {
      await input.fill("Message " + i);
      await input.press("Enter");
      await expect(input).toHaveValue("");
    }
    await expect(page.locator("article").last()).toContainText("Message 12");
    await page.locator(".list").hover();
    await page.mouse.wheel(0, -800);
    const jump = page.getByLabel("Jump to latest message");
    await jump.click();
    await expect(page.locator("article").last()).toBeInViewport();
    await expect(jump).toHaveCount(0);
  } finally {
    await rahul.close();
    await page.close();
    await app.close();
  }
});
