import type { DatabaseSync } from "node:sqlite";
import type { Message, Send } from "./chat.ts";

// Keep the original storage key so the renamed demo retains its history.
const room = "sharma-general-store";

export function openMessages(db: DatabaseSync) {
  const columns =
    "seq, sender, id, text, time, (SELECT name FROM users WHERE users.id=messages.sender) AS name";
  const insert = db.prepare(`INSERT INTO messages(room,sender,id,text,time)
    VALUES(?,?,?,?,?) ON CONFLICT(room,sender,id) DO NOTHING`);
  const lookup = db.prepare(
    `SELECT ${columns} FROM messages WHERE room=? AND sender=? AND id=?`,
  );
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
