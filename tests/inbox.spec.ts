import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import { createApp } from "../src/app.ts";
import { login } from "./login.ts";

test("resident and owner see the full review loop at 360px", async ({
  page,
  browser,
}) => {
  const app = createApp(":memory:", async () => ({
    action: "ESCALATE",
    reason: "APPROVAL_REQUIRED",
    reply: "I’ve sent this to the secretary for review.",
    summary: "Rahul would like to reserve the clubhouse on Saturday.",
    draft: "What time would you like to book?",
  }));
  await app.register(fastifyStatic, { root: resolve("dist") });
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  const resident = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  try {
    await login(page, url);
    await login(resident, url, "9000000002");
    await expect(resident.getByText(/Inbox/)).toHaveCount(0);
    for (const action of ["Edit & send", "Approve", "Reply yourself"]) {
      await resident
        .getByRole("textbox")
        .fill("@Society Can I book the clubhouse for Saturday?");
      await resident.getByRole("button", { name: "Send" }).click();
      await expect(resident.getByText(/Awaiting review/)).toBeVisible();
      await page.getByRole("button", { name: /Inbox 1/ }).click();
      await expect(page.getByText(/Rahul would like/)).toBeVisible();
      await expect(resident.getByText(/Rahul would like/)).toHaveCount(0);
      if (action === "Edit & send") {
        await resident.getByText("Add details").click();
        await resident.getByRole("textbox").fill("From 5 to 8 PM");
        await resident.getByRole("button", { name: "Send" }).click();
        await expect(page.getByText("From 5 to 8 PM")).toBeVisible();
        await page.screenshot({ path: "test-results/inbox.png" });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBe(360);
      }
      await page.getByRole("button", { name: action, exact: true }).click();
      let text = "What time would you like to book?";
      if (action !== "Approve") {
        const edit = action === "Edit & send";
        await expect(page.getByRole("textbox")).toHaveValue(edit ? text : "");
        text = edit
          ? "Saturday from 5 to 8 PM works."
          : "Please call me after lunch.";
        await page.getByRole("textbox").fill(text);
        await page
          .getByRole("button", { name: edit ? "Approve & send" : "Send reply" })
          .click();
      }
      await expect(page.getByText("No pending requests.")).toBeVisible();
      await expect(resident.getByText(/Awaiting review/)).toHaveCount(0);
      const last = resident.locator("article").last();
      await expect(last).toContainText(text);
      await expect(last).toContainText(
        action === "Reply yourself" ? "Human admin reply" : "Approved by Priya",
      );
      await expect(last.locator(".quote")).toContainText("clubhouse");
      await page.getByRole("button", { name: "Resolved" }).click();
      await expect(page.locator(".review").first()).toContainText(text);
      await page.getByRole("button", { name: "Back to chat" }).click();
    }
    await resident.reload();
    await expect(resident.locator(".approval")).toHaveCount(3);
    await resident.screenshot({ path: "test-results/reviewed.png" });
  } finally {
    await resident.close();
    await page.close();
    app.server.closeAllConnections();
    await app.close();
  }
});
