import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

// Open SQLite and apply outstanding schema migrations in order.
export function openDatabase(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout=1000; PRAGMA foreign_keys=ON;");
  const version = db.prepare("PRAGMA user_version").get()!.user_version;
  if (version === 5) return db;
  if (version !== 0 && version !== 3 && version !== 4) {
    db.close();
    throw Error("Unsupported database version");
  }
  try {
    if (version === 0) {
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
    }
    if (version !== 4)
      db.exec(`BEGIN IMMEDIATE;
 CREATE TABLE agents(id TEXT PRIMARY KEY,name TEXT NOT NULL,owner TEXT NOT NULL REFERENCES users(id)) STRICT;
 INSERT INTO agents VALUES ('society','Society Sahayak','demo-1');
 ALTER TABLE messages RENAME TO legacy;
 CREATE TABLE messages(
 seq INTEGER PRIMARY KEY, room TEXT NOT NULL, sender TEXT REFERENCES users(id),
 agent TEXT REFERENCES agents(id), reply_to INTEGER UNIQUE REFERENCES messages(seq),
 id TEXT NOT NULL, text TEXT NOT NULL, time INTEGER NOT NULL,
 CHECK((sender IS NOT NULL AND agent IS NULL AND reply_to IS NULL)
 OR (sender IS NULL AND agent IS NOT NULL AND reply_to IS NOT NULL)),
 UNIQUE(room,sender,id)) STRICT;
 INSERT INTO messages(seq,room,sender,id,text,time) SELECT seq,room,sender,id,text,time FROM legacy;
 DROP TABLE legacy;
 CREATE INDEX room_history ON messages(room,seq);
 PRAGMA user_version=4; COMMIT;`);
    db.exec(`BEGIN IMMEDIATE;
 ALTER TABLE agents ADD COLUMN purpose TEXT NOT NULL DEFAULT '';
 ALTER TABLE agents ADD COLUMN behaviour TEXT NOT NULL DEFAULT '';
 ALTER TABLE agents ADD COLUMN knowledge TEXT NOT NULL DEFAULT '{}';
 ALTER TABLE agents ADD COLUMN escalation_rules TEXT NOT NULL DEFAULT '';
 UPDATE agents SET
 purpose='Help Gulmohar Heights residents with facilities and society rules.',
 behaviour='Use friendly, concise English. Give a direct answer in one or two sentences.',
 knowledge='{"gym":"The gym opens at 6 AM and closes at 10 PM daily.",
 "clubhouse":"The clubhouse is open from 9 AM to 9 PM.",
 "pool":"The swimming pool is open from 6 AM to 8 PM except Mondays, when it is closed.",
 "parking":"Visitor parking is near Gate 2.",
 "waste":"Garbage is collected from 7 AM to 9 AM.",
 "quiet":"Quiet hours are from 10 PM to 7 AM.",
 "office":"The maintenance office is open from 10 AM to 5 PM, Monday through Saturday."}',
 escalation_rules='Ask the secretary before any reservation, maintenance expense, payment or exception. Ask when information is missing or uncertain.'
 WHERE id='society';
 CREATE TABLE agent_runs(
 id INTEGER PRIMARY KEY,agent_id TEXT NOT NULL REFERENCES agents(id),
 trigger_message_id INTEGER UNIQUE NOT NULL REFERENCES messages(seq),
 response_message_id INTEGER UNIQUE REFERENCES messages(seq),
 status TEXT NOT NULL CHECK(status IN ('RUNNING','COMPLETED','WAITING_FOR_ADMIN','FAILED')),
 decision TEXT CHECK(decision IN ('ANSWER','ESCALATE','REFUSE')),
 reason TEXT,summary TEXT,suggested_reply TEXT,input_tokens INTEGER,output_tokens INTEGER,
 latency_ms INTEGER,created_at INTEGER NOT NULL
 ) STRICT;
 PRAGMA user_version=5; COMMIT;`);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
