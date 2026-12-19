import Fastify from "fastify";
import type { ServerResponse } from "node:http";
import { users, limit, type Message, type Send } from "./chat.ts";

import { openMessages } from "./messages.ts";
export function createApp(path = ":memory:") {
  const app = Fastify({
    bodyLimit: 8192,
    ajv: { customOptions: { coerceTypes: false } },
  });
  const store = openMessages(path);
  app.addHook("onClose", async () => store.close());
  const streams = new Set<ServerResponse>();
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
          required: ["id", "sender", "text"],
          properties: {
            id: { type: "string", format: "uuid" },
            sender: { type: "string", enum: users },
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
    async ({ body }, reply) => {
      const { message, created } = store.save(body);
      if (!created)
        return message.text === body.text
          ? message
          : reply.code(409).send({ error: "Message ID reused" });
      for (const stream of streams) stream.write(frame(message));
      return reply.code(201).send(message);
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
    streams.add(stream);
    const timer = setInterval(() => stream.write(": ping\n\n"), 20000);
    stream.on("close", () => {
      clearInterval(timer);
      streams.delete(stream);
    });
  });
  app.addHook("preClose", async () => {
    for (const stream of streams) stream.end();
  });
  return app;
}
