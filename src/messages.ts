import type { DatabaseSync } from "node:sqlite";
import type { Message, Send } from "./chat.ts";

// Keep the original storage key so the renamed demo retains its history.
const room = "sharma-general-store";

export function openMessages(db: DatabaseSync) {
  const columns = `seq,coalesce(sender,agent) AS sender,agent,reply_to AS replyTo,id,text,time,
 coalesce((SELECT name FROM users WHERE users.id=messages.sender),(SELECT name FROM agents WHERE agents.id=messages.agent)) AS name`;
  const insert = db.prepare(`INSERT INTO messages(room,sender,id,text,time)
    VALUES(?,?,?,?,?) ON CONFLICT(room,sender,id) DO NOTHING`);
  const lookup = db.prepare(
    `SELECT ${columns} FROM messages WHERE room=? AND sender=? AND id=?`,
  );
  const answer =
    db.prepare(`INSERT INTO messages(room,agent,reply_to,id,text,time)
 VALUES(?, 'society',?,?,?,?) ON CONFLICT(reply_to) DO NOTHING RETURNING ${columns}`);
  const context =
    db.prepare(`SELECT q.text AS question,a.text AS answer FROM messages q
 JOIN messages a ON a.reply_to=q.seq AND a.room=q.room
 WHERE q.room=? AND q.sender=? AND a.agent='society' AND q.seq<?
 ORDER BY q.seq DESC LIMIT 5`);
  const page = db.prepare(
    `SELECT ${columns} FROM messages WHERE room=? AND seq<? ORDER BY seq DESC LIMIT 30`,
  );
  const replay = db.prepare(
    `SELECT ${columns} FROM messages WHERE room=? AND seq>? ORDER BY seq LIMIT 31`,
  );
  const last = db.prepare(
    "SELECT coalesce(max(seq),0) AS seq FROM messages WHERE room=?",
  );
  return {
    save({ sender, id, text }: Send & { sender: string }) {
      // A single autocommitted statement decides which request may broadcast.
      const result = insert.run(room, sender, id, text, Date.now());
      const message = lookup.get(room, sender, id) as Message;
      return { message, created: result.changes === 1 };
    },
    answer(seq: number, text: string) {
      return answer.get(room, seq, crypto.randomUUID(), text, Date.now()) as
        Message | undefined;
    },
    context(m: Message) {
      return context
        .all(room, m.sender, m.seq)
        .reverse()
        .flatMap((row) => [
          { role: "user" as const, content: String(row.question) },
          { role: "assistant" as const, content: String(row.answer) },
        ]);
    },
    page(before = Number.MAX_SAFE_INTEGER) {
      return (page.all(room, before) as Message[]).reverse();
    },
    after(seq: number) {
      return replay.all(room, seq) as Message[];
    },
    latest() {
      return Number(last.get(room)!.seq);
    },
    close() {
      db.close();
    },
  };
}
