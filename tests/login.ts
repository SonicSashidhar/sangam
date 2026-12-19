import { expect, type Page } from "@playwright/test";
export async function login(p: Page, url: string, phone = "9000000001") {
  await p.goto(url);
  await p.getByLabel("Mobile number").fill(phone);
  await p.getByRole("button", { name: "Continue" }).click();
  await p.getByLabel("Verification code").fill("123456");
  await p.getByRole("button", { name: "Verify" }).click();
  if (phone === "9000000001" || phone === "9000000002")
    await expect(p.getByText("Connected")).toBeVisible();
}
