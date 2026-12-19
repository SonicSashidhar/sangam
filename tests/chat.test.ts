import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Send, Message } from "../src/chat.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.ts";
test("validate messages and deduplicate retries per sender", async (t) => {
  const app = createApp();
  t.after(() => {
    app.server.closeAllConnections();
    return app.close();
  });
  const payload = { id: crypto.randomUUID(), text: "नमस्ते", sender: "Priya" };
  const post = (changes = {}) =>
    app.inject({
      method: "POST",
      url: "/messages",
      payload: { ...payload, ...changes },
    });
  for (const bad of [
    { text: " " },
    { text: "x".repeat(1001) },
    { sender: "other" },
    { id: "1" },
  ])
    assert.equal((await post(bad)).statusCode, 400);
  assert.equal((await post()).statusCode, 201);
  assert.equal((await post()).statusCode, 200);
  assert.equal((await post({ text: "changed" })).statusCode, 409);
  assert.equal((await post({ sender: "Rahul" })).statusCode, 201);
  assert.equal((await app.inject("/messages")).json().length, 2);
});
test("history is paged in chronological order", async (t) => {
  const app = createApp();
  t.after(() => {
    app.server.closeAllConnections();
    return app.close();
  });
  for (let i = 1; i <= 32; i++)
    await app.inject({
      method: "POST",
      url: "/messages",
      payload: { id: crypto.randomUUID(), sender: "Rahul", text: String(i) },
    });
  const latest = (await app.inject("/messages")).json();
  assert.equal(latest.length, 30);
  assert.equal(latest[0].seq, 3);
  assert.equal((await app.inject("/messages?before=3")).json()[1].seq, 2);
});

test("SSE reconnect replays only missed messages and resets stale cursors", async (t) => {
  const app = createApp();
  const url = await app.listen({ port: 0, host: "127.0.0.1" });
  t.after(() => {
    app.server.closeAllConnections();
    return app.close();
  });
  async function firstFrame(cursor = "") {
    const response = await fetch(url + "/events", {
      headers: { "Last-Event-ID": cursor },
      signal: AbortSignal.timeout(3000),
    });
    const reader = response.body!.getReader();
    let data = "";
    const decoder = new TextDecoder();
    try {
      while (!data.includes("id: ") || !data.endsWith("\n\n")) {
        const part = await reader.read();
        if (part.done) throw Error("premature disconnect");
        data += decoder.decode(part.value, { stream: true });
      }
      return data;
    } finally {
      await reader.cancel();
    }
  }
  const post = (text: string) =>
    app.inject({
      method: "POST",
      url: "/messages",
      payload: { sender: "Rahul", id: crypto.randomUUID(), text },
    });
  await post("first");
  const initial = await firstFrame();
  const cursor = initial.match(/id: (.+)/)![1];
  await post("second");
  const resumed = await firstFrame(cursor);
  assert.match(resumed, /second/);
  assert.doesNotMatch(resumed, /first/);
  assert.match(await firstFrame("old:1"), /event: snapshot/);
});

test("32 messages keep their order, timestamps and retry keys across restart", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "sangam-"));
  const path = join(dir, "chat.sqlite");
  let app = createApp(path);
  t.after(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const post = (payload: Send) =>
    app.inject({ method: "POST", url: "/messages", payload });
  const sent: Message[] = [];
  for (let i = 1; i <= 32; i++) {
    const response = await post({
      sender: i % 2 ? "Priya" : "Rahul",
      id: crypto.randomUUID(),
      text: "संदेश " + i,
    });
    assert.equal(response.statusCode, 201);
    sent.push(response.json());
  }
  await app.close();
  app = createApp(path);
  const { id, sender, text } = sent[0];
  const retry = await post({ id, sender, text });
  assert.equal(retry.statusCode, 200);
  assert.deepEqual(retry.json(), sent[0]);
  assert.equal((await post({ id, sender, text: "different" })).statusCode, 409);
  const latest = (await app.inject("/messages")).json<Message[]>();
  const older = (await app.inject("/messages?before=" + latest[0].seq)).json<
    Message[]
  >();
  assert.equal(latest.length, 30);
  assert.equal(older.length, 2);
  assert.deepEqual([...older, ...latest], sent);
  assert.equal((await app.inject("/messages?before=abc")).statusCode, 400);
});
