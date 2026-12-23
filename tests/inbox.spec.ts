import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import { createApp } from "../src/app.ts";
import { login } from "./login.ts";

test("agent DM uses personal notes and returns reviews only to the resident", async ({
  page,
  browser,
}) => {
  const app = createApp(":memory:", async (messages, agent) => {
    if (messages.at(-1)!.content === "Inspection status?" && agent.notes.length)
      return {
        action: "ANSWER",
        reason: "GROUNDED",
        reply: agent.notes[0].text,
      };
    return {
      action: "ESCALATE",
      reason: "MISSING_KNOWLEDGE",
      reply: "Checking with the owner.",
      summary: "Private follow-up",
      draft: "Please send details.",
    };
  });
  await app.register(fastifyStatic, { root: resolve("dist") });
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  const resident = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  try {
    await login(page, url);
    await login(resident, url, "9000000002");
    await resident.getByText("Group info", { exact: true }).click();
    await resident.getByText("Chat with @Society", { exact: true }).click();
    await expect(
      resident.getByRole("heading", { name: "Society Sahayak" }),
    ).toBeVisible();
    await expect(resident.getByText("Invite to group")).toHaveCount(0);
    await page.getByText("Inbox 0").click();
    await page.getByText("Notes", { exact: true }).click();
    await page.getByLabel("Note destination").selectOption({ index: 1 });
    await expect(page.getByLabel("Applies to")).toContainText("Private DM");
    await page
      .getByLabel("Note", { exact: true })
      .fill("Inspection still pending.");
    await page.getByText("Save note").click();
    await expect(page.getByText("Note saved.")).toBeVisible();
    await page.screenshot({ path: "test-results/personal-notes.png" });
    const input = resident.getByLabel("Message", { exact: true });
    await input.fill("Inspection status?");
    await input.press("Enter");
    await expect(resident.locator("article.agent")).toContainText(
      "Inspection still pending.",
    );
    await input.fill("When will it happen?");
    await input.press("Enter");
    await page.getByRole("button", { name: /Pending/ }).click();
    await expect(page.getByText(/Private DM · Society/)).toBeVisible();
    await page.getByText("Take over", { exact: true }).click();
    await expect(resident.getByText(/Owner assisting/)).toBeVisible();
    await page.getByLabel("Reply to Rahul").fill("Please specify the floor.");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(resident.locator("article").last()).toContainText(
      "Please specify",
    );
    await input.fill("Third floor");
    await input.press("Enter");
    await expect(page.getByText(/Rahul Third floor/)).toBeVisible();
    await page.screenshot({ path: "test-results/takeover.png" });
    await page.getByText("Hand back to AI").click();
    await expect(resident.getByText(/Owner assisting/)).toHaveCount(0);
    // The owner replied, so handing back closes the request for both people.
    await expect(page.getByText(/Request closed/)).toBeVisible();
    await expect(resident.getByText("Waiting for the owner")).toHaveCount(0);
    await expect(
      resident.getByRole("button", { name: "Reply", exact: true }),
    ).toHaveCount(0);
    await resident.screenshot({ path: "test-results/agent-dm.png" });
    await page.getByLabel("Back to chat").click();
    await expect(page.locator("article")).toHaveCount(0);
    await resident.getByLabel("Chats", { exact: true }).click();
    await resident.getByText("New chat", { exact: true }).click();
    await resident.getByText("Chat with @Society", { exact: true }).click();
    await expect(resident.getByText(/Priya handed Rahul back/)).toBeVisible();
    expect(
      await resident.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360);
  } finally {
    await resident.close();
    await page.close();
    app.server.closeAllConnections();
    await app.close();
  }
});

test("resident and owner see the full review loop at 360px", async ({
  page,
  browser,
}) => {
  let information = false;
  const app = createApp(":memory:", async () => ({
    action: "ESCALATE",
    reason: information ? "MISSING_KNOWLEDGE" : "APPROVAL_REQUIRED",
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
    for (const action of ["Approve & send", "Approve", "Reply", "Decline"]) {
      await resident
        .getByRole("textbox")
        .fill("@Society Can I book the clubhouse for Saturday?");
      await resident.getByRole("button", { name: "Send" }).click();
      await expect(resident.getByText("Waiting for the owner")).toBeVisible();
      await page.getByRole("button", { name: /Inbox 1/ }).click();
      await expect(page.getByText(/Rahul would like/)).toBeVisible();
      await expect(resident.getByText(/Rahul would like/)).toHaveCount(0);
      if (action === "Approve & send") {
        await resident.getByRole("button", { name: "Reply" }).click();
        await resident.getByRole("textbox").fill("From 5 to 8 PM");
        await resident.getByRole("button", { name: "Send" }).click();
        await expect(page.getByText(/From 5 to 8 PM/)).toBeVisible();
        await expect(
          page.getByText(/Rahul added details after this was written/),
        ).toBeVisible();
        await page.screenshot({ path: "test-results/inbox.png" });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBe(360);
      }
      let text = "What time would you like to book?";
      const suggestion = page.getByLabel("Suggested reply");
      await expect(suggestion).toHaveValue(text);
      await expect(page.locator(".reviewActions button")).toHaveText([
        /^Approve/,
        "Reply",
        "Take over",
        "Decline",
      ]);
      if (action === "Approve & send") {
        await suggestion.fill(" ");
        await expect(page.getByRole("button", { name: action })).toBeDisabled();
        text = "Saturday from 5 to 8 PM works.";
        await suggestion.fill(text);
        await page.getByRole("button", { name: "Reply", exact: true }).click();
        await expect(page.getByRole("textbox")).toHaveValue("");
        await page.getByRole("button", { name: "Cancel" }).click();
        await expect(suggestion).toHaveValue(text);
      }
      await page.getByRole("button", { name: action, exact: true }).click();
      if (action === "Decline") {
        const composer = page.getByRole("textbox");
        await expect(composer).toHaveValue(/can’t approve/);
        await page.getByRole("button", { name: "Cancel" }).click();
        await page
          .getByRole("button", { name: "Decline", exact: true })
          .click();
        text = "Saturday is unavailable. Please choose another day.";
        await composer.fill(text);
        await page.getByRole("button", { name: "Decline & send" }).click();
      } else if (action === "Reply") {
        await expect(page.getByRole("textbox")).toHaveValue("");
        text = "Please call me after lunch.";
        await page.getByRole("textbox").fill(text);
        await page.getByRole("button", { name: "Send reply" }).click();
      }
      await expect(page.getByText("No pending requests.")).toBeVisible();
      await expect(resident.getByText("Waiting for the owner")).toHaveCount(0);
      const last = resident.locator("article").last();
      await expect(last).toContainText(text);
      await expect(last).toContainText(
        action === "Decline"
          ? "Declined by Priya"
          : action === "Reply"
            ? "Human admin reply"
            : "Approved by Priya",
      );
      await expect(last.locator(".quote")).toContainText("clubhouse");
      await page.getByRole("button", { name: "Resolved" }).click();
      await expect(page.locator(".review").first()).toContainText(text);
      if (action === "Approve & send")
        await expect(page.locator(".review").first()).toContainText(
          "Edited and approved by Priya",
        );
      if (action === "Decline")
        await expect(page.locator(".review").first()).toContainText(
          "Declined by Priya",
        );
      await page.getByRole("button", { name: "Back to chat" }).click();
    }
    await resident.reload();
    await expect(resident.locator(".approval")).toHaveCount(4);
    await expect(resident.locator(".declined")).toHaveText("Declined by Priya");
    await resident.screenshot({ path: "test-results/reviewed.png" });
    information = true;
    await resident
      .getByRole("textbox")
      .fill("@Society Who is the electrician?");
    await resident.getByRole("button", { name: "Send" }).click();
    await page.getByRole("button", { name: /Inbox 1/ }).click();
    await expect(page.getByText("Information needed")).toBeVisible();
    await expect(page.getByRole("button", { name: "Decline" })).toHaveCount(0);
    const [request] = await (
      await page.request.get(url + "/escalations")
    ).json();
    const response = await page.request.post(
      url + "/escalations/" + request.id + "/resolve",
      { data: { action: "DECLINE", reply: "No" } },
    );
    expect(response.status()).toBe(400);
  } finally {
    await resident.close();
    await page.close();
    app.server.closeAllConnections();
    await app.close();
  }
});

test("owner adds and removes a room note at 360px", async ({ page }) => {
  await login(page, "/");
  await page.getByRole("button", { name: /Inbox/ }).click();
  await page.getByRole("button", { name: "Notes" }).click();
  await page.getByLabel("Applies to").selectOption("room");
  const text = "The clubhouse closes at 11 PM today.";
  await page.getByLabel("Note", { exact: true }).fill(text);
  await page.getByLabel(/Expires/).fill("2020-01-01T23:59");
  await page.getByText("Save note").click();
  await expect(page.getByRole("alert")).toContainText("future time");
  await page.getByLabel(/Expires/).fill("2099-01-01T23:59");
  await page.getByText("Save note").click();
  await expect(page.getByText("Note saved.")).toBeVisible();
  const card = page.locator("article").filter({ hasText: text });
  await expect(card).toContainText("This group");
  await expect(card).toContainText(/11:59/);
  expect(
    await page.locator(".reviews").evaluate((el) => el.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.screenshot({ path: "test-results/notes.png" });
  page.once("dialog", (dialog) => dialog.accept());
  await card.getByText("Delete").click();
  await expect(card).toHaveCount(0);
});

test("maintenance autocomplete, single-agent guard and owner-only updates at 360px", async ({
  page,
  browser,
}) => {
  const app = createApp(":memory:", async () => ({
    action: "ESCALATE",
    reason: "APPROVAL_REQUIRED",
    summary: "Fault in Tower A",
    reply: "Awaiting review.",
    draft: "Which lift in Tower A?",
    input: 100,
    output: 20,
  }));
  await app.register(fastifyStatic, { root: resolve("dist") });
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  const manager = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  try {
    await login(page, url);
    await login(manager, url, "9000000004");
    await expect(manager.getByText("Inbox 0")).toBeVisible();
    const input = page.getByLabel("Message", { exact: true });
    await input.fill("@");
    await expect(page.locator(".suggest")).toHaveCount(2);
    await input.fill("@Society @Maintenance help");
    await expect(page.getByRole("alert")).toContainText("one agent");
    await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
    await page
      .getByRole("button", { name: "@Maintenance", exact: true })
      .click();
    await expect(input).toHaveValue("@Maintenance help");
    await input.fill("@ma");
    await input.press("Tab");
    await expect(input).toHaveValue("@Maintenance ");
    await input.pressSequentially("Lift in Tower A stopped");
    await page.screenshot({ path: "test-results/agents.png" });
    await input.press("Enter");
    await expect(page.locator(".agent")).toContainText("Maintenance Helpdesk");
    await expect(manager.getByText("Inbox 1")).toBeVisible();
    await expect(page.getByText("Inbox 0")).toBeVisible();
    await manager.getByText("Inbox 1").click();
    await expect(manager.getByText("Fault in Tower A")).toBeVisible();
    await manager.getByRole("button", { name: "Notes" }).click();
    await expect(
      manager.getByText("Private notes · @Maintenance"),
    ).toBeVisible();
    await manager.getByRole("button", { name: /Pending/ }).click();
    await manager.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByText(/Approved by Arjun/)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360);
  } finally {
    await manager.close();
    await page.close();
    app.server.closeAllConnections();
    await app.close();
  }
});

test("create a private agent with a manual handle and add it to a group", async ({
  page,
}) => {
  const app = createApp(":memory:", async (_, agent) => ({
    action: "ANSWER",
    reason: "GROUNDED",
    reply: agent.purpose,
  }));
  await app.register(fastifyStatic, { root: resolve("dist") });
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  try {
    await page.setViewportSize({ width: 360, height: 640 });
    await login(page, url);
    await page.getByLabel("Chats", { exact: true }).click();
    await page.getByText("My agents").click();
    await page.getByText("+ New agent").click();
    await page.getByLabel("Name", { exact: true }).fill("Study Desk");
    await page.getByLabel("Handle", { exact: true }).fill("StudyDesk");
    await page.getByLabel("Purpose").fill("Class schedules");
    await page.getByText("Create agent").click();
    await expect(page.getByText("@StudyDesk")).toBeVisible();
    await page.getByLabel("Configure @StudyDesk").click();
    await page.getByLabel("Purpose").fill("Updated class schedules");
    await page.getByLabel("Behaviour").fill("Be concise.");
    await page.getByLabel("Escalation rules").fill("Review changes.");
    await page.getByText("+ Add FAQ").click();
    await page.getByLabel("Question 1").fill("When is algebra?");
    await page.getByLabel("Answer 1").fill("Tuesday at 4 PM.");
    await page.getByText("+ Add FAQ").click();
    await page.getByText("Remove FAQ 2").click();
    await page.screenshot({ path: "test-results/configure-agent.png" });
    expect(
      await page.evaluate(() => document.body.scrollWidth),
    ).toBeLessThanOrEqual(360);
    await page.getByText("Save changes").click();
    await page.getByLabel("Configure @StudyDesk").click();
    await expect(page.getByLabel("Answer 1")).toHaveValue("Tuesday at 4 PM.");
    // Leaving with unsaved edits asks first. Leaving without edits does not.
    await page.getByLabel("Behaviour").fill("Unsaved");
    page.once("dialog", (d) => d.dismiss());
    await page.getByLabel("Back to my agents").click();
    await expect(page.getByLabel("Behaviour")).toHaveValue("Unsaved");
    await page.getByLabel("Behaviour").fill("Be concise.");
    await page.getByLabel("Back to my agents").click();
    await page.getByLabel("Back to chats").click();
    await page.getByText("Gulmohar Heights", { exact: true }).click();
    await page.getByText("Group info", { exact: true }).click();
    await page.getByText("Add agent", { exact: true }).click();
    await expect(page.getByText("Chat with @StudyDesk")).toBeVisible();
    await page.getByText("Chat with @StudyDesk").click();
    const input = page.getByLabel("Message", { exact: true });
    await input.fill("Hello");
    await input.press("Enter");
    await expect(page.locator("article.agent")).toContainText(
      "Updated class schedules",
    );
  } finally {
    await page.close();
    await app.close();
  }
});

test("owner tests and shares an unpublished agent with a private DM at 360px", async ({
  page,
  browser,
}) => {
  const app = createApp(":memory:", async () => ({
    action: "ANSWER",
    reason: "GROUNDED",
    reply: "Class starts at noon.",
  }));
  await app.register(fastifyStatic, { root: resolve("dist") });
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  const recipient = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  try {
    await page.setViewportSize({ width: 360, height: 640 });
    await login(page, url, "9000000002");
    await login(recipient, url);
    await page.getByLabel("Chats", { exact: true }).click();
    await page.getByText("My agents").click();
    await page.getByText("+ New agent").click();
    await page.getByLabel("Name", { exact: true }).fill("Study Desk");
    await page.getByLabel("Handle", { exact: true }).fill("StudyDesk");
    await page.getByLabel("Purpose").fill("Class schedules");
    await page.getByText("Create agent").click();
    await page.getByRole("button", { name: "Chat", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Study Desk" }),
    ).toBeVisible();
    await page.getByLabel("Message", { exact: true }).fill("Owner test");
    await page.getByLabel("Message", { exact: true }).press("Enter");
    await expect(page.locator("article.agent")).toContainText(
      "Class starts at noon.",
    );
    await page.getByLabel("Chats", { exact: true }).click();
    await page.getByText("My agents").click();
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await page.getByLabel("Recipient mobile number").fill("9000000001");
    await page.screenshot({ path: "test-results/share-agent.png" });
    await page.getByText("Send agent").click();
    await expect(page.getByText("Shared @StudyDesk")).toBeVisible();
    await recipient.getByLabel("Chats", { exact: true }).click();
    await recipient.getByText("Rahul", { exact: true }).click();
    await expect(recipient.getByText("Chat with agent")).toBeVisible();
    await recipient.screenshot({ path: "test-results/agent-card.png" });
    await recipient.getByText("Chat with agent").click();
    await expect(
      recipient.getByRole("heading", { name: "Study Desk" }),
    ).toBeVisible();
    await expect(recipient.locator("article")).toHaveCount(0);
    await recipient.getByLabel("Message", { exact: true }).fill("Class time?");
    await recipient.getByLabel("Message", { exact: true }).press("Enter");
    await expect(recipient.locator("article.agent")).toContainText(
      "Class starts at noon.",
    );
    await recipient.getByLabel("Chats", { exact: true }).click();
    await recipient.getByText("New chat", { exact: true }).click();
    await recipient.getByText("Chat with @StudyDesk").click();
    await expect(
      recipient.getByText("Class time?", { exact: true }),
    ).toBeVisible();
  } finally {
    await recipient.close();
    await page.close();
    await app.close();
  }
});

test("owner takes over an escalated request and adds a note for one person at 360px", async ({
  page,
  browser,
}) => {
  let calls = 0;
  const app = createApp(":memory:", async (_messages, agent) =>
    ++calls === 2
      ? {
          action: "ESCALATE",
          reason: "APPROVAL_REQUIRED",
          reply: "Reply 2",
          summary: "Rahul wants the hall.",
          draft: "The hall is yours.",
        }
      : {
          action: "ANSWER",
          reason: "GROUNDED",
          reply: agent.notes[0]?.text ?? "Reply " + calls,
        },
  );
  await app.register(fastifyStatic, { root: resolve("dist") });
  const url = await app.listen({ host: "127.0.0.1", port: 0 });
  const resident = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  // Send from the resident's phone.
  const ask = async (text: string) => {
    await resident.getByRole("textbox").fill(text);
    await resident.getByRole("button", { name: "Send" }).click();
  };
  try {
    await login(page, url);
    await login(resident, url, "9000000002");
    await ask("@Society First?");
    await ask("@Society Second?");
    await expect(page.getByText("Reply 2")).toBeVisible();
    // Only the escalated request offers takeover, and only to the agent owner.
    await expect(page.getByRole("button", { name: "Take over" })).toHaveCount(
      1,
    );
    await expect(
      resident.getByRole("button", { name: "Take over" }),
    ).toHaveCount(0);
    await expect(
      page
        .locator("article", { hasText: "Reply 2" })
        .getByRole("button", { name: "Take over" }),
    ).toBeVisible();
    await page.screenshot({ path: "test-results/takeover-chat.png" });
    await page.getByRole("button", { name: "Take over" }).click();
    await expect(page.getByText("Rahul wants the hall.")).toBeVisible();
    await expect(
      resident.getByText(/Priya is now assisting Rahul/),
    ).toBeVisible();
    // Handing back without a reply keeps the request pending, so it can be taken over again.
    await page.getByRole("button", { name: "Hand back to AI" }).click();
    await expect(page.getByText(/still needs your answer/)).toBeVisible();
    await page.getByRole("button", { name: "Back to chat" }).click();
    await page.getByRole("button", { name: "Take over" }).click();
    await ask("@Society Still there?");
    await expect(page.getByText(/Still there/)).toBeVisible();
    expect(calls).toBe(2);
    await page.getByLabel("Reply to Rahul").fill("Yes, I am here.");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(resident.getByText("Yes, I am here.")).toBeVisible();
    // The resident answers that message, and it reaches the open card.
    await resident.getByRole("button", { name: "Reply" }).last().click();
    await expect(resident.locator(".attach")).toContainText("Yes, I am here.");
    await resident.screenshot({ path: "test-results/reply.png" });
    await resident.getByRole("textbox").fill("Great, 5 PM.");
    await resident.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Great, 5 PM.")).toBeVisible();
    await page.screenshot({ path: "test-results/takeover-card.png" });
    await page.getByRole("button", { name: "Hand back to AI" }).click();
    await expect(
      resident.getByText(/Priya handed Rahul back to @Society/),
    ).toHaveCount(2);
    await expect(page.getByText(/Priya handed back to AI/)).toHaveCount(2);
    await expect(page.getByText(/Priya took over/)).toHaveCount(2);
    await page.screenshot({ path: "test-results/takeover-history.png" });
    await page.getByRole("button", { name: "Notes" }).click();
    await page.getByLabel("Applies to").selectOption("user:demo-2");
    await page.getByLabel("Note", { exact: true }).fill("Delivery is free.");
    await page.getByText("Save note").click();
    await expect(page.getByText("Only Rahul", { exact: true })).toBeVisible();
    expect(
      await page.locator(".reviews").evaluate((el) => el.scrollWidth),
    ).toBeLessThanOrEqual(360);
    await page.screenshot({ path: "test-results/person-note.png" });
    await ask("@Society Delivery?");
    await expect(resident.getByText("Delivery is free.")).toBeVisible();
  } finally {
    await resident.close();
    await app.close();
  }
});
