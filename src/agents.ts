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
export function registerAgents(
  app: FastifyInstance,
  db: DatabaseSync,
  changed: (room: string) => void,
) {
  // Let recipients reopen shared agents even when the original card has scrolled away.
  app.get<{ Querystring: { shared?: string } }>("/agents", async (req) =>
    req.query.shared === "1"
      ? db
          .prepare(
            "SELECT id,name,handle FROM agents WHERE id IN (SELECT agent FROM agent_shares WHERE recipient=?) ORDER BY name",
          )
          .all(req.account!.id)
      : owned(db, req.account!.id),
  );
  app.post<{ Body: Record<string, unknown> }>("/agents", async (req, reply) => {
    const b = req.body ?? {};
    const handle = "@" + field(b.handle, 25).replace(/^@/, "");
    const name = field(b.name, 60),
      purpose = field(b.purpose, 400);
    if (!/^@[A-Za-z][A-Za-z0-9_]{2,23}$/.test(handle))
      return reply.code(400).send({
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
  // Fetch private configuration only when its owner opens the editor.
  app.get<{ Params: { id: string } }>("/agents/:id", async (req, reply) => {
    const row = db
      .prepare(
        "SELECT name,handle,purpose,behaviour,escalation_rules,knowledge FROM agents WHERE id=? AND owner=?",
      )
      .get(req.params.id, req.account!.id);
    if (!row) return reply.code(404).send({ error: "Agent unavailable." });
    const { knowledge, ...config } = row;
    return {
      ...config,
      faqs: Object.entries(JSON.parse(String(knowledge))).map(
        ([question, answer]) => ({ question, answer }),
      ),
    };
  });
  // Save the full configuration together and keep existing private chat names in sync.
  app.put<{ Params: { id: string }; Body: Record<string, unknown> }>(
    "/agents/:id",
    { bodyLimit: 65536 },
    async (req, reply) => {
      const id = req.params.id,
        owner = req.account!.id;
      const current = db
        .prepare("SELECT name FROM agents WHERE id=? AND owner=?")
        .get(id, owner);
      if (!current)
        return reply.code(404).send({ error: "Agent unavailable." });
      const b = req.body ?? {};
      const name = field(b.name, 60),
        purpose = field(b.purpose, 400);
      const behaviour = paragraph(b.behaviour),
        rules = paragraph(b.escalation_rules);
      if (
        Object.keys(b).some(
          (k) =>
            ![
              "name",
              "purpose",
              "behaviour",
              "escalation_rules",
              "faqs",
            ].includes(k),
        ) ||
        !name ||
        !purpose ||
        behaviour === null ||
        rules === null ||
        !Array.isArray(b.faqs) ||
        b.faqs.length > 12
      )
        return reply.code(400).send({
          error:
            "Check the configuration. The handle is permanent and up to 12 FAQs are allowed.",
        });
      const entries = new Map<string, string>(),
        seen = new Set<string>();
      for (const faq of b.faqs) {
        const question = field(faq?.question, 120),
          answer = paragraph(faq?.answer);
        const key = question.toLowerCase();
        if (
          !question ||
          !answer ||
          seen.has(key) ||
          /^(?:note|owner)_\d+$/.test(key) ||
          key === "__proto__"
        )
          return reply.code(400).send({
            error:
              "Give each FAQ a unique question and a complete answer. Note and owner reply IDs are reserved.",
          });
        seen.add(key);
        entries.set(question, answer);
      }
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          "UPDATE agents SET name=?,purpose=?,behaviour=?,escalation_rules=?,knowledge=? WHERE id=? AND owner=?",
        ).run(
          name,
          purpose,
          behaviour,
          rules,
          JSON.stringify(Object.fromEntries(entries)),
          id,
          owner,
        );
        db.prepare(
          "UPDATE rooms SET name=? WHERE id IN (SELECT room FROM agent_chats WHERE agent=?)",
        ).run(name, id);
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      if (current.name !== name)
        for (const row of db
          .prepare(
            "SELECT room FROM room_agents WHERE agent=? UNION SELECT room FROM agent_chats WHERE agent=?",
          )
          .all(id, id))
          changed(String(row.room));
      return { name };
    },
  );
}
// Allow line breaks in owner instructions and FAQ answers.
function paragraph(value: unknown) {
  return typeof value === "string" &&
    value.length <= 500 &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value)
    ? value.trim()
    : null;
}
