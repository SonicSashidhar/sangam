import Fastify from "fastify";
import type { ServerResponse } from "node:http";
import { users, limit, key, type Message, type Send } from "./chat.ts";

export function createApp() {
  const app = Fastify({
    bodyLimit: 8192,
    ajv: { customOptions: { coerceTypes: false } },
  });
  const history: Message[] = [];
  const byId = new Map<string, Message>();
  const streams = new Set<ServerResponse>();
  const epoch = crypto.randomUUID();
  const frame = (m: Message) =>
    "id: " + epoch + ":" + m.seq + "\ndata: " + JSON.stringify(m) + "\n\n";

  app.get<{ Querystring: { before?: string } }>(
    "/messages",
    async ({ query }, reply) => {
      reply.header("Cache-Control", "no-store");
      const end = Math.max(
        0,
        Math.min(history.length, (Number(query.before) || Infinity) - 1),
      );
      return history.slice(Math.max(0, end - 30), end);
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
      const { id, sender, text } = body;
      const old = byId.get(key(body));
      if (old)
        return old.text === text
          ? old
          : reply.code(409).send({ error: "Message ID reused" });
      const message = {
        id,
        sender,
        text,
        seq: history.length + 1,
        time: Date.now(),
      };
      history.push(message);
      byId.set(key(message), message);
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
    if (
      session === epoch &&
      Number.isSafeInteger(+seq) &&
      +seq >= 0 &&
      +seq <= history.length
    ) {
      stream.write(": connected\n\n");
      for (const m of history.slice(+seq)) stream.write(frame(m));
    } else {
      stream.write(
        "event: snapshot\nid: " +
          epoch +
          ":" +
          history.length +
          "\ndata: " +
          JSON.stringify(history.slice(-30)) +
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
