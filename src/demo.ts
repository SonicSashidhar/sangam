import { existsSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { openDatabase } from "./database.ts";
import { seedVideo } from "./demo-video.ts";
import type { Language } from "./language.ts";

const minute = 60_000;
const day = 24 * 60 * minute;

// Phone numbers here are synthetic. Everyone signs in with the fixed demo code.
const users: [id: string, phone: string, name: string, language: Language][] = [
  ["seed-meena", "9000000011", "Meena", "hinglish"],
  ["seed-suresh", "9000000012", "Suresh", "en"],
  ["seed-kavita", "9000000013", "Dr Kavita", "en"],
  ["seed-amit", "9000000014", "Amit", "hinglish"],
  ["seed-fatima", "9000000015", "Fatima", "hi"],
];
const agents = [
  {
    id: "kirana",
    handle: "@Kirana",
    name: "Kirana Dost",
    owner: "seed-meena",
    purpose:
      "Help customers of Meena’s kirana shop with timings, prices, orders and delivery.",
    behaviour: "Be warm and brief, like a helpful shopkeeper.",
    rules:
      "Ask me before giving udhaar (credit), any discount, a refund, or accepting an order.",
    faqs: {
      "What are the shop timings?": "Open 8 AM to 9 PM every day.",
      "Do you deliver?":
        "Yes, within 2 km from 10 AM to 8 PM. Delivery costs ₹30 and is free above ₹500.",
      "How can I pay?": "Cash or UPI.",
      "What does toor dal cost?": "₹150 per kg.",
      "What does rice cost?":
        "Sona masoori is ₹60 per kg. Basmati is ₹120 per kg.",
      "Can I return items?":
        "Sealed packets can be returned within 3 days with the bill.",
    },
  },
  {
    id: "tuition",
    handle: "@Tuition",
    name: "Tuition Buddy",
    owner: "seed-suresh",
    purpose:
      "Help parents and students of Suresh Sir’s Class 10 maths tuition with timings, fees and classes.",
    behaviour: "Be polite and clear. Parents are busy, so keep it short.",
    rules:
      "Ask me before any fee waiver, extra class, change of timing or admission. Ask me if a parent wants marks that are not in your notes.",
    faqs: {
      "When is the maths class?":
        "Monday, Wednesday and Friday, 5 PM to 6:30 PM.",
      "What are the fees?": "₹2,000 per month, due by the 5th.",
      "Is there a demo class?": "Yes, one free demo class for new students.",
      "Where are classes held?":
        "First floor, above the Green Park post office.",
      "When is the next test?":
        "A unit test is held on the last Friday of every month.",
    },
  },
  {
    id: "clinic",
    handle: "@Clinic",
    name: "Clinic Receptionist",
    owner: "seed-kavita",
    purpose:
      "Help patients of Dr Kavita’s clinic with timings, fees, reports and appointment requests.",
    behaviour: "Be calm and kind. Never suggest a treatment or a medicine.",
    rules:
      "Ask me before confirming any appointment, home visit or fee change.",
    faqs: {
      "What are the clinic timings?":
        "Monday to Saturday, 10 AM to 1 PM and 5 PM to 8 PM. Closed on Sunday.",
      "What is the consultation fee?":
        "₹400. A follow-up within 7 days is free.",
      "Where is the clinic?": "Shop 4, Green Park main road.",
      "What should I bring?": "Old prescriptions and any recent reports.",
      "What about emergencies?":
        "The clinic does not handle emergencies. Call 112 or go to the nearest hospital.",
    },
  },
];
const rooms = [
  {
    id: "seed-kirana-room",
    name: "Kirana Customers",
    owners: ["seed-meena"],
    members: ["seed-amit", "seed-fatima"],
    agents: ["kirana"],
  },
  {
    id: "seed-maths-room",
    name: "Class 10 Maths",
    owners: ["seed-suresh"],
    members: ["seed-amit", "seed-fatima"],
    agents: ["tuition"],
  },
  {
    id: "seed-colony-room",
    name: "Green Park Colony",
    owners: ["seed-meena", "seed-suresh", "seed-kavita"],
    members: ["seed-amit", "seed-fatima"],
    agents: ["kirana", "tuition", "clinic"],
  },
];
const privateChats = [
  { id: "seed-clinic-amit", user: "seed-amit", agent: "clinic" },
  { id: "seed-clinic-fatima", user: "seed-fatima", agent: "clinic" },
];

// Add the demo accounts, agents, notes and chats in one transaction. Returns false if already loaded.
export function seedDemo(db: DatabaseSync, now = Date.now()) {
  if (db.prepare("SELECT 1 FROM users WHERE id='seed-meena'").get())
    return false;
  const date = (offset: number) =>
    new Intl.DateTimeFormat("en-IN", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "Asia/Kolkata",
    }).format(now + offset * day);
  // Find the next date in India, from tomorrow on, that falls on one of these weekdays (0 is Sunday).
  function next(weekdays: number[]) {
    let offset = 1;
    while (
      !weekdays.includes(
        new Date(now + offset * day + 330 * minute).getUTCDay(),
      )
    )
      offset++;
    return offset;
  }
  const cancelled = next([1, 3, 5]);
  const leave = next([1, 2, 3, 4, 5, 6]);
  // End of the day in India, so a note about today stops at midnight.
  const tonight = Math.ceil((now + 330 * minute) / day) * day - 330 * minute;
  const addMessage = db.prepare(
    "INSERT INTO messages(room,sender,agent,reply_to,id,text,time,reviewed_by) VALUES(?,?,?,?,?,?,?,?)",
  );
  // Save one chat message and return its sequence number.
  function say(
    room: string,
    from: { user?: string; agent?: string; replyTo?: number; by?: string },
    text: string,
    time: number,
  ) {
    return Number(
      addMessage.run(
        room,
        from.user ?? null,
        from.agent ?? null,
        from.replyTo ?? null,
        crypto.randomUUID(),
        text,
        time,
        from.by ?? null,
      ).lastInsertRowid,
    );
  }
  // Save a question with the agent's answer.
  function answered(
    room: string,
    user: string,
    agent: string,
    question: string,
    reply: string,
    time: number,
    reason = "GROUNDED",
  ) {
    const asked = say(room, { user }, question, time);
    const sent = say(room, { agent, replyTo: asked }, reply, time + 2000);
    db.prepare(
      "INSERT INTO agent_runs(agent_id,trigger_message_id,response_message_id,status,decision,reason,created_at) VALUES(?,?,?,'COMPLETED','ANSWER',?,?)",
    ).run(agent, asked, sent, reason, time);
  }
  // Save a question the agent sent to its owner, either still waiting or already answered.
  function escalated(
    room: string,
    user: string,
    agent: string,
    time: number,
    text: {
      question: string;
      holding: string;
      summary: string;
      draft: string;
      reason?: string;
    },
    end: { due: number } | { reply: string; at: number },
  ) {
    const asked = say(room, { user }, text.question, time);
    const sent = say(
      room,
      { agent, replyTo: asked },
      text.holding,
      time + 2000,
    );
    const open = "due" in end;
    const run = db
      .prepare(
        "INSERT INTO agent_runs(agent_id,trigger_message_id,response_message_id,status,decision,reason,summary,suggested_reply,created_at) VALUES(?,?,?,?,'ESCALATE',?,?,?,?)",
      )
      .run(
        agent,
        asked,
        sent,
        open ? "WAITING_FOR_ADMIN" : "COMPLETED",
        text.reason ?? "APPROVAL_REQUIRED",
        text.summary,
        text.draft,
        time,
      ).lastInsertRowid;
    const owner = agents.find((a) => a.id === agent)!.owner;
    const resolution = open
      ? null
      : say(room, { agent, replyTo: asked, by: owner }, end.reply, end.at);
    const review = db
      .prepare(
        "INSERT INTO escalations(run_id,status,created_at,resolution_id,due_at) VALUES(?,?,?,?,?)",
      )
      .run(
        run,
        open ? "OPEN" : "CLOSED",
        time,
        resolution,
        open ? end.due : null,
      ).lastInsertRowid;
    if (!open)
      db.prepare(
        "INSERT INTO audit_events(escalation_id,actor,action,original_draft,sent_text,created_at) VALUES(?,?,?,?,?,?)",
      ).run(
        review,
        owner,
        end.reply === text.draft ? "APPROVE" : "EDIT",
        text.draft,
        end.reply,
        end.at,
      );
  }
  const addNote = db.prepare(
    "INSERT INTO context_notes(agent,room,resident,text,created,expires) VALUES(?,?,?,?,?,?)",
  );

  db.exec("BEGIN IMMEDIATE");
  try {
    for (const [id, phone, name, language] of users)
      db.prepare(
        "INSERT INTO users(id,phone,name,language) VALUES(?,?,?,?)",
      ).run(id, phone, name, language);
    for (const a of agents)
      db.prepare(
        "INSERT INTO agents(id,handle,name,owner,purpose,behaviour,escalation_rules,knowledge) VALUES(?,?,?,?,?,?,?,?)",
      ).run(
        a.id,
        a.handle,
        a.name,
        a.owner,
        a.purpose,
        a.behaviour,
        a.rules,
        JSON.stringify(a.faqs),
      );
    const addRoom = db.prepare("INSERT INTO rooms VALUES(?,?,?)");
    const join = db.prepare("INSERT INTO memberships VALUES(?,?,?)");
    for (const r of rooms) {
      addRoom.run(r.id, r.name, now - 7 * day);
      for (const user of r.owners) join.run(r.id, user, "owner");
      for (const user of r.members) join.run(r.id, user, "member");
      for (const agent of r.agents)
        db.prepare("INSERT INTO room_agents VALUES(?,?)").run(r.id, agent);
    }
    for (const c of privateChats) {
      addRoom.run(
        c.id,
        agents.find((a) => a.id === c.agent)!.name,
        now - 7 * day,
      );
      join.run(c.id, c.user, "member");
      db.prepare("INSERT INTO agent_chats VALUES(?,?,?)").run(
        c.id,
        c.user,
        c.agent,
      );
    }

    // Notes: whole agent, one group, one person, and one that has already expired.
    const notes: [
      agent: string,
      room: string | null,
      user: string | null,
      text: string,
      expires: number | null,
    ][] = [
      ["kirana", null, null, "Toor dal is ₹165 per kg today.", tonight],
      [
        "kirana",
        "seed-colony-room",
        null,
        "Green Park Colony residents get delivery until 10 PM.",
        null,
      ],
      [
        "kirana",
        null,
        "seed-fatima",
        "Fatima is a regular customer. Delivery is free for her on any order.",
        null,
      ],
      ["kirana", null, null, "Biscuits are buy one, get one free.", now - day],
      [
        "tuition",
        "seed-maths-room",
        null,
        `The class on ${date(cancelled)} is cancelled.`,
        tonight + cancelled * day,
      ],
      [
        "tuition",
        null,
        "seed-amit",
        "Amit’s son Rohan scored 78 out of 100 in the last unit test.",
        null,
      ],
      [
        "clinic",
        null,
        null,
        `Dr Kavita is on leave on ${date(leave)}. The clinic is closed that day.`,
        tonight + leave * day,
      ],
      [
        "clinic",
        null,
        "seed-fatima",
        "Fatima’s blood report has arrived. She can collect it from the desk.",
        null,
      ],
    ];
    for (const [agent, room, user, text, expires] of notes)
      addNote.run(agent, room, user, text, now - 2 * day, expires);
    // This note says "today", so it must also have been written today.
    db.prepare(
      "UPDATE context_notes SET created=? WHERE agent='kirana' AND expires=?",
    ).run(now, tonight);

    // Kirana Customers: an answered FAQ, an edited approval and a pending udhaar request.
    let room = "seed-kirana-room";
    say(
      room,
      { user: "seed-meena" },
      "Namaste! Order ke liye @Kirana se poochhiye.",
      now - 3 * day,
    );
    answered(
      room,
      "seed-amit",
      "kirana",
      "@Kirana Delivery ka kitna lagta hai?",
      "Delivery ₹30 hai, aur ₹500 se upar free hai.",
      now - 2 * day,
    );
    escalated(
      room,
      "seed-amit",
      "kirana",
      now - 2 * day + 10 * minute,
      {
        question: "@Kirana 20 kg basmati par discount milega?",
        holding: "Main owner se poochh kar aapko batata hoon.",
        summary: "Amit 20 kg basmati par discount maang rahe hain.",
        draft:
          "20 kg basmati par kitna discount de sakte hain, yeh main bata doonga.",
      },
      {
        reply: "20 kg basmati par 5% discount milega. Kul ₹2,280.",
        at: now - 2 * day + 25 * minute,
      },
    );
    escalated(
      room,
      "seed-fatima",
      "kirana",
      now - 2 * minute,
      {
        question: "@Kirana मुझे ₹500 का सामान उधार मिल सकता है?",
        holding: "मैं ओनर से पूछकर आपको बताता हूँ।",
        summary: "Fatima ₹500 ka saamaan udhaar par maang rahi hain.",
        draft: "आप उधार कब तक चुका सकती हैं?",
      },
      { due: now + 13 * minute },
    );

    // Class 10 Maths: two owner replies that disagree. The newer one is correct.
    room = "seed-maths-room";
    say(
      room,
      { user: "seed-suresh" },
      "Welcome, parents. Ask @Tuition about timings and fees.",
      now - 4 * day,
    );
    escalated(
      room,
      "seed-amit",
      "tuition",
      now - 3 * day,
      {
        question: "@Tuition Rohan ki extra class Saturday ko ho sakti hai?",
        holding: "Main owner se poochh kar aapko batata hoon.",
        summary: "Amit wants an extra class for Rohan on Saturday.",
        draft: "Saturday ki extra class abhi confirm nahi hui hai.",
      },
      {
        reply: "Saturday ki extra class abhi confirm nahi hui hai.",
        at: now - 3 * day + 20 * minute,
      },
    );
    escalated(
      room,
      "seed-amit",
      "tuition",
      now - day,
      {
        question: "@Tuition Rohan ki extra class ka kya hua?",
        holding: "Main owner se poochh kar aapko batata hoon.",
        summary: "Amit is asking again about Rohan’s extra class on Saturday.",
        draft: "Extra class abhi confirm nahi hui hai.",
        reason: "MISSING_KNOWLEDGE",
      },
      {
        reply: "Haan, Rohan ki extra class Saturday 4 PM par pakki hai.",
        at: now - day + 15 * minute,
      },
    );

    // Green Park Colony: three agents in one group, and a request that times out two minutes later.
    room = "seed-colony-room";
    say(
      room,
      { user: "seed-suresh" },
      "Hi all. @Kirana, @Tuition and @Clinic are all in this group.",
      now - 2 * day,
    );
    say(
      room,
      { user: "seed-fatima" },
      "बहुत अच्छा, धन्यवाद!",
      now - 2 * day + 5 * minute,
    );
    escalated(
      room,
      "seed-amit",
      "clinic",
      now - 13 * minute,
      {
        question: "@Clinic Can the doctor visit my father at home on Saturday?",
        holding: "I’ll check with the owner and get back to you.",
        summary: "Amit wants a home visit for his father on Saturday.",
        draft:
          "Could you share your address and a time that suits your father?",
      },
      { due: now + 2 * minute },
    );

    // Amit's private clinic chat: the first request is older than the five recent exchanges.
    room = "seed-clinic-amit";
    escalated(
      room,
      "seed-amit",
      "clinic",
      now - 5 * day,
      {
        question: "Please book my father Ramesh for 5 January at 11 AM.",
        holding: "I’ll check with the owner and get back to you.",
        summary:
          "Amit wants an appointment for his father Ramesh on 5 January at 11 AM.",
        draft: "Does 11 AM on 5 January still suit your father?",
      },
      {
        reply: "Your father’s appointment on 5 January at 11 AM is confirmed.",
        at: now - 5 * day + 30 * minute,
      },
    );
    const smallTalk: [question: string, reply: string, reason?: string][] = [
      [
        "What is the consultation fee?",
        "It is ₹400. A follow-up within 7 days is free.",
      ],
      ["Where is the clinic?", "Shop 4, Green Park main road."],
      [
        "What should I bring?",
        "Please bring old prescriptions and any recent reports.",
      ],
      ["Are you open on Sunday?", "No, the clinic is closed on Sunday."],
      [
        "What time do you open in the evening?",
        "The evening hours are 5 PM to 8 PM.",
      ],
      ["Thanks", "You’re welcome!", "CONVERSATIONAL"],
    ];
    smallTalk.forEach(([question, reply, reason], i) =>
      answered(
        room,
        "seed-amit",
        "clinic",
        question,
        reply,
        now - 4 * day + i * 10 * minute,
        reason,
      ),
    );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return true;
}

if (process.argv[1]?.endsWith("demo.ts")) {
  if (existsSync(".env")) process.loadEnvFile();
  const db = openDatabase(process.env.SANGAM_DB || "data/sangam.sqlite");
  const added = [seedVideo(db), seedDemo(db)].includes(true);
  const accounts = db
    .prepare(
      `SELECT phone,name FROM users WHERE id IN ('demo-1','demo-2','demo-maintenance','video-nita') OR id LIKE 'seed-%' ORDER BY phone`,
    )
    .all();
  db.close();
  console.log(
    added
      ? "Demo data added. Sign in with the code 123456:"
      : "Demo data is already loaded. Sign in with the code 123456:",
  );
  for (const { phone, name } of accounts) console.log(` ${phone}  ${name}`);
}
