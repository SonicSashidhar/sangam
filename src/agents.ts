import type { FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import type { AgentSummary } from "./chat.ts";

// Share public identities only for agents in this group.
export function directory(db: DatabaseSync, room: string) {
  return db
    .prepare(
      "SELECT a.id,a.handle,a.name FROM agents a JOIN room_agents r ON r.agent=a.id WHERE r.room=? ORDER BY a.rowid",
    )
    .all(room) as AgentSummary[];
}
// List the signed-in owner's agents, including unpublished ones.
export function owned(db: DatabaseSync, user: string) {
  return db
    .prepare("SELECT id,handle,name FROM agents WHERE owner=? ORDER BY rowid")
    .all(user) as AgentSummary[];
}
// Trim plain text and reject empty, oversized or invalid values.
function field(value: unknown, max: number) {
  return typeof value === "string" &&
    value.length <= max &&
    !/[\x00-\x1f]/.test(value)
    ? value.trim()
    : "";
}
// Reserve a permanent handle without publishing the agent to a room.
export function registerAgents(app: FastifyInstance, db: DatabaseSync) {
  app.get("/agents", async (req) => owned(db, req.account!.id));
  app.post<{ Body: Record<string, unknown> }>("/agents", async (req, reply) => {
    const b = req.body ?? {};
    const handle = "@" + field(b.handle, 25).replace(/^@/, "");
    const name = field(b.name, 60),
      purpose = field(b.purpose, 400);
    if (!/^@[A-Za-z][A-Za-z0-9_]{2,23}$/.test(handle))
      return reply
        .code(400)
        .send({
          error:
            "Use 3–24 letters, digits or underscores, starting with a letter.",
        });
    if (
      !name ||
      !purpose ||
      Object.keys(b).some((k) => !["name", "handle", "purpose"].includes(k))
    )
      return reply
        .code(400)
        .send({ error: "Enter a name and a short purpose." });
    const id = handle.slice(1).toLowerCase();
    const result = db
      .prepare(
        "INSERT INTO agents(id,handle,name,purpose,owner) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
      )
      .run(id, handle, name, purpose, req.account!.id);
    if (!result.changes)
      return reply
        .code(409)
        .send({ error: "That handle is taken. Choose another." });
    return reply.code(201).send({ id, name, handle });
  });
}
