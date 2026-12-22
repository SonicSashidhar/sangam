import { expect, type Page } from "@playwright/test";
// Complete browser sign-in and wait for seeded users to enter the room.
export async function login(p: Page, url: string, phone = "9000000001") {
  await p.goto(url);
  await p.getByLabel("Mobile number").fill(phone);
  await p.getByRole("button", { name: "Continue" }).click();
  await p.getByLabel("Verification code").fill("123456");
  await p.getByRole("button", { name: "Verify" }).click();
  if (
    phone === "9000000001" ||
    phone === "9000000002" ||
    phone === "9000000004"
  )
    await expect(p.getByText("Connected")).toBeVisible();
}
