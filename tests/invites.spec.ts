import { test, expect } from "@playwright/test";
import { login } from "./login";

test("DM an invitation, preview, and join a group as a member at 360px", async ({
  page,
  browser,
  baseURL,
}) => {
  const recipient = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  try {
    await login(page, "/", "9000000002");
    await login(recipient, baseURL!);
    await page.getByLabel("Rooms", { exact: true }).click();
    await page.getByText("+ New room").click();
    await page.getByLabel("Room name").fill("Book club");
    await page.getByText("Create room", { exact: true }).click();
    await page.getByLabel("Rooms", { exact: true }).click();
    await page.getByText("New DM").click();
    await page.getByLabel("Recipient mobile number").fill("9000000001");
    await page.getByText("Start chat").click();
    await expect(page.getByRole("heading", { name: "Priya" })).toBeVisible();
    await page.getByLabel("Message", { exact: true }).fill("Want to join us?");
    await page.getByLabel("Message", { exact: true }).press("Enter");
    await page.getByText("Invite to group").click();
    await expect(page.locator(".picker")).not.toContainText("Gulmohar Heights");
    await page.locator(".picker").getByText("Book club").click();
    await expect(page.getByLabel("Message", { exact: true })).toHaveValue(
      /#\/join\//,
    );
    await page.getByLabel("Send", { exact: true }).click();
    await expect(page.getByText(/View invitation/)).toBeVisible();
    await recipient.getByLabel("Rooms", { exact: true }).click();
    await recipient.getByText("Direct message", { exact: true }).click();
    await expect(recipient.locator("article").first()).toContainText(
      "Want to join us?",
    );
    await expect(
      recipient.getByRole("heading", { name: "Rahul" }),
    ).toBeVisible();
    await recipient.screenshot({ path: "test-results/direct.png" });
    await recipient.getByText(/View invitation/).click();
    await expect(recipient.getByText(/Rahul invited you/)).toBeVisible();
    await recipient.getByText("Join group", { exact: true }).click();
    await expect(
      recipient.getByRole("heading", { name: "Book club" }),
    ).toBeVisible();
    await recipient.getByText("Room info", { exact: true }).click();
    await expect(recipient.getByText("Priya (you)")).toBeVisible();
    await expect(recipient.getByText("Invite by link")).toHaveCount(0);
    expect(
      await recipient.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360);
  } finally {
    await recipient.close();
  }
});

test("a new account can register from a copied link before confirming", async ({
  page,
  browser,
}) => {
  const guest = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  try {
    await login(page, "/");
    await page.getByText("Room info", { exact: true }).click();
    await page.getByText("Invite by link").click();
    await page.getByLabel("Invitee mobile number").fill("9000000077");
    await page.getByText("Get link").click();
    const url = await page.getByLabel("Invite link").inputValue();
    expect(url).toContain("#/join/");
    const share = await page
      .getByRole("link", { name: "Share on WhatsApp" })
      .getAttribute("href");
    expect(new URL(share!).searchParams.get("text")).toContain(url);
    await login(guest, url, "9000000077");
    await guest.getByLabel("Display name").fill("Nita");
    await guest.getByText("Enter chat").click();
    await expect(guest.getByText("Group invitation")).toBeVisible();
    await guest.getByText("Join group").click();
    await expect(guest.getByText("Connected")).toBeVisible();
    await expect(
      guest.getByRole("heading", { name: "Gulmohar Heights" }),
    ).toBeVisible();
  } finally {
    await guest.close();
  }
});
