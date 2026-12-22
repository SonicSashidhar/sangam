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
  // Restrict routing to agents actually present in this room.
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
      ownAgent: db.prepare("SELECT id FROM agents WHERE owner=?").get(user)?.id,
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
        `SELECT r.id,r.name,m.role,
   (SELECT count(*) FROM memberships WHERE room=r.id) AS people,
   (SELECT json_group_array(agent) FROM room_agents WHERE room=r.id) AS agents,
   (SELECT substr(text,1,90) FROM messages WHERE room=r.id ORDER BY seq DESC LIMIT 1) AS last
   FROM rooms r JOIN memberships m ON m.room=r.id WHERE m.user=?
   ORDER BY coalesce((SELECT time FROM messages WHERE room=r.id ORDER BY seq DESC LIMIT 1),r.created) DESC`,
      )
      .all(req.account!.id)
      .map((row) => ({ ...row, agents: JSON.parse(String(row.agents)) })),
  );
  // Create the room and its first owner atomically.
  app.post<{ Body: { name: string } }>("/rooms", async (req, reply) => {
    const name = nameOf(req.body?.name);
    if (!name)
      return reply
        .code(400)
        .send({ error: "Enter a room name of up to 60 characters." });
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
    if (!current || (current !== "owner" && action !== "leave"))
      return reply.code(403).send({ error: "Only room owners can do that." });
    const target = typeof value === "string" ? value : "";
    if (action === "rename") {
      const name = nameOf(target);
      if (!name)
        return reply.code(400).send({ error: "Enter a valid room name." });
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
        return reply.code(409).send({ error: "Already in this room." });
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
       WHERE q.room=? AND a.owner=? AND r.status IN ('RUNNING','WAITING_FOR_ADMIN')`,
          )
          .get(room, user)
      )
        return reply.code(409).send({
          error: "Finish your agent’s active requests in this room first.",
        });
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          "DELETE FROM room_agents WHERE room=? AND agent IN (SELECT id FROM agents WHERE owner=? AND (?<>'removeAgent' OR id=?))",
        ).run(room, user, action, target);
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
    } else return reply.code(400).send({ error: "Unknown room action." });
    changed(room);
    return { ok: true };
  });
  return { role, hasAgent };
}
