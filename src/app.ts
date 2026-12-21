import { failure, mention, type deepseek, type Outcome } from "./society.ts";
import { openDatabase } from "./database.ts";
import { registerAuth } from "./auth.ts";
import Fastify from "fastify";
import type { ServerResponse } from "node:http";
import { limit, type Message, type Send } from "./chat.ts";

import { openMessages } from "./messages.ts";
export function createApp(
  path = ":memory:",
  ask?: ReturnType<typeof deepseek>,
) {
  const app = Fastify({
    bodyLimit: 8192,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  const db = openDatabase(path);
  const store = openMessages(db);
  let closed = false;
  app.addHook("onClose", async () => {
    closed = true;
    store.close();
  });
  const streams = new Map<
    ServerResponse,
    { session: string; expires: number }
  >();
  function broadcast(frame: string) {
    for (const [stream, meta] of streams) {
      if (meta.expires > Date.now()) stream.write(frame);
    }
  }
  const sessionKey = registerAuth(
    app,
    db,
    (id) => {
      for (const [stream, meta] of streams)
        if (meta.session === id) {
          streams.delete(stream);
          stream.end("event: logout\ndata: {}\n\n");
        }
    },
    ({ id, name }) =>
      broadcast(
        "event: rename\ndata: " + JSON.stringify({ id, name }) + "\n\n",
      ),
  );

  const active = new Set<string>();
  async function respond(m: Message) {
    let result: Outcome = failure("NO_KEY");
    const question = m.text.replace(mention, " ").trim();
    if (!question)
      result = {
        action: "ANSWER",
        reason: "HELP",
        reply: "Ask me about the gym, clubhouse or visitor parking.",
      };
    else if (ask && active.size < 4 && !active.has(m.sender)) {
      active.add(m.sender);
      try {
        result = await ask(
          [...store.context(m), { role: "user", content: question }],
          store.agent(),
          m.name,
        );
      } catch {
        result = failure("PROVIDER_ERROR");
      } finally {
        active.delete(m.sender);
      }
    } else if (ask)
      result = {
        ...failure("BUSY"),
        reply: "I’m still handling another request. Please ask again shortly.",
      };
    if (closed) return;
    const saved = store.answer(m, result);
    if (saved) broadcast(frame(saved));
  }
  const epoch = crypto.randomUUID();
  const frame = (m: Message) =>
    "id: " + epoch + ":" + m.seq + "\ndata: " + JSON.stringify(m) + "\n\n";

  app.get<{ Querystring: { before?: string } }>(
    "/messages",
    async ({ query }, reply) => {
      reply.header("Cache-Control", "no-store");
      const before = Number(query.before);
      if (
        query.before !== undefined &&
        (!Number.isSafeInteger(before) || before < 1)
      )
        return reply.code(400).send({ error: "Invalid cursor" });
      return store.page(query.before === undefined ? undefined : before);
    },
  );

  app.post<{ Body: Send }>(
    "/messages",
    {
      schema: {
        body: {
          type: "object",
          required: ["id", "text"],
          additionalProperties: false,
          properties: {
            id: { type: "string", format: "uuid" },

            text: {
              type: "string",
              minLength: 1,
              maxLength: limit,
              pattern: "\\S",
            },
          },
        },
      },
    },
    async ({ body, account }, reply) => {
      const { message, created } = store.save({ ...body, sender: account!.id });
      if (!created)
        return message.text === body.text
          ? message
          : reply.code(409).send({ error: "Message ID reused" });
      broadcast(frame(message));
      reply.code(201).send(message);
      if (mention.test(message.text))
        void respond(message).catch(() =>
          app.log.error("Could not store the agent reply"),
        );
      return reply;
    },
  );

  app.get("/events", (request, reply) => {
    reply.hijack();
    const stream = reply.raw;
    stream.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    });
    const [session, seq] = String(request.headers["last-event-id"] || "").split(
      ":",
    );
    // Snapshot and subscription share a synchronous turn so initial messages cannot fall in a gap.
    const latest = store.latest();
    const missed =
      session === epoch &&
      Number.isSafeInteger(+seq) &&
      +seq >= 0 &&
      +seq <= latest
        ? store.after(+seq)
        : null;
    // Bound reconnect traffic. Older messages remain available through pagination.
    if (missed && missed.length <= 30) {
      stream.write(": connected\n\n");
      for (const m of missed) stream.write(frame(m));
    } else {
      stream.write(
        "event: snapshot\nid: " +
          epoch +
          ":" +
          latest +
          "\ndata: " +
          JSON.stringify(store.page()) +
          "\n\n",
      );
    }
    const expires = request.account!.expires;
    streams.set(stream, { session: sessionKey(request), expires });
    const timer = setInterval(
      () =>
        expires <= Date.now()
          ? stream.end("event: logout\ndata: {}\n\n")
          : stream.write(": ping\n\n"),
      20000,
    );
    stream.on("close", () => {
      clearInterval(timer);
      streams.delete(stream);
    });
  });
  app.addHook("preClose", async () => {
    for (const stream of streams.keys()) stream.end();
  });
  return app;
}
