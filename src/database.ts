import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function openDatabase(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout=1000; PRAGMA foreign_keys=ON;");
  const version = db.prepare("PRAGMA user_version").get()!.user_version;
  if (version === 3) return db;
  if (version !== 0) {
    db.close();
    throw Error("Unsupported database version");
  }
  try {
    db.exec(`BEGIN IMMEDIATE;
 CREATE TABLE users(id TEXT PRIMARY KEY,phone TEXT UNIQUE NOT NULL,name TEXT NOT NULL) STRICT;
 INSERT INTO users VALUES ('demo-1','9000000001','Priya'),('demo-2','9000000002','Rahul');
 CREATE TABLE sessions(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL) STRICT;
 CREATE TABLE challenges(hash TEXT PRIMARY KEY,phone TEXT NOT NULL,verified INTEGER NOT NULL DEFAULT 0,expires INTEGER NOT NULL) STRICT;
 CREATE TABLE messages_new(
 seq INTEGER PRIMARY KEY, room TEXT NOT NULL, sender TEXT NOT NULL REFERENCES users(id),
 id TEXT NOT NULL,text TEXT NOT NULL,time INTEGER NOT NULL, UNIQUE(room,sender,id)) STRICT;`);
    if (
      db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='messages'",
        )
        .get()
    ) {
      // An unknown legacy sender fails the transaction rather than silently losing history.
      db.exec(`INSERT INTO messages_new SELECT seq,room,(SELECT id FROM users WHERE name=messages.sender),id,text,time FROM messages;
 DROP TABLE messages;`);
    }
    db.exec(`ALTER TABLE messages_new RENAME TO messages;
 CREATE INDEX room_history ON messages(room,seq);
 PRAGMA user_version=3; COMMIT;`);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
