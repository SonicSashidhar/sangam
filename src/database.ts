import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

// Open SQLite and apply outstanding schema migrations in order.
export function openDatabase(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout=1000; PRAGMA foreign_keys=ON;");
  const version = db.prepare("PRAGMA user_version").get()!.user_version;
  if (version === 19) return db;
  // Give each escalation a stored deadline, so a restart cannot lose a timeout.
  function addTimeouts() {
    db.exec(`PRAGMA foreign_keys=OFF;
      BEGIN IMMEDIATE;
      ALTER TABLE messages ADD COLUMN holding INTEGER NOT NULL DEFAULT 0;
      DROP INDEX IF EXISTS first_answer;
      CREATE UNIQUE INDEX first_answer ON messages(reply_to) WHERE agent IS NOT NULL AND reviewed_by IS NULL AND holding=0;
      CREATE UNIQUE INDEX one_holding ON messages(reply_to) WHERE holding=1;
      CREATE TABLE escalations_v19(
        id INTEGER PRIMARY KEY, run_id INTEGER UNIQUE NOT NULL REFERENCES agent_runs(id),
        status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','TIMED_OUT','TAKEN_OVER','ANSWERED','CLOSED')),
        created_at INTEGER NOT NULL, resolution_id INTEGER UNIQUE REFERENCES messages(seq), due_at INTEGER
      ) STRICT;
      INSERT INTO escalations_v19 SELECT id,run_id,status,created_at,resolution_id,
        CASE WHEN status='OPEN' THEN ${Date.now() + 15 * 60_000} END FROM escalations;
      DROP TABLE escalations;
      ALTER TABLE escalations_v19 RENAME TO escalations;
      CREATE INDEX overdue ON escalations(due_at) WHERE status='OPEN';
      UPDATE agents SET escalation_rules=replace(escalation_rules,'Ask the secretary before','Ask the owner before') WHERE id='society';`);
    if (db.prepare("PRAGMA foreign_key_check").get())
      throw Error("Invalid reference in timeout migration");
    db.exec("PRAGMA user_version=19; COMMIT; PRAGMA foreign_keys=ON;");
    return db;
  }
  if (version === 18) return addTimeouts();
  // Remember each person's language and stop the seeded agents asking for English.
  function addLanguage() {
    db.exec(`BEGIN IMMEDIATE;
      ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'en' CHECK(language IN ('en','hinglish','hi'));
      UPDATE agents SET behaviour=replace(behaviour,'Use friendly, concise English.','Be friendly and concise.') WHERE id='society';
      UPDATE agents SET behaviour=replace(behaviour,'Use concise friendly English.','Be friendly and concise.') WHERE id='maintenance';
      PRAGMA user_version=18; COMMIT;`);
    return addTimeouts();
  }
  if (version === 17) return addLanguage();
  // Make takeover an escalation state, audit it, and let a note follow one person.
  function addReviewStates() {
    db.exec(`PRAGMA foreign_keys=OFF;
      BEGIN IMMEDIATE;
      ALTER TABLE context_notes ADD COLUMN resident TEXT REFERENCES users(id);
      ALTER TABLE agent_runs ADD COLUMN searches INTEGER;
      CREATE TABLE escalations_v17(
        id INTEGER PRIMARY KEY, run_id INTEGER UNIQUE NOT NULL REFERENCES agent_runs(id),
        status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','TAKEN_OVER','ANSWERED','CLOSED')),
        created_at INTEGER NOT NULL, resolution_id INTEGER UNIQUE REFERENCES messages(seq)
      ) STRICT;
      INSERT INTO escalations_v17 SELECT e.id,e.run_id,
        CASE WHEN e.status='OPEN' AND r.trigger_message_id IN (SELECT trigger FROM takeovers)
          THEN 'TAKEN_OVER' ELSE e.status END,
        e.created_at,e.resolution_id FROM escalations e JOIN agent_runs r ON r.id=e.run_id;
      DROP TABLE escalations;
      ALTER TABLE escalations_v17 RENAME TO escalations;
      CREATE TABLE audit_v17(
        id INTEGER PRIMARY KEY, escalation_id INTEGER NOT NULL REFERENCES escalations(id),
        actor TEXT NOT NULL REFERENCES users(id),
        action TEXT NOT NULL CHECK(action IN ('APPROVE','EDIT','REPLY','DECLINE','JOIN','BACK')),
        original_draft TEXT, sent_text TEXT, created_at INTEGER NOT NULL
      ) STRICT;
      INSERT INTO audit_v17(escalation_id,actor,action,original_draft,sent_text,created_at)
        SELECT escalation_id,actor,action,original_draft,sent_text,created_at FROM audit_events
        UNION ALL
        SELECT e.id,m.sender,t.kind,NULL,NULL,m.time FROM takeover_events t
          JOIN messages m ON m.seq=t.message JOIN agent_runs r ON r.trigger_message_id=m.reply_to
          JOIN escalations e ON e.run_id=r.id WHERE t.kind IN ('JOIN','BACK')
        ORDER BY created_at;
      DROP TABLE audit_events;
      ALTER TABLE audit_v17 RENAME TO audit_events;
      CREATE UNIQUE INDEX final_decision ON audit_events(escalation_id) WHERE action NOT IN ('JOIN','BACK');
      CREATE INDEX audit_history ON audit_events(escalation_id);
      DROP TABLE takeovers;`);
    if (db.prepare("PRAGMA foreign_key_check").get())
      throw Error("Invalid reference in takeover migration");
    db.exec("PRAGMA user_version=17; COMMIT; PRAGMA foreign_keys=ON;");
    return addLanguage();
  }
  if (version === 16) return addReviewStates();
  // NULL means no search, zero means a search found no matches.
  function addSearchUsage() {
    db.exec(`BEGIN IMMEDIATE; ALTER TABLE agent_runs ADD COLUMN search_hits INTEGER;
      PRAGMA user_version=16; COMMIT;`);
    return addReviewStates();
  }
  if (version === 15) return addSearchUsage();
  // Keep live routing separate from the immutable chat and review history.
  function addTakeovers() {
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE takeovers(room TEXT NOT NULL, resident TEXT NOT NULL, agent TEXT NOT NULL,
        trigger INTEGER UNIQUE NOT NULL REFERENCES messages(seq), PRIMARY KEY(room,resident,agent)) STRICT;
      CREATE TABLE takeover_events(message INTEGER PRIMARY KEY REFERENCES messages(seq),
        kind TEXT NOT NULL CHECK(kind IN ('JOIN','SAY','BACK'))) STRICT;
      PRAGMA user_version=15; COMMIT;`);
    return addSearchUsage();
  }
  if (version === 14) return addTakeovers();
  // Bind agent access to a verified recipient and the DM message that granted it.
  function addShares() {
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE agent_shares(message INTEGER PRIMARY KEY REFERENCES messages(seq),
        agent TEXT NOT NULL REFERENCES agents(id),recipient TEXT NOT NULL REFERENCES users(id)) STRICT;
      CREATE INDEX shared_with ON agent_shares(recipient,agent);
      PRAGMA user_version=14; COMMIT;`);
    return addTakeovers();
  }
  if (version === 13) return addShares();
  // Preserve existing references and reserve the two original handles.
  function addHandles() {
    db.exec(`BEGIN IMMEDIATE;
      ALTER TABLE agents ADD COLUMN handle TEXT NOT NULL DEFAULT '';
      UPDATE agents SET handle='@'||upper(substr(id,1,1))||substr(id,2);
      CREATE UNIQUE INDEX agent_handle ON agents(handle COLLATE NOCASE);
      PRAGMA user_version=13; COMMIT;`);
    return addShares();
  }
  if (version === 12) return addHandles();
  // A private conversation has a single human member and a fixed agent.
  function addAgentChats() {
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE agent_chats(room TEXT PRIMARY KEY REFERENCES rooms(id),
        resident TEXT NOT NULL REFERENCES users(id),agent TEXT NOT NULL REFERENCES agents(id),
        UNIQUE(resident,agent)) STRICT;
      PRAGMA user_version=12; COMMIT;`);
    return addHandles();
  }
  // Keep one immutable conversation per pair and bind each invite to one recipient.
  function addDirectChats() {
    db.exec(`BEGIN IMMEDIATE;
    CREATE TABLE direct_chats(room TEXT PRIMARY KEY REFERENCES rooms(id), first_id TEXT NOT NULL REFERENCES users(id),second_id TEXT NOT NULL REFERENCES users(id),CHECK(first_id<second_id),UNIQUE(first_id,second_id)) STRICT;
    CREATE TABLE invites(token TEXT PRIMARY KEY,room TEXT NOT NULL REFERENCES rooms(id),owner TEXT NOT NULL REFERENCES users(id),phone TEXT NOT NULL, UNIQUE(room,owner,phone)) STRICT;
    PRAGMA user_version=11; COMMIT;`);
    return addAgentChats();
  }
  // Preserve the original chat and make the existing agent owners room owners.
  function addRooms() {
    db.exec(`BEGIN IMMEDIATE;
    CREATE TABLE rooms(id TEXT PRIMARY KEY,name TEXT NOT NULL,created INTEGER NOT NULL) STRICT;
    CREATE TABLE memberships(room TEXT REFERENCES rooms(id),user TEXT REFERENCES users(id),
      role TEXT NOT NULL CHECK(role IN ('owner','member')), PRIMARY KEY(room,user)) STRICT;
    CREATE TABLE room_agents(room TEXT REFERENCES rooms(id),agent TEXT REFERENCES agents(id),
      PRIMARY KEY(room,agent)) STRICT;
    INSERT INTO rooms VALUES('sharma-general-store','Gulmohar Heights',0);
    INSERT INTO memberships SELECT 'sharma-general-store',id,
      CASE WHEN id IN (SELECT owner FROM agents) THEN 'owner' ELSE 'member' END FROM users;
    INSERT INTO room_agents SELECT 'sharma-general-store',id FROM agents;
    PRAGMA user_version=10; COMMIT;`);
    return addDirectChats();
  }
  // Seed a separate maintenance owner without granting privileges to an existing phone.
  function addMaintenance() {
    db.exec("BEGIN IMMEDIATE");
    let phone = 9000000004;
    const taken = db.prepare("SELECT 1 FROM users WHERE phone=?");
    while (taken.get(String(phone))) phone++;
    db.prepare(
      "INSERT INTO users(id,phone,name) VALUES('demo-maintenance',?,'Arjun')",
    ).run(String(phone));
    db.exec(`
      INSERT INTO agents(id,name,owner,purpose,behaviour,knowledge,escalation_rules) VALUES(
        'maintenance','Maintenance Helpdesk','demo-maintenance',
        'Help Gulmohar Heights residents with lift faults, plumbing and repairs. Use REFUSE/OFF_TOPIC for facility rules and clubhouse questions handled by @Society.',
        'Use concise friendly English. For repair reports collect only the location and issue. Never claim a technician was dispatched.',
        '{"desk":"The repair desk is open from 8 AM to 6 PM daily.","lift":"For a lift fault report the tower and lift number.","plumbing":"For a leak report the location and whether water is still flowing."}',
        'Escalate requests for repairs, reported breakdowns, technician visits and costs to the maintenance manager for action. Use APPROVAL_REQUIRED for actions. Never invent repair status or arrival times.'
      );
      PRAGMA user_version=9; COMMIT;`);
    return addRooms();
  }
  // Add scoped notes without rewriting existing conversations or reviews.
  function addNotes() {
    db.exec(`BEGIN IMMEDIATE;
    CREATE TABLE context_notes(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent TEXT NOT NULL REFERENCES agents(id), room TEXT,
      text TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER
    ) STRICT;
    PRAGMA user_version=8;
    COMMIT;`);
    return addMaintenance();
  }
  try {
    if (version === 11) return addAgentChats();
    if (version === 10) return addDirectChats();
    if (version === 9) return addRooms();
    if (version === 8) return addMaintenance();
    if (version === 7) return addNotes();
    const auditTable = `CREATE TABLE audit_events(
 id INTEGER PRIMARY KEY, escalation_id INTEGER UNIQUE NOT NULL REFERENCES escalations(id),
 actor TEXT NOT NULL REFERENCES users(id), action TEXT NOT NULL CHECK(action IN ('APPROVE','EDIT','REPLY','DECLINE')),
 original_draft TEXT, sent_text TEXT NOT NULL, created_at INTEGER NOT NULL
 ) STRICT;`;
    if (version === 6) {
      db.exec(`BEGIN IMMEDIATE;
 ALTER TABLE audit_events RENAME TO old_events;
 ${auditTable}
 INSERT INTO audit_events SELECT * FROM old_events;
 DROP TABLE old_events;
 PRAGMA user_version=7;
 COMMIT;`);
      return addNotes();
    }
    if (version !== 0 && version !== 3 && version !== 4 && version !== 5) {
      throw Error("Unsupported database version");
    }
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
    if (version < 4)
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
    if (version < 5)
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
    // Rebuild messages with separate uniqueness rules for initial and reviewed replies.
    db.exec(`PRAGMA foreign_keys=OFF;
 BEGIN IMMEDIATE;
 CREATE TABLE messages_v6(
 seq INTEGER PRIMARY KEY, room TEXT NOT NULL, sender TEXT REFERENCES users(id),
 agent TEXT REFERENCES agents(id), reply_to INTEGER REFERENCES messages(seq),
 id TEXT NOT NULL, text TEXT NOT NULL, time INTEGER NOT NULL,
 reviewed_by TEXT REFERENCES users(id),
 CHECK((sender IS NULL) != (agent IS NULL)),
 CHECK(reply_to IS NOT NULL OR (agent IS NULL AND reviewed_by IS NULL)),
 UNIQUE(room,sender,id)) STRICT;
 INSERT INTO messages_v6(seq,room,sender,agent,reply_to,id,text,time)
 SELECT seq,room,sender,agent,reply_to,id,text,time FROM messages;
 DROP TABLE messages;
 ALTER TABLE messages_v6 RENAME TO messages;
 CREATE INDEX room_history ON messages(room,seq);
 CREATE INDEX thread ON messages(reply_to);
 CREATE UNIQUE INDEX first_answer ON messages(reply_to) WHERE agent IS NOT NULL AND reviewed_by IS NULL;
 CREATE UNIQUE INDEX final_answer ON messages(reply_to) WHERE reviewed_by IS NOT NULL;
 CREATE TABLE escalations(
 id INTEGER PRIMARY KEY, run_id INTEGER UNIQUE NOT NULL REFERENCES agent_runs(id),
 status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','ANSWERED','CLOSED')),
 created_at INTEGER NOT NULL, resolution_id INTEGER UNIQUE REFERENCES messages(seq)
 ) STRICT;
 INSERT INTO escalations(run_id,created_at)
 SELECT id,created_at FROM agent_runs WHERE status='WAITING_FOR_ADMIN';
 ${auditTable}`);
    if (db.prepare("PRAGMA foreign_key_check").get())
      throw Error("Invalid reference in review migration");
    db.exec("PRAGMA user_version=7; COMMIT; PRAGMA foreign_keys=ON;");
    return addNotes();
  } catch (error) {
    db.close();
    throw error;
  }
}
