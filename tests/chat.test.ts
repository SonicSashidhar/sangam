import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Send, Message } from "../src/chat.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.ts";
async function login(app: ReturnType<typeof createApp>, phone = "9000000001") {
  const step = await app.inject({
    method: "POST",
    url: "/auth/request-otp",
    payload: { phone },
  });
  const res = await app.inject({
    method: "POST",
    url: "/auth/verify-otp",
    cookies: { challenge: step.cookies[0].value },
    payload: { otp: "123456" },
  });
  assert.equal(res.statusCode, 200);
  return { sangam: res.cookies.find((c) => c.name === "sangam")!.value };
}
test("validate messages and deduplicate retries per sender", async (t) => {
  const app = createApp();
  const cookies = await login(app);
  t.after(() => {
    app.server.closeAllConnections();
    return app.close();
  });
  const payload = { id: crypto.randomUUID(), text: "नमस्ते" };
  const post = (changes = {}, session = cookies) =>
    app.inject({
      method: "POST",
      url: "/messages",
      cookies: session,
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
  assert.equal(
    (await post({}, await login(app, "9000000002"))).statusCode,
    201,
  );
  assert.equal(
    (await app.inject({ cookies, url: "/messages" })).json().length,
    2,
  );
});
test("history is paged in chronological order", async (t) => {
  const app = createApp();
  const cookies = await login(app);
  t.after(() => {
    app.server.closeAllConnections();
    return app.close();
  });
  for (let i = 1; i <= 32; i++)
    await app.inject({
      method: "POST",
      url: "/messages",
      cookies,
      payload: { id: crypto.randomUUID(), text: String(i) },
    });
  const latest = (await app.inject({ cookies, url: "/messages" })).json();
  assert.equal(latest.length, 30);
  assert.equal(latest[0].seq, 3);
  assert.equal(
    (await app.inject({ cookies, url: "/messages?before=3" })).json()[1].seq,
    2,
  );
});

test("SSE reconnect replays only missed messages and resets stale cursors", async (t) => {
  const app = createApp();
  const cookies = await login(app);
  const url = await app.listen({ port: 0, host: "127.0.0.1" });
  t.after(() => {
    app.server.closeAllConnections();
    return app.close();
  });
  async function firstFrame(cursor = "") {
    const response = await fetch(url + "/events", {
      headers: { "Last-Event-ID": cursor, cookie: "sangam=" + cookies.sangam },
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
      cookies,
      payload: { id: crypto.randomUUID(), text },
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
  const cookies = await login(app);
  const other = await login(app, "9000000002");
  t.after(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const post = (payload: Send, session = cookies) =>
    app.inject({ method: "POST", url: "/messages", cookies: session, payload });
  const sent: Message[] = [];
  for (let i = 1; i <= 32; i++) {
    const response = await post(
      {
        id: crypto.randomUUID(),
        text: "संदेश " + i,
      },
      i % 2 ? cookies : other,
    );
    assert.equal(response.statusCode, 201);
    sent.push(response.json());
  }
  await app.close();
  app = createApp(path);
  const { id, text } = sent[0];
  const retry = await post({ id, text });
  assert.equal(retry.statusCode, 200);
  assert.deepEqual(retry.json(), sent[0]);
  assert.equal((await post({ id, text: "different" })).statusCode, 409);
  const latest = (await app.inject({ cookies, url: "/messages" })).json<
    Message[]
  >();
  const older = (
    await app.inject({ cookies, url: "/messages?before=" + latest[0].seq })
  ).json<Message[]>();
  assert.equal(latest.length, 30);
  assert.equal(older.length, 2);
  assert.deepEqual([...older, ...latest], sent);
  assert.equal(
    (await app.inject({ cookies, url: "/messages?before=abc" })).statusCode,
    400,
  );
});

test("chat requires a session and registration needs a verified phone", async (t) => {
  const app = createApp();
  t.after(() => app.close());
  for (const url of ["/messages", "/events", "/auth/me"])
    assert.equal((await app.inject(url)).statusCode, 401);
  assert.equal(
    (
      await app.inject({
        url: "/messages",
        method: "POST",
        payload: { id: crypto.randomUUID(), text: "test" },
      })
    ).statusCode,
    401,
  );
  const otp = (phone: string) =>
    app.inject({
      method: "POST",
      url: "/auth/request-otp",
      payload: { phone },
    });
  assert.equal((await otp("123")).statusCode, 400);
  const cookies = {
    challenge: (await otp("+91 90000 00001")).cookies[0].value,
  };
  const verify = (otp: string) =>
    app.inject({
      method: "POST",
      url: "/auth/verify-otp",
      payload: { otp },
      cookies,
    });
  assert.equal((await verify("111111")).statusCode, 400);
  assert.equal(
    (
      await app.inject({
        url: "/auth/complete-profile",
        method: "POST",
        cookies,
        payload: { name: "New" },
      })
    ).statusCode,
    403,
  );
  const res = await verify("123456");
  assert.equal(res.json().name, "Priya");
  assert.ok(res.cookies.find((c) => c.name === "sangam")?.httpOnly);
  assert.equal((await verify("123456")).statusCode, 400);
});

test("renaming preserves ownership and logging out revokes just one session", async (t) => {
  const app = createApp();
  t.after(() => app.close());
  const cookies = await login(app);
  const other = await login(app);
  const m = (
    await app.inject({
      url: "/messages",
      method: "POST",
      cookies,
      payload: { id: crypto.randomUUID(), text: "Hello" },
    })
  ).json();
  const patch = (payload: object) =>
    app.inject({ url: "/users/me", method: "PATCH", cookies, payload });
  assert.equal(
    (await patch({ phone: "9000000002", name: "Changed" })).statusCode,
    400,
  );
  assert.equal((await patch({ name: "   " })).statusCode, 400);
  assert.equal((await patch({ name: "Priya S" })).statusCode, 200);
  const messages = (await app.inject({ url: "/messages", cookies })).json();
  assert.deepEqual(messages, [{ ...m, name: "Priya S" }]);
  assert.equal(messages[0].phone, undefined);
  await app.inject({ url: "/auth/logout", method: "POST", cookies });
  assert.equal(
    (await app.inject({ url: "/messages", cookies })).statusCode,
    401,
  );
  assert.equal((await app.inject({ url: "/events", cookies })).statusCode, 401);
  assert.equal(
    (await app.inject({ url: "/auth/me", cookies: other })).json().name,
    "Priya S",
  );
});
