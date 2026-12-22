import { detect, phrases, type Language } from "./language.ts";
import type { Agent, Outcome, OwnerReply, SearchResult } from "./society.ts";
import type { DatabaseSync } from "node:sqlite";
import type { AgentId } from "./chat.ts";
import type { Message, Send, ReviewCommand, Review, Note } from "./chat.ts";

import { demoRoom } from "./chat.ts";

// Remove common contact details and links from public snippets before sharing them.
function publicSnippet(value: unknown) {
  return String(value).replace(
    /https?:\/\/\S+|\S+@\S+\.\S+|(?:\+?91[ -]?)?\b[6-9](?:[ -]?\d){9}\b/gi,
    "[redacted]",
  );
}

// Prepare room queries and mark interrupted agent runs as failed.
export function openMessages(db: DatabaseSync, timeout = 15 * 60_000) {
  // Only one server owns this SQLite file. Never repeat a paid call after restart.
  db.exec(
    "UPDATE agent_runs SET status='FAILED',reason='INTERRUPTED' WHERE status='RUNNING'",
  );
  const start = db.prepare(
    "INSERT INTO agent_runs(agent_id,trigger_message_id,status,created_at) VALUES(?,?,'RUNNING',?)",
  );
  const finish =
    db.prepare(`UPDATE agent_runs SET response_message_id=?,status=?,decision=?,reason=?,summary=?,suggested_reply=?,input_tokens=?,output_tokens=?,search_hits=?,searches=?,latency_ms=?
 WHERE trigger_message_id=? AND status='RUNNING'`);
  // Commit related writes together or roll them all back on error.
  function transaction<T>(work: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = work();
      db.exec("COMMIT");
      return value;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  const columns = `(SELECT kind FROM takeover_events WHERE message=messages.seq) AS event,seq,room,coalesce(sender,agent) AS sender,agent,(SELECT agent FROM agent_shares WHERE message=messages.seq) AS shareAgent,reply_to AS replyTo,id,text,time,
 (SELECT name FROM users WHERE users.id=messages.reviewed_by) AS reviewer,
 EXISTS(SELECT 1 FROM escalations e JOIN audit_events v ON v.escalation_id=e.id WHERE e.resolution_id=messages.seq AND v.action='DECLINE') AS declined,
 (SELECT substr(q.text,1,140) FROM messages q WHERE q.seq=messages.reply_to) AS quote,
 (SELECT q.sender FROM agent_runs r JOIN escalations e ON e.run_id=r.id JOIN messages q ON q.seq=r.trigger_message_id WHERE (r.response_message_id=messages.seq OR (r.trigger_message_id=messages.reply_to AND EXISTS(SELECT 1 FROM takeover_events WHERE message=messages.seq AND kind='SAY'))) AND e.status IN ('OPEN','TIMED_OUT','TAKEN_OVER')) AS waiting,
 coalesce((SELECT name FROM users WHERE users.id=messages.sender),(SELECT name FROM agents WHERE agents.id=messages.agent)) AS name`;
  const insert =
    db.prepare(`INSERT INTO messages(room,sender,id,text,time,reply_to)
    VALUES(?,?,?,?,?,?) ON CONFLICT(room,sender,id) DO NOTHING`);
  const lookup = db.prepare(
    `SELECT ${columns} FROM messages WHERE room=? AND sender=? AND id=?`,
  );
  const answer =
    db.prepare(`INSERT INTO messages(room,agent,reply_to,id,text,time)
 VALUES(?, ?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING seq`);
  const context =
    db.prepare(`SELECT q.seq,q.text AS question,a.text AS answer FROM messages q
 JOIN agent_runs r ON r.trigger_message_id=q.seq AND r.agent_id=?
 JOIN messages a ON a.reply_to=q.seq AND a.room=q.room AND a.holding=0
 WHERE q.room=? AND q.sender=? AND q.seq<?
 AND (a.reviewed_by IS NOT NULL OR (a.agent=r.agent_id AND NOT EXISTS
 (SELECT 1 FROM messages f WHERE f.reply_to=q.seq AND f.reviewed_by IS NOT NULL)))
 ORDER BY q.seq DESC LIMIT 5`);
  // Keep the most recent human turns attached to their original request.
  const followups = db.prepare(`SELECT d.text, t.kind FROM messages d
    LEFT JOIN takeover_events t ON t.message=d.seq
    WHERE d.reply_to=? AND d.sender IS NOT NULL AND d.reviewed_by IS NULL
    AND (t.kind IS NULL OR t.kind='SAY') ORDER BY d.seq DESC LIMIT 5`);
  // Replies the owner wrote or approved for this resident. Only the server can create these.
  const ownerReplies =
    db.prepare(`SELECT m.seq,m.text,m.time,q.text AS question FROM messages m
    JOIN messages q ON q.seq=m.reply_to AND q.room=m.room
    JOIN agent_runs r ON r.trigger_message_id=q.seq
    LEFT JOIN takeover_events t ON t.message=m.seq
    WHERE m.room=? AND m.seq<? AND q.sender=? AND r.agent_id=?
    AND (m.reviewed_by IS NOT NULL OR t.kind='SAY') ORDER BY m.seq DESC LIMIT 5`);
  // The escalation state is the only record of who is handling a conversation.
  const live = db.prepare(`SELECT q.seq AS trigger FROM escalations e
    JOIN agent_runs r ON r.id=e.run_id JOIN messages q ON q.seq=r.trigger_message_id
    WHERE e.status='TAKEN_OVER' AND q.room=? AND q.sender=? AND r.agent_id=?`);
  const audit = db.prepare(
    "INSERT INTO audit_events(escalation_id,actor,action,original_draft,sent_text,created_at) VALUES(?,?,?,?,?,?)",
  );
  // Inspect a bounded public window before filtering out other agents and duplicate personal turns.
  const discussion = db.prepare(`
    WITH recent AS (
      SELECT seq,sender,reviewed_by,reply_to,text FROM messages
      WHERE room=? AND seq<? ORDER BY seq DESC LIMIT 10
    )
    SELECT u.name AS speaker, substr(m.text,1,240) AS text
    FROM recent m
    JOIN users u ON u.id=coalesce(m.reviewed_by,m.sender)
    LEFT JOIN agent_runs r ON r.trigger_message_id=coalesce(m.reply_to,m.seq)
    LEFT JOIN messages q ON q.seq=r.trigger_message_id
    WHERE NOT EXISTS(SELECT 1 FROM takeover_events WHERE message=m.seq AND kind!='SAY')
      AND (r.agent_id IS NULL OR r.agent_id=?)
      AND (q.sender IS NULL OR q.sender<>? OR (m.reply_to IS NOT NULL AND m.reviewed_by IS NULL))
    ORDER BY m.seq`);
  // Filter by the routed request before counting the last 500 group messages.
  const groupSearch = db.prepare(`
    SELECT m.seq,m.text,m.sender,m.reviewed_by,t.kind,
      CASE WHEN m.reply_to IS NOT NULL THEN q.text END AS topic
    FROM messages m
    JOIN messages q ON q.seq=coalesce(m.reply_to,m.seq) AND q.room=m.room
    JOIN agent_runs r ON r.trigger_message_id=q.seq
    LEFT JOIN takeover_events t ON t.message=m.seq
    WHERE m.room=? AND m.seq<? AND q.sender=? AND r.agent_id=? AND m.holding=0
      AND (m.sender=q.sender OR m.agent=r.agent_id OR m.reviewed_by IS NOT NULL OR t.kind='SAY')
      AND (t.kind IS NULL OR t.kind='SAY')
    ORDER BY m.seq DESC LIMIT 500`);
  const dmSearch = db.prepare(`
    WITH recent AS (
      SELECT seq,sender,reviewed_by,reply_to,text FROM messages
      WHERE room=? AND seq<? AND holding=0 ORDER BY seq DESC LIMIT 500
    )
    SELECT m.seq,m.text,m.sender,m.reviewed_by,t.kind,q.text AS topic
    FROM recent m
    LEFT JOIN agent_runs r ON r.trigger_message_id=coalesce(m.reply_to,m.seq)
    LEFT JOIN messages q ON q.seq=m.reply_to AND q.room=?
    LEFT JOIN takeover_events t ON t.message=m.seq
    WHERE (r.agent_id IS NULL OR r.agent_id=?)
      AND (m.sender IS NOT NULL OR m.reviewed_by IS NOT NULL)
      AND (t.kind IS NULL OR t.kind='SAY')
    ORDER BY m.seq DESC`);
  const page = db.prepare(
    `SELECT ${columns} FROM messages WHERE room=? AND seq<? ORDER BY seq DESC LIMIT 30`,
  );
  const replay = db.prepare(
    `SELECT ${columns} FROM messages WHERE room=? AND seq>? ORDER BY seq LIMIT 31`,
  );
  const last = db.prepare(
    "SELECT coalesce(max(seq),0) AS seq FROM messages WHERE room=?",
  );
  const bySeq = db.prepare(`SELECT ${columns} FROM messages WHERE seq=?`);

  const openRequest =
    db.prepare(`SELECT 1 FROM escalations e JOIN agent_runs r ON e.run_id=r.id
    JOIN messages q ON q.seq=r.trigger_message_id WHERE e.status IN ('OPEN','TIMED_OUT','TAKEN_OVER') AND q.seq=? AND q.sender=? AND q.room=?`);
  // With a resident, return only what the model may see. Without one, list the room's notes for the owner.
  function notes(agent: AgentId, room = demoRoom, resident?: string) {
    return db
      .prepare(
        `SELECT n.id, CASE WHEN resident IS NOT NULL THEN 'user' WHEN room IS NULL THEN 'agent' ELSE 'room' END AS scope,
      resident,u.name AS person,text,created,expires FROM context_notes n LEFT JOIN users u ON u.id=n.resident
      WHERE agent=? AND (expires IS NULL OR expires>?) AND CASE
        WHEN resident IS NULL THEN room IS NULL OR room=?
        WHEN ? IS NULL THEN resident IN (SELECT user FROM memberships m WHERE m.room=?)
        ELSE resident=? END
      ORDER BY resident IS NULL, room IS NULL, n.id DESC`,
      )
      .all(
        agent,
        Date.now(),
        room,
        resident ?? null,
        room,
        resident ?? null,
      ) as Note[];
  }
  // A resident has one handler per agent, and a reply in flight must land first.
  function busy(room: unknown, resident: unknown, agent: unknown) {
    return (
      !!live.get(room as string, resident as string, agent as string) ||
      !!db
        .prepare(
          `SELECT 1 FROM agent_runs r JOIN messages m ON r.trigger_message_id=m.seq
        WHERE m.room=? AND m.sender=? AND r.agent_id=? AND r.status='RUNNING'`,
        )
        .get(room as string, resident as string, agent as string)
    );
  }
  // Escalation state machine. Callers run it inside a transaction.
  // OPEN -> TIMED_OUT when the owner is late. Every command still works from there.
  // OPEN or TIMED_OUT -> TAKEN_OVER -> OPEN (hand back) or CLOSED.
  // OPEN, TIMED_OUT or TAKEN_OVER -> ANSWERED -> CLOSED.
  function apply(id: number, owner: string, body: ReviewCommand) {
    const row = db
      .prepare(
        `SELECT e.status,r.decision,q.sender,a.handle,u.name AS resident,p.name AS owner,
      coalesce((SELECT max(seq) FROM messages WHERE reply_to=q.seq AND sender IS NOT NULL),0) AS revision,
      e.run_id,r.reason,r.trigger_message_id,r.suggested_reply,r.agent_id,q.room
      FROM escalations e JOIN agent_runs r ON e.run_id=r.id JOIN agents a ON a.id=r.agent_id
      JOIN messages q ON q.seq=r.trigger_message_id JOIN users u ON u.id=q.sender JOIN users p ON p.id=a.owner WHERE e.id=? AND a.owner=? AND
      (EXISTS (SELECT 1 FROM agent_chats WHERE room=q.room AND agent=a.id AND resident=q.sender)
      OR (EXISTS (SELECT 1 FROM memberships WHERE room=q.room AND user=a.owner AND role='owner') AND EXISTS (SELECT 1 FROM room_agents WHERE room=q.room AND agent=a.id)))`,
      )
      .get(id, owner);
    if (!row) return 404;
    const active = row.status === "TAKEN_OVER";
    if (!active && row.status !== "OPEN" && row.status !== "TIMED_OUT")
      return 409;
    const trigger = row.trigger_message_id;
    if (
      (body.revision !== undefined ||
        active ||
        body.action === "APPROVE" ||
        body.action === "EDIT") &&
      (body.revision ?? 0) !== row.revision
    )
      return 412;
    // Store each owner action as an attributed chat message in the same transaction.
    function event(kind: "JOIN" | "BACK" | "SAY", text: string) {
      const seq = insert.run(
        row!.room,
        owner,
        crypto.randomUUID(),
        text,
        Date.now(),
        trigger,
      ).lastInsertRowid;
      db.prepare("INSERT INTO takeover_events VALUES(?,?)").run(seq, kind);
      if (kind !== "SAY") audit.run(id, owner, kind, null, null, Date.now());
      return bySeq.get(seq) as Message;
    }
    // Move between states only from the state this command was checked against.
    function move(status: string) {
      db.prepare("UPDATE escalations SET status=?,due_at=? WHERE id=?").run(
        status,
        status === "OPEN" ? Date.now() + timeout : null,
        id,
      );
    }
    // Announce that the agent answers this resident again.
    function release() {
      return event(
        "BACK",
        row!.owner +
          " handed " +
          row!.resident +
          " back to " +
          row!.handle +
          ".",
      );
    }
    if (body.action === "JOIN") {
      if (busy(row.room, row.sender, row.agent_id)) return 409;
      move("TAKEN_OVER");
      return [
        event(
          "JOIN",
          row.owner +
            " is now assisting " +
            row.resident +
            " for " +
            row.handle +
            ".",
        ),
      ];
    }
    if (body.action === "BACK") {
      if (!active) return 409;
      // A review the agent asked for still needs an answer. One the owner started does not.
      if (row.decision === "ESCALATE") move("OPEN");
      else {
        move("CLOSED");
        db.prepare("UPDATE agent_runs SET status=? WHERE id=?").run(
          row.decision ? "COMPLETED" : "FAILED",
          row.run_id,
        );
      }
      return [release()];
    }
    if (body.action === "SAY") return active ? [event("SAY", body.reply)] : 409;
    if (active && body.action !== "REPLY") return 409;
    if (body.action === "DECLINE" && row.reason !== "APPROVAL_REQUIRED")
      return 400;
    const text =
      body.action === "APPROVE"
        ? String(row.suggested_reply ?? "")
        : body.reply;
    if (!text.trim()) return 400;
    move("ANSWERED");
    const now = Date.now(),
      human = body.action === "REPLY";
    const seq = db
      .prepare(
        `INSERT INTO messages(room,sender,agent,reply_to,id,text,time,reviewed_by)
      VALUES(?,?,?,?,?,?,?,?)`,
      )
      .run(
        row.room,
        human ? owner : null,
        human ? null : row.agent_id,
        row.trigger_message_id,
        crypto.randomUUID(),
        text,
        now,
        owner,
      ).lastInsertRowid;
    audit.run(id, owner, body.action, row.suggested_reply, text, now);
    db.prepare(
      "UPDATE escalations SET status='CLOSED', resolution_id=? WHERE id=?",
    ).run(seq, id);
    db.prepare("UPDATE agent_runs SET status='COMPLETED' WHERE id=?").run(
      row.run_id,
    );
    const final = bySeq.get(seq) as Message;
    return active ? [final, release()] : [final];
  }
  return {
    notes,
    // Find the open human thread for exactly this resident, agent and chat.
    takeover(room: string, user: string, agent: string) {
      return live.get(room, user, agent)?.trigger as number | undefined;
    },
    // Derive the room and agent on the server instead of accepting arbitrary IDs.
    addNote(
      agent: AgentId,
      scope: Note["scope"],
      text: string,
      expires: number | null,
      room = demoRoom,
      resident: string | null = null,
    ) {
      db.prepare(
        "INSERT INTO context_notes(agent,room,text,created,expires,resident) VALUES(?,?,?,?,?,?)",
      ).run(
        agent,
        scope === "room" ? room : null,
        text,
        Date.now(),
        expires,
        scope === "user" ? resident : null,
      );
    },
    // Limit deletion to notes managed from this room.
    deleteNote(agent: AgentId, id: number, room = demoRoom) {
      return db
        .prepare(
          "DELETE FROM context_notes WHERE id=? AND agent=? AND (room IS NULL OR room=?)",
        )
        .run(id, agent, room).changes;
    },
    // Check whether this account has any agents for inbox access.
    ownedBy(owner: string) {
      return db.prepare("SELECT id FROM agents WHERE owner=?").get(owner)
        ?.id as AgentId | undefined;
    },
    // Route review and detail notifications using the original run.
    ownerFor(trigger: number) {
      return String(
        db
          .prepare(
            "SELECT owner FROM agents a JOIN agent_runs r ON r.agent_id=a.id WHERE r.trigger_message_id=?",
          )
          .get(trigger)!.owner,
      );
    },
    // Count pending items without fetching any private text.
    pending(owner: string) {
      return db
        .prepare(
          "SELECT count(*) AS count FROM escalations e JOIN agent_runs r ON r.id=e.run_id JOIN agents a ON a.id=r.agent_id WHERE a.owner=? AND e.status IN ('OPEN','TIMED_OUT','TAKEN_OVER')",
        )
        .get(owner);
    },
    // Fetch private review data only for agents owned by this account.
    inbox(owner: string) {
      return db
        .prepare(
          `SELECT CASE WHEN c.room IS NULL THEN (SELECT name FROM rooms WHERE id=q.room) ELSE 'Private DM' END AS roomName,
      substr(c.room,1,8) AS chatRef,e.id, e.status,e.created_at AS created, a.name AS agent,u.name AS requester,
      q.text AS question,r.reason,r.summary,r.suggested_reply AS draft, v.sent_text AS sent, v.action, admin.name AS actor,
      (SELECT json_group_array(json_object('actor',p.name,'action',h.action,'time',h.created_at) ORDER BY h.id)
       FROM audit_events h JOIN users p ON p.id=h.actor WHERE h.escalation_id=e.id) AS history,
      coalesce((SELECT max(seq) FROM messages WHERE reply_to=q.seq AND sender IS NOT NULL),0) AS revision,
      (SELECT json_group_array(CASE WHEN t.kind='SAY' THEN 'Owner: '||d.text WHEN t.kind IS NULL THEN 'Resident: '||d.text ELSE d.text END ORDER BY d.seq)
       FROM messages d LEFT JOIN takeover_events t ON t.message=d.seq WHERE d.reply_to=q.seq AND d.reviewed_by IS NULL AND d.sender IS NOT NULL) AS details
      FROM escalations e JOIN agent_runs r ON r.id=e.run_id JOIN agents a ON a.id=r.agent_id
      JOIN messages q ON q.seq=r.trigger_message_id JOIN users u ON u.id=q.sender
      LEFT JOIN audit_events v ON v.escalation_id=e.id AND v.action NOT IN ('JOIN','BACK') LEFT JOIN users admin ON admin.id=v.actor
      LEFT JOIN agent_chats c ON c.room=q.room AND c.agent=r.agent_id AND c.resident=q.sender
      WHERE a.owner=? AND (c.room IS NOT NULL OR EXISTS (SELECT 1 FROM memberships WHERE user=a.owner AND room=q.room)) ORDER BY e.id DESC`,
        )
        .all(owner)
        .map(
          (row) =>
            ({
              ...row,
              details: JSON.parse(String(row.details)),
              history: JSON.parse(String(row.history)),
            }) as Review,
        );
    },
    // Claim the open request, publish exactly one response and audit it in a single commit.
    resolve(id: number, owner: string, body: ReviewCommand) {
      return transaction(() => apply(id, owner, body));
    },
    // Step into a group conversation the agent is handling, even if it never asked for help.
    takeOver(trigger: number, owner: string) {
      return transaction(() => {
        const run = db
          .prepare(
            `SELECT r.id,r.agent_id,q.room,q.sender,e.id AS escalation FROM agent_runs r
          JOIN messages q ON q.seq=r.trigger_message_id JOIN agents a ON a.id=r.agent_id
          JOIN room_agents ra ON ra.room=q.room AND ra.agent=a.id
          JOIN memberships m ON m.room=q.room AND m.user=a.owner AND m.role='owner'
          LEFT JOIN escalations e ON e.run_id=r.id WHERE q.seq=? AND a.owner=?`,
          )
          .get(trigger, owner);
        if (!run) return 404;
        if (busy(run.room, run.sender, run.agent_id)) return 409;
        if (run.escalation)
          return apply(Number(run.escalation), owner, { action: "JOIN" });
        db.prepare(
          "UPDATE agent_runs SET status='WAITING_FOR_ADMIN' WHERE id=?",
        ).run(run.id);
        const { lastInsertRowid } = db
          .prepare("INSERT INTO escalations(run_id,created_at) VALUES(?,?)")
          .run(run.id, Date.now());
        return apply(Number(lastInsertRowid), owner, { action: "JOIN" });
      });
    },
    // Save a new human message and start its agent run in the same transaction.
    save(
      room: string,
      { sender, id, text, detailFor, shareAgent }: Send & { sender: string },
      target?: AgentId,
      recipient?: string,
    ) {
      return transaction(() => {
        if (detailFor && !openRequest.get(detailFor, sender, room)) {
          const existing = lookup.get(room, sender, id) as Message | undefined;
          if (!existing) return null;
          return { message: existing, created: false };
        }
        const result = insert.run(
          room,
          sender,
          id,
          text,
          Date.now(),
          detailFor ?? null,
        );
        // Save the card and access grant atomically, including on delivery retries.
        if (result.changes && shareAgent && recipient)
          db.prepare(
            "INSERT INTO agent_shares(message,agent,recipient) VALUES(?,?,?)",
          ).run(result.lastInsertRowid, shareAgent, recipient);
        const message = lookup.get(room, sender, id) as Message;
        const created = result.changes === 1;
        if (created && target) start.run(target, message.seq, message.time);
        return { message, created };
      });
    },
    // Load the selected agent settings for the next decision.
    // The empty default matches nobody, so a missing resident never exposes personal notes.
    agent(id: AgentId, room = demoRoom, resident = "") {
      const settings = db
        .prepare(
          "SELECT a.id,a.name,u.language AS ownerLanguage,a.purpose,a.behaviour,a.knowledge,a.escalation_rules,r.name AS roomName,EXISTS(SELECT 1 FROM agent_chats WHERE room=r.id AND agent=a.id) AS privateChat FROM agents a JOIN users u ON u.id=a.owner JOIN rooms r ON r.id=? WHERE a.id=?",
        )
        .get(room, id) as Omit<Agent, "notes">;
      return { ...settings, notes: notes(id, room, resident) };
    },
    // Store the public reply and private run outcome atomically.
    answer(m: Message, agent: AgentId, result: Outcome) {
      return transaction(() => {
        const now = Date.now();
        const saved = answer.get(
          m.room,
          agent,
          m.seq,
          crypto.randomUUID(),
          result.reply,
          now,
        ) as { seq: number } | undefined;
        if (!saved) return;
        const status =
          result.action === "ESCALATE"
            ? "WAITING_FOR_ADMIN"
            : result.action
              ? "COMPLETED"
              : "FAILED";
        finish.run(
          saved.seq,
          status,
          result.action,
          result.reason,
          result.summary ?? null,
          result.draft ?? null,
          result.input ?? null,
          result.output ?? null,
          result.searchHits ?? null,
          result.searches ?? null,
          Math.max(0, now - m.time),
          m.seq,
        );
        if (status === "WAITING_FOR_ADMIN")
          db.prepare(
            "INSERT INTO escalations(run_id,created_at,due_at) SELECT id,?,? FROM agent_runs WHERE trigger_message_id=?",
          ).run(now, now + timeout, m.seq);
        return bySeq.get(saved.seq) as Message;
      });
    },
    // Tell each waiting resident once that the owner is late. The request stays open.
    expire(now = Date.now()) {
      return transaction(() =>
        db
          .prepare(
            `SELECT e.id,q.seq,q.room,q.text,u.language,r.agent_id,p.name AS owner FROM escalations e
          JOIN agent_runs r ON r.id=e.run_id JOIN messages q ON q.seq=r.trigger_message_id
          JOIN users u ON u.id=q.sender JOIN agents a ON a.id=r.agent_id JOIN users p ON p.id=a.owner
          WHERE e.status='OPEN' AND e.due_at<=? ORDER BY e.id`,
          )
          .all(now)
          .map((row) => {
            db.prepare(
              "UPDATE escalations SET status='TIMED_OUT',due_at=NULL WHERE id=?",
            ).run(row.id);
            const language = detect(String(row.text), row.language as Language);
            const saved = db
              .prepare(
                `INSERT INTO messages(room,agent,reply_to,id,text,time,holding)
              VALUES(?,?,?,?,?,?,1) ON CONFLICT DO NOTHING RETURNING seq`,
              )
              .get(
                row.room,
                row.agent_id,
                row.seq,
                crypto.randomUUID(),
                phrases[language].overdue(String(row.owner)),
                now,
              );
            return {
              trigger: Number(row.seq),
              message: saved && (bySeq.get(saved.seq) as Message),
            };
          }),
      );
    },
    // Rank literal keyword hits inside the server-selected conversation only.
    search(m: Message, agent: AgentId, query: string): SearchResult {
      const terms = [
        ...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu)),
      ].slice(0, 5);
      if (!terms.length) return { matches: [] };
      const access = db
        .prepare(
          `
        SELECT EXISTS(SELECT 1 FROM room_agents WHERE room=? AND agent=?) AS in_group,
          EXISTS(SELECT 1 FROM agent_chats WHERE room=? AND resident=? AND agent=?) AS in_dm
        FROM memberships WHERE room=? AND user=?`,
        )
        .get(m.room, agent, m.room, m.sender, agent, m.room, m.sender);
      if (!access?.in_group && !access?.in_dm) return { matches: [] };
      const rows = access.in_group
        ? groupSearch.all(m.room, m.seq, m.sender, agent)
        : dmSearch.all(m.room, m.seq, m.room, agent);
      const matches = rows
        .flatMap((row) => {
          const text = publicSnippet(row.text),
            topic = row.topic ? publicSnippet(row.topic) : "";
          const haystack = (topic + " " + text).toLowerCase();
          const score = terms.filter((term) => haystack.includes(term)).length;
          if (!score) return [];
          const speaker =
            row.reviewed_by || row.kind
              ? "Owner"
              : row.sender === m.sender
                ? "Current user"
                : "Agent";
          const prefix = topic ? "Re: " + topic.slice(0, 80) + " — " : "";
          const index = terms
            .map((term) => text.toLowerCase().indexOf(term))
            .filter((i) => i >= 0);
          const offset = index.length
            ? Math.max(0, Math.min(...index) - 60)
            : 0;
          const snippet = prefix + (offset ? "…" : "") + text.slice(offset);
          return [
            {
              score,
              seq: Number(row.seq),
              speaker,
              ...(speaker === "Owner" ? { source: "owner_" + row.seq } : {}),
              text: snippet.slice(0, 240),
            },
          ];
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
        .sort((a, b) => a.seq - b.seq)
        .map(({ score, seq, ...match }) => match);
      if (matches.length) return { matches };
      // Literal search misses synonyms, so let the model read this resident's own recent requests.
      return {
        matches,
        recentRequests: rows
          .filter((row) => row.sender === m.sender && !row.kind)
          .slice(0, 40)
          .reverse()
          .map((row) => publicSnippet(row.text).slice(0, 120)),
      };
    },
    // Give the agent this resident's latest owner replies as evidence it can cite.
    ownerReplies(m: Message, agent: AgentId): OwnerReply[] {
      return ownerReplies.all(m.room, m.seq, m.sender, agent).map((row) => ({
        key: "owner_" + row.seq,
        question: publicSnippet(row.question).slice(0, 120),
        reply: String(row.text).slice(0, 400),
        sent: Number(row.time),
      }));
    },
    // Only include discussion from a group where this agent participates.
    discussion(m: Message, agent: AgentId) {
      if (
        !db
          .prepare("SELECT 1 FROM room_agents WHERE room=? AND agent=?")
          .get(m.room, agent)
      )
        return [];
      return discussion.all(m.room, m.seq, agent, m.sender).map((row) => ({
        speaker: publicSnippet(row.speaker),
        text: publicSnippet(row.text),
      }));
    },
    // Build chronological model context from this resident’s last five exchanges.
    context(m: Message, agent: AgentId) {
      return context
        .all(agent, m.room, m.sender, m.seq)
        .reverse()
        .flatMap((row) => [
          {
            role: "user" as const,
            content: [
              String(row.question),
              ...followups
                .all(row.seq)
                .reverse()
                .map(
                  (d) =>
                    (d.kind ? "Owner said: " : "Resident added: ") +
                    String(d.text).slice(0, 400),
                ),
            ].join("\n"),
          },
          { role: "assistant" as const, content: String(row.answer) },
        ]);
    },
    // Return up to 30 messages in reading order before the cursor.
    page(room: string, before = Number.MAX_SAFE_INTEGER) {
      return (page.all(room, before) as Message[]).reverse();
    },
    // Fetch missed messages plus one extra to detect a replay beyond 30.
    after(room: string, seq: number) {
      return replay.all(room, seq) as Message[];
    },
    // Read the latest room sequence for the stream cursor.
    latest(room: string) {
      return Number(last.get(room)!.seq);
    },
    // Release the SQLite connection when the server shuts down.
    close() {
      db.close();
    },
  };
}
