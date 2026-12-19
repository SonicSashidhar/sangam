import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Message, Send } from "./chat.ts";

const room = "sharma-general-store";

export function openMessages(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 1000;
    CREATE TABLE IF NOT EXISTS messages (
      seq INTEGER PRIMARY KEY,
      room TEXT NOT NULL,
      sender TEXT NOT NULL,
      id TEXT NOT NULL,
      text TEXT NOT NULL,
      time INTEGER NOT NULL,
      UNIQUE(room, sender, id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS room_history ON messages(room, seq);
  `);
  const columns = "seq, sender, id, text, time";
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
    save({ sender, id, text }: Send) {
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
