import { registerAgents, owned, directory } from "./agents.ts";
import { failure, type deepseek, type Outcome } from "./society.ts";
import { detect, phrases, type Language } from "./language.ts";
import { registerRooms } from "./rooms.ts";
import { openDatabase } from "./database.ts";
import { registerAuth } from "./auth.ts";
import Fastify from "fastify";
import type { ServerResponse } from "node:http";
import {
  demoRoom,
  targets,
  mentionPattern,
  type AgentSummary,
  limit,
  type Message,
  type Note,
  type Send,
  type ReviewCommand,
} from "./chat.ts";

declare module "fastify" {
  interface FastifyRequest {
    room: string;
  }
}
import { openMessages } from "./messages.ts";
// Build the chat server with its database, session checks and optional agent.
export function createApp(
  path = ":memory:",
  ask?: ReturnType<typeof deepseek>,
  timeout = 15 * 60_000,
) {
  const app = Fastify({
    bodyLimit: 8192,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  const db = openDatabase(path);
  const store = openMessages(db, timeout);
  let closed = false;
  // Close storage and prevent late agent responses from writing to it.
  app.addHook("onClose", async () => {
    closed = true;
    clearInterval(overdue);
    store.close();
  });
  const streams = new Map<
    ServerResponse,
    {
      session: string;
      expires: number;
      user: string;
      room: string;
      previews: boolean;
    }
  >();
  // Send a room event to every connected session that has not expired.
  function broadcast(room: string, frame: string) {
    for (const [stream, meta] of streams) {
      if (meta.room === room && meta.expires > Date.now()) stream.write(frame);
    }
  }
  // Send only a short preview to a visible chat list, after checking current membership.
  function publish(m: Message) {
    broadcast(m.room, frame(m));
    if ((m.event === "JOIN" || m.event === "BACK") && rooms.agentChat(m.room))
      broadcast(
        m.room,
        "event: live\ndata: " + (m.event === "JOIN" ? m.replyTo : 0) + "\n\n",
      );
    const preview =
      "event: preview\ndata: " +
      JSON.stringify({
        room: m.room,
        seq: m.seq,
        time: m.time,
        sender: m.sender,
        name: m.name,
        text: m.text.slice(0, 90),
      }) +
      "\n\n";
    for (const [stream, meta] of streams) {
      if (
        meta.previews &&
        meta.room !== m.room &&
        meta.expires > Date.now() &&
        rooms.role(m.room, meta.user)
      )
        stream.write(preview);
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
    ({ id, name }) => {
      for (const row of db
        .prepare("SELECT room FROM memberships WHERE user=?")
        .all(id))
        broadcast(
          String(row.room),
          "event: rename\ndata: " + JSON.stringify({ id, name }) + "\n\n",
        );
    },
  );
  // Revoke every live connection for a removed member before another message can be sent.
  function changed(room: string) {
    for (const [stream, meta] of streams) {
      if (meta.room !== room) continue;
      if (!rooms.role(room, meta.user)) {
        streams.delete(stream);
        stream.end("event: removed\ndata: {}\n\n");
      } else stream.write("event: room\ndata: {}\n\n");
    }
  }
  registerAgents(app, db, changed);
  const rooms = registerRooms(app, db, changed);
  app.decorateRequest("room", demoRoom);
  // Older clients target the original demo room and must still be members.
  app.addHook("preHandler", async (req, reply) => {
    if (!/^\/(messages|events|notes)(?:\/|$)/.test(req.routeOptions.url ?? ""))
      return;
    // A list subscription has no selected conversation or history.
    if (
      req.routeOptions.url === "/events" &&
      (req.query as { list?: string }).list === "1"
    ) {
      req.room = "";
      return;
    }
    const room = (req.query as { room?: string }).room ?? demoRoom;
    if (typeof room !== "string") return reply.code(403).send();
    // The agent owner may manage notes for an agent DM without reading its messages.
    const privateNotes =
      req.routeOptions.url?.startsWith("/notes") && rooms.agentChat(room);
    if (
      privateNotes
        ? !owned(db, req.account!.id).some((a) => a.id === privateNotes)
        : !rooms.role(room, req.account!.id)
    )
      return reply.code(403).send();
    req.room = room;
  });

  // Count only pending requests owned by this agent owner.
  function inboxEvent(owner: string) {
    const row = { ...store.pending(owner), agents: owned(db, owner) };
    return "event: inbox\ndata: " + JSON.stringify(row) + "\n\n";
  }
  // Signal a changed inbox without putting summaries or drafts on the shared stream.
  function notifyOwner(trigger: number) {
    const owner = store.ownerFor(trigger);
    const event = inboxEvent(owner);
    for (const [stream, meta] of streams)
      if (meta.user === owner && meta.expires > Date.now()) stream.write(event);
  }
  // Deadlines live in SQLite, so the first check after a restart catches any that passed.
  function expire() {
    for (const { trigger, message } of store.expire()) {
      if (message) publish(message);
      notifyOwner(trigger);
    }
  }
  const overdue = setInterval(expire, Math.min(5000, timeout));
  overdue.unref();
  app.addHook("onReady", async () => expire());
  // Limit note management to the owned agent in this group or private conversation.
  function noteAgent(room: string, user: string, query: unknown) {
    const selected = (query as { agent?: string }).agent;
    const choices = owned(db, user).filter(
      (a) =>
        (!selected || a.id === selected) &&
        (rooms.agentChat(room) === a.id || rooms.hasAgent(room, a.id)),
    );
    return choices.length === 1 ? choices[0].id : undefined;
  }
  // Keep note content out of chat, snapshots and public event streams.
  app.get("/notes", async (req, reply) => {
    const agentId = noteAgent(req.room, req.account!.id, req.query);
    if (!agentId) return reply.code(403).send();
    return store.notes(agentId, req.room);
  });
  // Store a temporary fact with an optional exclusive expiry.
  app.post<{
    Body: Pick<Note, "scope" | "text" | "expires"> & { resident?: string };
  }>("/notes", async (req, reply) => {
    const agentId = noteAgent(req.room, req.account!.id, req.query);
    if (!agentId) return reply.code(403).send();
    const body = req.body;
    if (
      !body ||
      !["agent", "room", "user"].includes(body.scope) ||
      (rooms.agentChat(req.room) && body.scope !== "room") ||
      (body.scope === "user" &&
        (typeof body.resident !== "string" ||
          !rooms.role(req.room, body.resident))) ||
      typeof body.text !== "string" ||
      !body.text.trim() ||
      body.text.length > 500 ||
      Object.keys(body).length !== (body.scope === "user" ? 4 : 3) ||
      (body.expires !== null &&
        (!Number.isSafeInteger(body.expires) ||
          body.expires <= Date.now() ||
          body.expires > 8640000000000000))
    )
      return reply.code(400).send();
    store.addNote(
      agentId,
      body.scope,
      body.text.trim(),
      body.expires,
      req.room,
      body.resident,
    );
    return reply.code(201).send(store.notes(agentId, req.room));
  });
  // Return the updated list so the owner can see the remaining overrides.
  app.delete<{ Params: { id: string } }>("/notes/:id", async (req, reply) => {
    const agentId = noteAgent(req.room, req.account!.id, req.query);
    if (!agentId) return reply.code(403).send();
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return reply.code(400).send();
    if (!store.deleteNote(agentId, id, req.room)) return reply.code(404).send();
    return store.notes(agentId, req.room);
  });
  // List pending and resolved reviews for the signed-in owner.
  app.get("/escalations", async (req, reply) => {
    const owner = req.account!.id;
    if (!store.ownedBy(owner)) return reply.code(403).send();
    return store.inbox(owner);
  });
  // Let the owner join a live group conversation from any reply by their agent.
  app.post<{ Body: { message: number } }>(
    "/escalations",
    async (req, reply) => {
      const message = req.body?.message;
      if (!Number.isSafeInteger(message) || message < 1)
        return reply.code(400).send();
      const saved = store.takeOver(message, req.account!.id);
      if (typeof saved === "number") return reply.code(saved).send();
      for (const m of saved) publish(m);
      notifyOwner(message);
      return reply.code(201).send(saved[0]);
    },
  );
  // Accept a server-side draft or the exact text written by the owner.
  app.post<{ Params: { id: string }; Body: ReviewCommand }>(
    "/escalations/:id/resolve",
    async (req, reply) => {
      const owner = req.account!.id;
      if (!store.ownedBy(owner)) return reply.code(403).send();
      const { body } = req;
      if (
        !/^\d+$/.test(req.params.id) ||
        !Number.isSafeInteger(Number(req.params.id)) ||
        !body ||
        (body.revision !== undefined &&
          (!Number.isSafeInteger(body.revision) || body.revision < 0)) ||
        (["APPROVE", "JOIN", "BACK"].includes(body.action)
          ? Object.keys(body).length !== (body.revision === undefined ? 1 : 2)
          : !["EDIT", "REPLY", "DECLINE", "SAY"].includes(body.action) ||
            !("reply" in body) ||
            typeof body.reply !== "string" ||
            !body.reply.trim() ||
            body.reply.length > limit ||
            Object.keys(body).length !== (body.revision === undefined ? 2 : 3))
      )
        return reply.code(400).send();
      const saved = store.resolve(Number(req.params.id), owner, body);
      if (typeof saved === "number") return reply.code(saved).send();
      for (const message of saved) publish(message);
      notifyOwner(saved[0].replyTo!);
      return saved[0];
    },
  );
  const active = new Set<string>();
  // Run a mention within concurrency limits and publish the saved outcome.
  async function respond(
    m: Message,
    target: AgentSummary,
    preferred: Language,
  ) {
    const question = m.text.replace(mentionPattern(target.handle), " ").trim();
    const say = phrases[detect(question, preferred)];
    let result: Outcome = failure("NO_KEY", say.unavailable);
    const slot = m.room + ":" + m.sender + ":" + target.id;
    if (!question)
      result = {
        action: "ANSWER",
        reason: "CONVERSATIONAL",
        reply: say.empty(target.name),
        input: 0,
        output: 0,
      };
    else if (ask && active.size < 4 && !active.has(slot)) {
      active.add(slot);
      try {
        const agent = store.agent(target.id, m.room, m.sender);
        result = await ask(
          [...store.context(m, target.id), { role: "user", content: question }],
          agent,
          { name: m.name, language: preferred },
          store.discussion(m, target.id),
          (query) =>
            closed ? { matches: [] } : store.search(m, target.id, query),
          store.ownerReplies(m, target.id),
        );
        // Discard an answer if settings or active notes changed mid-request.
        if (
          !closed &&
          JSON.stringify(store.agent(target.id, m.room, m.sender)) !==
            JSON.stringify(agent)
        )
          result = {
            ...failure("CONTEXT_CHANGED", say.changed),
            input: result.input,
            output: result.output,
            searches: result.searches,
            searchHits: result.searchHits,
          };
      } catch {
        result = failure("PROVIDER_ERROR", say.unavailable);
      } finally {
        active.delete(slot);
      }
    } else if (ask) result = failure("BUSY", say.busy);
    if (closed) return;
    const saved = store.answer(m, target.id, result);
    if (saved) publish(saved);
    if (saved?.waiting) notifyOwner(m.seq);
  }
  const epoch = crypto.randomUUID();
  // Encode the server epoch and message sequence in a resumable SSE frame.
  const frame = (m: Message) =>
    "id: " +
    epoch +
    "." +
    m.room +
    ":" +
    m.seq +
    "\ndata: " +
    JSON.stringify(m) +
    "\n\n";

  // Return one page of room history before the optional cursor.
  app.get<{ Querystring: { before?: string } }>(
    "/messages",
    async ({ query, room }, reply) => {
      reply.header("Cache-Control", "no-store");
      const before = Number(query.before);
      if (
        query.before !== undefined &&
        (!Number.isSafeInteger(before) || before < 1)
      )
        return reply.code(400).send({ error: "Invalid cursor" });
      return store.page(room, query.before === undefined ? undefined : before);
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

            shareAgent: { type: "string", minLength: 3, maxLength: 24 },
            live: {
              type: "integer",
              minimum: 0,
              maximum: Number.MAX_SAFE_INTEGER,
            },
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
    async ({ body, account, room }, reply) => {
      // Only an owner can share, and the human DM determines the recipient.
      let recipient: string | undefined;
      if (body.shareAgent) {
        const peer = rooms.peer(room, account!.id);
        const agent = owned(db, account!.id).find(
          (a) => a.id === body.shareAgent,
        );
        if (
          !agent ||
          !peer ||
          body.detailFor ||
          body.text !== "Shared " + agent.handle
        )
          return reply.code(403).send({
            error: "Share your own agent in a direct chat with another user.",
          });
        recipient = String(peer.id);
      }
      // Preserve successful retry acknowledgements even after a link was consumed.
      const invites = Array.from(
        body.text.matchAll(/#\/join\/([a-f0-9-]{36})/gi),
      );
      if (
        invites.length &&
        !db
          .prepare("SELECT 1 FROM messages WHERE room=? AND sender=? AND id=?")
          .get(room, account!.id, body.id) &&
        invites.some((match) => !rooms.canShare(room, account!.id, match[1]))
      )
        return reply.code(403).send({
          error:
            "Only a group admin can send an active invite to its intended recipient in a DM.",
        });
      const direct = rooms.agentChat(room);
      if (direct && !rooms.available(account!.id, direct))
        return reply
          .code(403)
          .send({ error: "Ask the owner to share this agent with you." });
      const addressed = body.detailFor
        ? []
        : direct
          ? (db
              .prepare("SELECT id,name,handle FROM agents WHERE id=?")
              .all(direct) as AgentSummary[])
          : targets(body.text, directory(db, room));
      if (addressed.length > 1)
        return reply.code(400).send({ error: "Mention one agent at a time." });
      const target = addressed[0];
      const live = target && store.takeover(room, account!.id, target.id);
      // A delayed DM must never silently change its recipient.
      const retry = db
        .prepare(
          "SELECT reply_to FROM messages WHERE room=? AND sender=? AND id=?",
        )
        .get(room, account!.id, body.id);
      if (
        direct &&
        !body.detailFor &&
        !retry &&
        (body.live ?? 0) !== (live ?? 0)
      )
        return reply.code(409).send({
          error: "Chat handler changed. Check who is replying and send again.",
        });
      const detailFor =
        body.detailFor ??
        (retry && target ? Number(retry.reply_to) || undefined : live);
      const result = store.save(
        room,
        { ...body, detailFor, sender: account!.id },
        detailFor ? undefined : target?.id,
        recipient,
      );
      if (!result)
        return reply.code(409).send({ error: "Request no longer open" });
      const { message, created } = result;
      if (!created)
        return message.text === body.text &&
          message.shareAgent === (body.shareAgent ?? null) &&
          message.replyTo === (detailFor ?? null)
          ? message
          : reply.code(409).send({ error: "Message ID reused" });
      publish(message);
      reply.code(201).send(message);
      if (detailFor) notifyOwner(detailFor);
      else if (target)
        void respond(message, target, account!.language).catch(() =>
          app.log.error("Could not store the agent reply"),
        );
      return reply;
    },
  );

  // Resume the event stream or send a fresh snapshot for an invalid cursor.
  app.get("/events", (request, reply) => {
    const room = request.room;
    reply.hijack();
    const stream = reply.raw;
    stream.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    });
    if (!room) stream.write(": connected\n\n");
    else {
      const [session, seq] = String(
        request.headers["last-event-id"] || "",
      ).split(":");
      // Snapshot and subscription share a synchronous turn so initial messages cannot fall in a gap.
      const latest = store.latest(room);
      const missed =
        session === epoch + "." + room &&
        Number.isSafeInteger(+seq) &&
        +seq >= 0 &&
        +seq <= latest
          ? store.after(room, +seq)
          : null;
      // Bound reconnect traffic. Older messages remain available through pagination.
      if (missed && missed.length <= 30) {
        stream.write(": connected\n\n");
        for (const m of missed) stream.write(frame(m));
      } else {
        stream.write(
          "event: snapshot\nid: " +
            epoch +
            "." +
            room +
            ":" +
            latest +
            "\ndata: " +
            JSON.stringify(store.page(room)) +
            "\n\n",
        );
      }
    }
    const expires = request.account!.expires;
    const user = request.account!.id;
    const dm = room && rooms.agentChat(room);
    if (dm)
      stream.write(
        "event: live\ndata: " + (store.takeover(room, user, dm) ?? 0) + "\n\n",
      );
    streams.set(stream, {
      session: sessionKey(request),
      expires,
      user,
      room,
      previews:
        !room || (request.query as { previews?: string }).previews === "1",
    });
    if (room && store.ownedBy(user)) stream.write(inboxEvent(user));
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
