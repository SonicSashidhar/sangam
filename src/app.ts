import { failure, type deepseek, type Outcome } from "./society.ts";
import { openDatabase } from "./database.ts";
import { registerAuth } from "./auth.ts";
import Fastify from "fastify";
import type { ServerResponse } from "node:http";
import {
  targets,
  mentionPattern,
  type agents,
  limit,
  type Message,
  type Note,
  type Send,
  type Resolution,
} from "./chat.ts";

import { openMessages } from "./messages.ts";
// Build the chat server with its database, session checks and optional agent.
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
  // Close storage and prevent late agent responses from writing to it.
  app.addHook("onClose", async () => {
    closed = true;
    store.close();
  });
  const streams = new Map<
    ServerResponse,
    { session: string; expires: number; user: string }
  >();
  // Send a room event to every connected session that has not expired.
  function broadcast(frame: string) {
    for (const [stream, meta] of streams) {
      if (meta.expires > Date.now()) stream.write(frame);
    }
  }
  const sessionKey = registerAuth(
    app,
    db,
    // Disconnect every tab sharing the revoked session.
    (id) => {
      for (const [stream, meta] of streams)
        if (meta.session === id) {
          streams.delete(stream);
          stream.end("event: logout\ndata: {}\n\n");
        }
    },
    // Share the new display name without exposing the account phone number.
    ({ id, name }) =>
      broadcast(
        "event: rename\ndata: " + JSON.stringify({ id, name }) + "\n\n",
      ),
  );

  // Count only pending requests owned by this agent owner.
  function inboxEvent(owner: string) {
    const row = { ...store.pending(owner), agent: store.ownedBy(owner) };
    return "event: inbox\ndata: " + JSON.stringify(row) + "\n\n";
  }
  // Signal a changed inbox without putting summaries or drafts on the shared stream.
  function notifyOwner(trigger: number) {
    const owner = store.ownerFor(trigger);
    const event = inboxEvent(owner);
    for (const [stream, meta] of streams)
      if (meta.user === owner && meta.expires > Date.now()) stream.write(event);
  }
  // Keep note content out of chat, snapshots and public event streams.
  app.get("/notes", async (req, reply) => {
    const agentId = store.ownedBy(req.account!.id);
    if (!agentId) return reply.code(403).send();
    return store.notes(agentId);
  });
  // Store a temporary fact with an optional exclusive expiry.
  app.post<{ Body: Pick<Note, "scope" | "text" | "expires"> }>(
    "/notes",
    async (req, reply) => {
      const agentId = store.ownedBy(req.account!.id);
      if (!agentId) return reply.code(403).send();
      const body = req.body;
      if (
        !body ||
        !["agent", "room"].includes(body.scope) ||
        typeof body.text !== "string" ||
        !body.text.trim() ||
        body.text.length > 500 ||
        Object.keys(body).length !== 3 ||
        (body.expires !== null &&
          (!Number.isSafeInteger(body.expires) ||
            body.expires <= Date.now() ||
            body.expires > 8640000000000000))
      )
        return reply.code(400).send();
      store.addNote(agentId, body.scope, body.text.trim(), body.expires);
      return reply.code(201).send(store.notes(agentId));
    },
  );
  // Return the updated list so the owner can see the remaining overrides.
  app.delete<{ Params: { id: string } }>("/notes/:id", async (req, reply) => {
    const agentId = store.ownedBy(req.account!.id);
    if (!agentId) return reply.code(403).send();
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return reply.code(400).send();
    if (!store.deleteNote(agentId, id)) return reply.code(404).send();
    return store.notes(agentId);
  });
  // List pending and resolved reviews for the signed-in owner.
  app.get("/escalations", async (req, reply) => {
    const owner = req.account!.id;
    if (!store.ownedBy(owner)) return reply.code(403).send();
    return store.inbox(owner);
  });
  // Accept a server-side draft or the exact text written by the owner.
  app.post<{ Params: { id: string }; Body: Resolution }>(
    "/escalations/:id/resolve",
    async (req, reply) => {
      const owner = req.account!.id;
      if (!store.ownedBy(owner)) return reply.code(403).send();
      const { body } = req;
      if (
        !/^\d+$/.test(req.params.id) ||
        !Number.isSafeInteger(Number(req.params.id)) ||
        !body ||
        (body.action === "APPROVE"
          ? Object.keys(body).length !== 1
          : !["EDIT", "REPLY", "DECLINE"].includes(body.action) ||
            typeof body.reply !== "string" ||
            !body.reply.trim() ||
            body.reply.length > limit ||
            Object.keys(body).length !== 2)
      )
        return reply.code(400).send();
      const saved = store.resolve(Number(req.params.id), owner, body);
      if (typeof saved === "number") return reply.code(saved).send();
      broadcast(frame(saved));
      notifyOwner(saved.replyTo!);
      return saved;
    },
  );
  const active = new Set<string>();
  // Run a mention within concurrency limits and publish the saved outcome.
  async function respond(m: Message, target: (typeof agents)[number]) {
    let result: Outcome = failure("NO_KEY");
    const question = m.text.replace(mentionPattern(target.handle), " ").trim();
    const slot = m.sender + ":" + target.id;
    if (!question)
      result = {
        action: "ANSWER",
        reason: "HELP",
        reply:
          target.id === "maintenance"
            ? "Ask me about the repair desk, lift faults or leaks."
            : "Ask me about the gym, clubhouse or visitor parking.",
      };
    else if (ask && active.size < 4 && !active.has(slot)) {
      active.add(slot);
      try {
        const agent = store.agent(target.id);
        result = await ask(
          [...store.context(m, target.id), { role: "user", content: question }],
          agent,
          m.name,
        );
        // Discard a stale answer if notes expired or changed during the model call.
        if (
          !closed &&
          store
            .notes(target.id)
            .map((n) => n.id)
            .join() !== agent.notes.map((n) => n.id).join()
        )
          result = {
            ...failure("CONTEXT_CHANGED"),
            input: result.input,
            output: result.output,
            reply: "Agent information changed. Please ask again.",
          };
      } catch {
        result = failure("PROVIDER_ERROR");
      } finally {
        active.delete(slot);
      }
    } else if (ask)
      result = {
        ...failure("BUSY"),
        reply: "I’m still handling another request. Please ask again shortly.",
      };
    if (closed) return;
    const saved = store.answer(m, target.id, result);
    if (saved) broadcast(frame(saved));
    if (saved?.waiting) notifyOwner(m.seq);
  }
  const epoch = crypto.randomUUID();
  // Encode the server epoch and message sequence in a resumable SSE frame.
  const frame = (m: Message) =>
    "id: " + epoch + ":" + m.seq + "\ndata: " + JSON.stringify(m) + "\n\n";

  // Return one page of room history before the optional cursor.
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

  // Save a human message and trigger the agent only on a new mention.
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

            detailFor: {
              type: "integer",
              minimum: 1,
              maximum: Number.MAX_SAFE_INTEGER,
            },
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
      const addressed = body.detailFor ? [] : targets(body.text);
      if (addressed.length > 1)
        return reply.code(400).send({ error: "Mention one agent at a time." });
      const target = addressed[0];
      const result = store.save({ ...body, sender: account!.id }, target?.id);
      if (!result)
        return reply.code(409).send({ error: "Request no longer open" });
      const { message, created } = result;
      if (!created)
        return message.text === body.text &&
          message.replyTo === (body.detailFor ?? null)
          ? message
          : reply.code(409).send({ error: "Message ID reused" });
      broadcast(frame(message));
      reply.code(201).send(message);
      if (body.detailFor) notifyOwner(body.detailFor);
      else if (target)
        void respond(message, target).catch(() =>
          app.log.error("Could not store the agent reply"),
        );
      return reply;
    },
  );

  // Resume the event stream or send a fresh snapshot for an invalid cursor.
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
    const user = request.account!.id;
    streams.set(stream, { session: sessionKey(request), expires, user });
    if (store.ownedBy(user)) stream.write(inboxEvent(user));
    const timer = setInterval(
      () =>
        expires <= Date.now()
          ? stream.end("event: logout\ndata: {}\n\n")
          : stream.write(": ping\n\n"),
      20000,
    );
    // Release the heartbeat and subscription when the client disconnects.
    stream.on("close", () => {
      clearInterval(timer);
      streams.delete(stream);
    });
  });
  // End open event streams so shutdown can finish.
  app.addHook("preClose", async () => {
    for (const stream of streams.keys()) stream.end();
  });
  return app;
}
