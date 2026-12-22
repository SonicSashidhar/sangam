import { test, expect } from "@playwright/test";
import { login } from "./login";

test("create a room, promote Priya, add her agent and revoke membership live", async ({
  page,
  browser,
  baseURL,
}) => {
  const priya = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  try {
    await login(page, "/", "9000000002");
    await login(priya, baseURL!);
    page.on("dialog", (d) => d.accept());
    priya.on("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Chats", exact: true }).click();
    await page.getByText("New group").click();
    await page.getByLabel("Group name").fill("Festival Committee");
    await page.getByText("Create group", { exact: true }).click();
    await page.getByRole("button", { name: "Group info", exact: true }).click();
    await page.getByLabel("Member mobile number").fill("9000000001");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Make group admin")).toBeVisible();
    await page.screenshot({ path: "test-results/room-info.png" });
    await page.getByText("Make group admin").click();
    await expect(page.getByText("Make group admin")).toHaveCount(0);
    await priya.getByRole("button", { name: "Chats", exact: true }).click();
    await expect(priya.getByText("Festival Committee")).toBeVisible();
    await priya.screenshot({ path: "test-results/room-list.png" });
    await priya.getByText("Festival Committee").click();
    await priya
      .getByRole("button", { name: "Group info", exact: true })
      .click();
    await priya.getByText("Add agent", { exact: true }).click();
    await expect(priya.getByText("Remove agent")).toBeVisible();
    await expect(page.getByText("@Society", { exact: true })).toBeVisible();
    await page.getByLabel("Back to chat").click();
    await page.getByLabel("Message", { exact: true }).fill("@");
    await expect(page.locator(".suggest")).toHaveCount(1);
    await page.getByLabel("Message", { exact: true }).fill("Committee only");
    await page.getByLabel("Message", { exact: true }).press("Enter");
    await priya.getByLabel("Back to chat").click();
    await expect(priya.locator("article")).toContainText("Committee only");
    await priya.reload();
    await expect(priya.locator("article")).toContainText("Committee only");
    await priya
      .getByRole("button", { name: "Group info", exact: true })
      .click();
    await priya.getByText("Step down as admin").click();
    await page.getByLabel("Message", { exact: true }).fill("@");
    await expect(page.getByLabel("Message", { exact: true })).toHaveAttribute(
      "placeholder",
      "Message",
    );
    await expect(page.locator(".suggest")).toHaveCount(0);
    await page.getByRole("button", { name: "Group info", exact: true }).click();
    await page.getByText("Remove", { exact: true }).click();
    await expect(priya.getByRole("heading", { name: "Chats" })).toBeVisible();
    await expect(priya.getByText("Festival Committee")).toHaveCount(0);
    await priya.getByText("Gulmohar Heights", { exact: true }).click();
    await expect(priya.getByText("Connected")).toBeVisible();
    await expect(priya.getByText("Committee only")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360);
  } finally {
    await priya.close();
  }
});
