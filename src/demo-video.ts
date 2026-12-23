import type { DatabaseSync } from "node:sqlite";

const group = "video-garden-room";
const direct = "video-garden-nita";
const priya = "demo-1";
const nita = "video-nita";
const holding = "I’ll check with the owner and get back to you.";

type Line = {
  room?: string; // Defaults to the group.
  from: string; // A user ID or an agent ID.
  text: string;
  replyTo?: number; // Line number of the question, counting from 1.
  event?: "JOIN" | "SAY" | "BACK";
  approved?: boolean;
  late?: boolean;
  // Token use recorded while filming.
  run?: { input: number; output: number; searches?: number; reason?: string };
  review?: { summary: string; draft: string };
};

// The conversation from the demo video, in order.
const lines: Line[] = [
  { from: priya, text: "Welcome, Nita!" },
  { from: nita, text: "Thank you!" },
  { from: nita, text: "@Garden Aaj gym kitne baje khulta hai?" },
  {
    from: "garden",
    text: "Gym subah 6 AM par khulta hai.",
    replyTo: 3,
    run: { input: 1632, output: 99 },
  },
  { from: nita, text: "@Garden Can I book the clubhouse on Saturday?" },
  {
    from: "garden",
    text: holding,
    replyTo: 5,
    run: { input: 1651, output: 160, reason: "APPROVAL_REQUIRED" },
    review: {
      summary:
        "Nita asks to book the clubhouse on Saturday. No time or number of people given.",
      draft:
        "Thank you for your request to book the clubhouse on Saturday. Could you let me know the time and how many people will attend?",
    },
  },
  {
    from: "garden",
    text: "Approved for Saturday from 5 to 8 PM.",
    replyTo: 5,
    approved: true,
  },
  { from: nita, text: "@Garden Can I use the clubhouse speakers on Saturday?" },
  {
    from: "garden",
    text: holding,
    replyTo: 8,
    run: { input: 1739, output: 185, reason: "MISSING_KNOWLEDGE" },
    review: {
      summary:
        "Nita asks whether she can use the clubhouse speakers on Saturday. Her clubhouse booking for that day is approved from 5 to 8 PM.",
      draft:
        "Hi Nita, your clubhouse booking for Saturday is 5 to 8 PM. I don't have information on whether the speakers can be used. Can you tell us what you need them for?",
    },
  },
  {
    from: priya,
    text: "Priya is now assisting Nita for @Garden.",
    replyTo: 8,
    event: "JOIN",
  },
  {
    from: priya,
    text: "For your 5 to 8 PM booking?",
    replyTo: 8,
    event: "SAY",
  },
  { from: nita, text: "Yes, please.", replyTo: 8 },
  {
    from: priya,
    text: "Yes, you can use the speakers.",
    replyTo: 8,
    event: "SAY",
  },
  {
    from: priya,
    text: "Priya handed Nita back to @Garden.",
    replyTo: 8,
    event: "BACK",
  },
  { from: nita, text: "@Garden When does the gym open?" },
  {
    from: "garden",
    text: "The gym opens at 6 AM.",
    replyTo: 15,
    run: { input: 1934, output: 95 },
  },
  // Priya's private note was active for this question only.
  { from: nita, text: "@Garden Aaj gym kitne baje khulta hai?" },
  {
    from: "garden",
    text: "Aaj gym subah 8 AM par khulta hai (safai ke liye).",
    replyTo: 17,
    run: { input: 2022, output: 105 },
  },
  { from: nita, text: "@Garden आज जिम कितने बजे खुलता है?" },
  {
    from: "garden",
    text: "आज जिम सुबह 6 AM पर खुलता है।",
    replyTo: 19,
    run: { input: 2020, output: 105 },
  },
  { from: nita, text: "@Society I expect 12 guests. Where can they park?" },
  {
    from: "society",
    text: "Visitor parking is near Gate 2.",
    replyTo: 21,
    run: { input: 1745, output: 91 },
  },
  { from: nita, text: "@Society What time does the pool open?" },
  {
    from: "society",
    text: "The swimming pool opens at 6 AM and closes at 8 PM. It is closed on Mondays.",
    replyTo: 23,
    run: { input: 1766, output: 104 },
  },
  { from: nita, text: "@Society When are quiet hours?" },
  {
    from: "society",
    text: "Quiet hours are from 10 PM to 7 AM.",
    replyTo: 25,
    run: { input: 1799, output: 95 },
  },
  { from: nita, text: "@Society When is the office open?" },
  {
    from: "society",
    text: "The maintenance office is open from 10 AM to 5 PM, Monday through Saturday.",
    replyTo: 27,
    run: { input: 1824, output: 100 },
  },
  { from: nita, text: "@Society When is garbage collected?" },
  {
    from: "society",
    text: "Garbage is collected from 7 AM to 9 AM.",
    replyTo: 29,
    run: { input: 1853, output: 96 },
  },
  { from: nita, text: "@Society Is the pool open on Mondays?" },
  {
    from: "society",
    text: "No, the swimming pool is closed on Mondays. On other days it is open from 6 AM to 8 PM.",
    replyTo: 31,
    run: { input: 1880, output: 108 },
  },
  { from: nita, text: "@Society How many guests did I say I was expecting?" },
  {
    from: "society",
    text: "You said you were expecting 12 guests.",
    replyTo: 33,
    run: { input: 3904, output: 109, searches: 1, reason: "CONVERSATIONAL" },
  },
  {
    room: direct,
    from: nita,
    text: "Can I book the clubhouse on Sunday from 2 to 4 PM?",
  },
  {
    room: direct,
    from: "garden",
    text: holding,
    replyTo: 35,
    run: { input: 1572, output: 164, reason: "APPROVAL_REQUIRED" },
    review: {
      summary: "Nita asks to book the clubhouse on Sunday from 2 to 4 PM.",
      draft:
        "Hello Nita, thank you for your clubhouse request for Sunday from 2 to 4 PM. I’m unable to confirm this booking until the owner reviews it.",
    },
  },
  {
    room: direct,
    from: "garden",
    text: "Priya hasn’t replied yet. Your request is still open and the answer will come here.",
    replyTo: 35,
    late: true,
  },
  {
    room: direct,
    from: "garden",
    text: "Sunday is unavailable. Your Saturday booking is unchanged.",
    replyTo: 35,
    approved: true,
  },
  {
    from: nita,
    text: "@Garden Which time slot did Priya approve for Saturday?",
  },
  {
    from: "garden",
    text: "The Saturday clubhouse booking is approved from 5 to 8 PM.",
    replyTo: 39,
    run: { input: 1945, output: 99 },
  },
];

// Add the demo video's people and chats in one transaction. Returns false if already loaded.
export function seedVideo(db: DatabaseSync, now = Date.now()) {
  if (db.prepare("SELECT 1 FROM users WHERE id=?").get(nita)) return false;
  if (
    db
      .prepare(
        "SELECT 1 FROM users WHERE phone='9000000077' UNION SELECT 1 FROM agents WHERE handle='@Garden' COLLATE NOCASE",
      )
      .get()
  )
    throw Error(
      "9000000077 or @Garden is already in use. Set SANGAM_DB to a new file and try again.",
    );
  const start = now - lines.length * 60_000;
  const seqs: number[] = [];
  const reviews = new Map<number, { id: number; draft: string }>();
  // Record one owner action against the request it belongs to.
  const audit = (
    review: { id: number; draft: string },
    action: string,
    sent: string | null,
    time: number,
  ) =>
    db
      .prepare(
        "INSERT INTO audit_events(escalation_id,actor,action,original_draft,sent_text,created_at) VALUES(?,?,?,?,?,?)",
      )
      .run(review.id, priya, action, sent && review.draft, sent, time);

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "INSERT INTO users(id,phone,name) VALUES(?,'9000000077','Nita')",
    ).run(nita);
    db.prepare(
      "INSERT INTO agents(id,handle,name,owner,purpose,behaviour,escalation_rules,knowledge) VALUES('garden','@Garden','Garden Desk',?,?,?,?,?)",
    ).run(
      priya,
      "Help residents with the gym and clubhouse.",
      "Reply briefly and politely.",
      "Ask me before confirming a booking.",
      JSON.stringify({ "When does the gym open?": "The gym opens at 6 AM." }),
    );
    const addRoom = db.prepare("INSERT INTO rooms VALUES(?,?,?)");
    addRoom.run(group, "Garden Residents", start);
    addRoom.run(direct, "Garden Desk", start);
    const join = db.prepare("INSERT INTO memberships VALUES(?,?,?)");
    join.run(group, priya, "owner");
    join.run(group, nita, "member");
    join.run(direct, nita, "member");
    for (const agent of ["garden", "society"])
      db.prepare("INSERT INTO room_agents VALUES(?,?)").run(group, agent);
    db.prepare("INSERT INTO agent_chats VALUES(?,?,'garden')").run(
      direct,
      nita,
    );

    lines.forEach((line, i) => {
      const time = start + i * 60_000;
      const human = line.from === priya || line.from === nita;
      const question = line.replyTo ? seqs[line.replyTo - 1] : null;
      const seq = Number(
        db
          .prepare(
            "INSERT INTO messages(room,sender,agent,reply_to,id,text,time,reviewed_by,holding) VALUES(?,?,?,?,?,?,?,?,?)",
          )
          .run(
            line.room ?? group,
            human ? line.from : null,
            human ? null : line.from,
            question,
            crypto.randomUUID(),
            line.text,
            time,
            line.approved ? priya : null,
            line.late ? 1 : 0,
          ).lastInsertRowid,
      );
      seqs.push(seq);
      const review = line.replyTo ? reviews.get(line.replyTo) : undefined;
      if (line.event)
        db.prepare("INSERT INTO takeover_events VALUES(?,?)").run(
          seq,
          line.event,
        );
      if (review && (line.event === "JOIN" || line.event === "BACK"))
        audit(review, line.event, null, time);
      if (review && line.approved) {
        audit(review, line.room ? "DECLINE" : "EDIT", line.text, time);
        db.prepare("UPDATE escalations SET resolution_id=? WHERE id=?").run(
          seq,
          review.id,
        );
      }
      if (!line.run) return;
      const run = db
        .prepare(
          "INSERT INTO agent_runs(agent_id,trigger_message_id,response_message_id,status,decision,reason,summary,suggested_reply,input_tokens,output_tokens,searches,search_hits,created_at) VALUES(?,?,?,'COMPLETED',?,?,?,?,?,?,?,?,?)",
        )
        .run(
          line.from,
          question,
          seq,
          line.review ? "ESCALATE" : "ANSWER",
          line.run.reason ?? "GROUNDED",
          line.review?.summary ?? null,
          line.review?.draft ?? null,
          line.run.input,
          line.run.output,
          line.run.searches ?? 0,
          line.run.searches ? 2 : null,
          time,
        ).lastInsertRowid;
      if (line.review)
        reviews.set(line.replyTo!, {
          id: Number(
            db
              .prepare(
                "INSERT INTO escalations(run_id,status,created_at) VALUES(?,'CLOSED',?)",
              )
              .run(run, time).lastInsertRowid,
          ),
          draft: line.review.draft,
        });
    });
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return true;
}
