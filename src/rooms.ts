import { directory, owned } from "./agents.ts";
import type { FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import type { AgentId, Room } from "./chat.ts";

// Bind room management to authenticated actors and notify open room sessions after commit.
export function registerRooms(
  app: FastifyInstance,
  db: DatabaseSync,
  changed: (room: string) => void,
) {
  const roleQuery = db.prepare(
    "SELECT role FROM memberships WHERE room=? AND user=?",
  );
  // Look up the current role on each request, including after removal.
  function role(room: string, user: string) {
    return roleQuery.get(room, user)?.role as Room["role"] | undefined;
  }
  // Check current access on every open and send, independently of chat history.
  function available(user: string, agent: string) {
    return db
      .prepare(
        `SELECT a.name FROM agents a WHERE a.id=? AND (
          a.owner=? OR EXISTS(SELECT 1 FROM agent_shares WHERE recipient=? AND agent=a.id)
          OR EXISTS(SELECT 1 FROM memberships m JOIN room_agents ra ON ra.room=m.room WHERE m.user=? AND ra.agent=a.id))`,
      )
      .get(agent, user, user, user);
  }
  // Resolve private routes from the stored pair instead of trusting mentions.
  function agentChat(room: string) {
    return db.prepare("SELECT agent FROM agent_chats WHERE room=?").get(room)
      ?.agent as AgentId | undefined;
  }
  // Expose just the names and conversation references needed for owner notes.
  app.get("/direct/agent", async (req) =>
    db
      .prepare(
        `SELECT c.room AS id,u.name FROM agent_chats c
    JOIN users u ON u.id=c.resident JOIN agents a ON a.id=c.agent
    WHERE a.owner=? AND c.agent=coalesce(?,c.agent) ORDER BY u.name,c.room`,
      )
      .all(req.account!.id, (req.query as { agent?: string }).agent ?? null),
  );
  // Reuse one private thread across all groups shared with the same agent.
  app.post<{ Body: { agent: string } }>("/direct/agent", async (req, reply) => {
    const user = req.account!.id,
      agent = req.body?.agent;
    const target = typeof agent === "string" && available(user, agent);
    if (!target)
      return reply.code(403).send({
        error: "Ask the owner to share this agent or join a group with it.",
      });
    const existing = db
      .prepare(
        "SELECT room AS id FROM agent_chats WHERE resident=? AND agent=?",
      )
      .get(user, agent);
    if (existing) return existing;
    const id = crypto.randomUUID();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("INSERT INTO rooms VALUES(?,?,?)").run(
        id,
        target.name,
        Date.now(),
      );
      db.prepare("INSERT INTO memberships VALUES(?,?,'member')").run(id, user);
      db.prepare("INSERT INTO agent_chats VALUES(?,?,?)").run(id, user, agent);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return reply.code(201).send({ id });
  });
  // A direct chat always has exactly two participants and no group controls.
  function peer(room: string, user: string) {
    return db
      .prepare(
        "SELECT u.id,u.phone FROM direct_chats d JOIN users u ON u.id=CASE WHEN d.first_id=? THEN d.second_id ELSE d.first_id END WHERE d.room=? AND ? IN (d.first_id,d.second_id)",
      )
      .get(user, room, user);
  }
  // Reopening a conversation from either account returns the same message history.
  app.post<{ Body: { phone: string } }>("/direct", async (req, reply) => {
    const phone = req.body?.phone;
    const user = req.account!.id;
    if (typeof phone !== "string" || !/^[6-9]\d{9}$/.test(phone))
      return reply.code(400).send({ error: "Enter a 10-digit mobile number." });
    const other = db
      .prepare("SELECT id FROM users WHERE phone=?")
      .get(phone)?.id;
    if (typeof other !== "string")
      return reply
        .code(404)
        .send({ error: "No registered account for that number." });
    if (other === user)
      return reply.code(400).send({ error: "Choose another person." });
    const [a, b] = [user, other].sort();
    const existing = db
      .prepare(
        "SELECT room AS id FROM direct_chats WHERE first_id=? AND second_id=?",
      )
      .get(a, b);
    if (existing) return existing;
    const id = crypto.randomUUID();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("INSERT INTO rooms VALUES(?,'Direct message',?)").run(
        id,
        Date.now(),
      );
      db.prepare("INSERT INTO direct_chats VALUES(?,?,?)").run(id, a, b);
      db.prepare(
        "INSERT INTO memberships VALUES(?,?,'member'),(?,?,'member')",
      ).run(id, a, id, b);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return reply.code(201).send({ id });
  });
  // Resolve the DM recipient on the server or accept a phone for an external invitation.
  app.post<{ Body: { room: string; direct?: string; phone?: string } }>(
    "/invites",
    async (req, reply) => {
      const owner = req.account!.id;
      const { room, direct, phone } = req.body ?? {};
      if (typeof room !== "string" || role(room, owner) !== "owner")
        return reply
          .code(403)
          .send({ error: "Only group admins can invite people." });
      const recipient =
        typeof direct === "string" ? peer(direct, owner)?.phone : phone;
      if (typeof recipient !== "string" || !/^[6-9]\d{9}$/.test(recipient))
        return reply.code(400).send({ error: "Choose a recipient." });
      const id = db
        .prepare("SELECT id FROM users WHERE phone=?")
        .get(recipient)?.id;
      if (typeof id === "string" && role(room, id))
        return reply.code(409).send({ error: "Already in this group." });
      return db
        .prepare(
          `INSERT INTO invites VALUES(?,?,?,?) ON CONFLICT(room,owner,phone) DO UPDATE SET phone=excluded.phone RETURNING token`,
        )
        .get(crypto.randomUUID(), room, owner, recipient);
    },
  );
  // A forwarded link cannot disclose a group or admit a different signed-in account.
  const preview =
    db.prepare(`SELECT r.id,r.name,u.name AS inviter FROM invites i JOIN rooms r ON r.id=i.room JOIN users u ON u.id=i.owner
    JOIN memberships m ON m.room=r.id AND m.user=i.owner AND m.role='owner' WHERE i.token=? AND i.phone=?`);
  type Link = { Params: { token: string } };
  app.get<Link>("/invites/:token", async (req, reply) => {
    const row = preview.get(req.params.token, req.account!.phone);
    return (
      row ??
      reply.code(404).send({
        error: "This invite is unavailable or belongs to another account.",
      })
    );
  });
  // Require explicit acceptance and consume all invitations for this person and room.
  app.post<Link>("/invites/:token", async (req, reply) => {
    const { id, phone } = req.account!;
    const row = preview.get(req.params.token, phone);
    if (!row)
      return reply.code(404).send({
        error: "This invite is unavailable or belongs to another account.",
      });
    const room = String(row.id);
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("INSERT OR IGNORE INTO memberships VALUES(?,?,'member')").run(
        room,
        id,
      );
      db.prepare("DELETE FROM invites WHERE room=? AND phone=?").run(
        room,
        phone,
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    changed(room);
    return { id: room };
  });
  // Restrict routing to agents actually present in this group.
  function hasAgent(room: string, agent: AgentId) {
    return !!db
      .prepare("SELECT 1 FROM room_agents WHERE room=? AND agent=?")
      .get(room, agent);
  }
  // Return the roster without exposing phone numbers or private agent configuration.
  function info(room: string, user: string) {
    return {
      members: db
        .prepare(
          "SELECT u.id,u.name,m.role FROM memberships m JOIN users u ON m.user=u.id WHERE room=? ORDER BY role DESC,name",
        )
        .all(room),
      agents: db
        .prepare("SELECT agent FROM room_agents WHERE room=?")
        .all(room)
        .map((a) => a.agent),
      directory: directory(db, room),
      ownAgents: owned(db, user),
    };
  }
  // Reject blank and oversized names before creating or renaming a room.
  function nameOf(value: unknown) {
    return typeof value === "string" &&
      value.length <= 60 &&
      !/[\x00-\x1f]/.test(value)
      ? value.trim()
      : "";
  }
  // List only joined rooms, with one preview per room to keep the response small.
  app.get("/rooms", async (req) =>
    db
      .prepare(
        `SELECT r.id,coalesce(peer.name,r.name) AS name,d.room IS NOT NULL AS direct,m.role,
   (SELECT agent FROM agent_chats WHERE room=r.id) AS agentChat,
   (SELECT count(*) FROM memberships WHERE room=r.id) AS people,
   (SELECT json_group_array(agent) FROM room_agents WHERE room=r.id) AS agents,
   substr(latest.text,1,90) AS last,latest.time AS lastTime,latest.sender AS lastSender,coalesce(author.name,bot.name) AS lastName,
   (SELECT min(seq) FROM messages WHERE room=r.id) AS firstSeq
   FROM rooms r JOIN memberships m ON m.room=r.id LEFT JOIN messages latest ON latest.seq=(SELECT max(seq) FROM messages WHERE room=r.id) LEFT JOIN users author ON author.id=latest.sender LEFT JOIN agents bot ON bot.id=latest.agent LEFT JOIN direct_chats d ON d.room=r.id LEFT JOIN users peer ON peer.id=CASE WHEN d.first_id=m.user THEN d.second_id ELSE d.first_id END WHERE m.user=?
   ORDER BY coalesce(latest.time,r.created) DESC`,
      )
      .all(req.account!.id)
      .map((row) => ({
        ...row,
        direct: !!row.direct,
        agents: JSON.parse(String(row.agents)),
        directory: directory(db, String(row.id)),
      })),
  );
  // Create the room and its first owner atomically.
  app.post<{ Body: { name: string } }>("/rooms", async (req, reply) => {
    const name = nameOf(req.body?.name);
    if (!name)
      return reply
        .code(400)
        .send({ error: "Enter a group name of up to 60 characters." });
    const id = crypto.randomUUID();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("INSERT INTO rooms VALUES(?,?,?)").run(id, name, Date.now());
      db.prepare("INSERT INTO memberships VALUES(?,?,'owner')").run(
        id,
        req.account!.id,
      );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    return reply.code(201).send({ id });
  });
  // Only participants can inspect a room roster.
  app.get<{ Params: { id: string } }>("/rooms/:id", async (req, reply) => {
    const user = req.account!.id;
    if (!role(req.params.id, user)) return reply.code(403).send();
    return info(req.params.id, user);
  });
  // Check the target role separately so one owner can never remove or demote another.
  app.post<{
    Params: { id: string };
    Body: { action: string; value?: string };
  }>("/rooms/:id", async (req, reply) => {
    const room = req.params.id,
      user = req.account!.id;
    const { action, value } = req.body ?? {};
    const current = role(room, user);
    if (agentChat(room) || peer(room, user))
      return reply
        .code(403)
        .send({ error: "Direct chat participants are fixed." });
    if (!current || (current !== "owner" && action !== "leave"))
      return reply.code(403).send({ error: "Only group admins can do that." });
    const target = typeof value === "string" ? value : "";
    if (action === "revokeInvites") {
      db.prepare("DELETE FROM invites WHERE room=?").run(room);
      return { ok: true };
    } else if (action === "rename") {
      const name = nameOf(target);
      if (!name)
        return reply.code(400).send({ error: "Enter a valid group name." });
      db.prepare("UPDATE rooms SET name=? WHERE id=?").run(name, room);
    } else if (action === "add") {
      if (!/^[6-9]\d{9}$/.test(target))
        return reply
          .code(400)
          .send({ error: "Enter a 10-digit mobile number." });
      const account = db
        .prepare("SELECT id FROM users WHERE phone=?")
        .get(target);
      if (!account)
        return reply
          .code(404)
          .send({ error: "No registered account for that number." });
      if (
        !db
          .prepare("INSERT OR IGNORE INTO memberships VALUES(?,?,'member')")
          .run(room, account.id).changes
      )
        return reply.code(409).send({ error: "Already in this group." });
      db.prepare("DELETE FROM invites WHERE room=? AND phone=?").run(
        room,
        target,
      );
    } else if (action === "promote" || action === "remove") {
      if (role(room, target) !== "member")
        return reply.code(403).send({ error: "Select a current member." });
      db.prepare(
        action === "promote"
          ? "UPDATE memberships SET role='owner' WHERE room=? AND user=?"
          : "DELETE FROM memberships WHERE room=? AND user=?",
      ).run(room, target);
    } else if (action === "addAgent") {
      const agent = db
        .prepare("SELECT id FROM agents WHERE owner=? AND id=?")
        .get(user, target);
      if (!agent)
        return reply
          .code(403)
          .send({ error: "You can only add your own agent." });
      db.prepare("INSERT OR IGNORE INTO room_agents VALUES(?,?)").run(
        room,
        target,
      );
    } else if (
      action === "removeAgent" ||
      action === "stepDown" ||
      action === "leave"
    ) {
      if (
        action === "removeAgent" &&
        !db
          .prepare("SELECT 1 FROM agents WHERE owner=? AND id=?")
          .get(user, target)
      )
        return reply
          .code(403)
          .send({ error: "You can only remove your own agent." });
      if (
        action !== "removeAgent" &&
        current === "owner" &&
        !db
          .prepare(
            "SELECT 1 FROM memberships WHERE room=? AND role='owner' AND user<>?",
          )
          .get(room, user)
      )
        return reply.code(409).send({
          error: "Promote another member before leaving or stepping down.",
        });
      if (
        db
          .prepare(
            `SELECT 1 FROM agent_runs r JOIN messages q ON q.seq=r.trigger_message_id JOIN agents a ON a.id=r.agent_id
       WHERE q.room=? AND a.owner=? AND (?<>'removeAgent' OR a.id=?) AND r.status IN ('RUNNING','WAITING_FOR_ADMIN')`,
          )
          .get(room, user, action, target)
      )
        return reply.code(409).send({
          error: "Finish your agent’s active requests in this group first.",
        });
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          "DELETE FROM room_agents WHERE room=? AND agent IN (SELECT id FROM agents WHERE owner=? AND (?<>'removeAgent' OR id=?))",
        ).run(room, user, action, target);
        if (action !== "removeAgent")
          db.prepare("DELETE FROM invites WHERE room=? AND owner=?").run(
            room,
            user,
          );
        if (action === "leave")
          db.prepare("DELETE FROM memberships WHERE room=? AND user=?").run(
            room,
            user,
          );
        if (action === "stepDown")
          db.prepare(
            "UPDATE memberships SET role='member' WHERE room=? AND user=?",
          ).run(room, user);
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    } else return reply.code(400).send({ error: "Unknown group action." });
    changed(room);
    return { ok: true };
  });
  // A pasted invite must still belong to the sender and match this DM's recipient.
  function canShare(room: string, sender: string, token: string) {
    const recipient = peer(room, sender);
    if (!recipient) return false;
    return !!db
      .prepare(
        `SELECT 1 FROM invites i JOIN memberships m ON m.room=i.room AND m.user=i.owner
      WHERE i.token=? AND i.owner=? AND i.phone=? AND m.role='owner'`,
      )
      .get(token, sender, recipient.phone);
  }
  return { role, hasAgent, canShare, agentChat, available, peer };
}
