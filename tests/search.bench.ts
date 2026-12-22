import { existsSync } from "node:fs";
import { openDatabase } from "../src/database.ts";
import { openMessages } from "../src/messages.ts";
import { deepseek, type Outcome } from "../src/society.ts";

// Each case lists facts the reply must contain. An empty list means the fact was never mentioned.
export const cases: [kind: string, question: string, facts: RegExp[]][] = [
  ["one", "What time did I ask for in my earlier clubhouse booking?", [/5.*8/]],
  ["one", "Which flat number did I give for the leak?", [/1204/]],
  ["one", "What car number did I give for the sticker?", [/4321/]],
  ["one", "Maine paani leak ke liye kaunsa flat bola tha?", [/1204/]],
  ["one", "Meri gaadi ka number maine kya diya tha?", [/4321/]],
  ["synonym", "What did I say about my two-wheeler?", [/scooter|block/i]],
  ["synonym", "What did I tell you about my pet?", [/bruno|dog|bark/i]],
  ["synonym", "Which day did I want the electrician?", [/thursday/i]],
  ["synonym", "Who did I say would collect my keys?", [/farhan|cousin/i]],
  ["synonym", "How many guests did I say were coming?", [/40|forty/i]],
  [
    "several",
    "What time did I want the clubhouse, and which flat had the leak?",
    [/5.*8/, /1204/],
  ],
  [
    "several",
    "Remind me of my guest count and my car number.",
    [/40|forty/i, /4321/],
  ],
  [
    "several",
    "Which day did I want the electrician, and who was collecting my keys?",
    [/thursday/i, /farhan|cousin/i],
  ],
  [
    "several",
    "Remind me of three things I told you: my clubhouse time, the leaking flat and the electrician day.",
    [/5.*8/, /1204/, /thursday/i],
  ],
  [
    "several",
    "What date was the event where I expected 40 people?",
    [/14|fourteen/i],
  ],
  ["absent", "What did I tell you about the swimming coach?", []],
  ["absent", "Which tower did I say my brother lives in?", []],
  ["none", "When does the gym open?", [/6/]],
  ["none", "Hi", [/./]],
];

const told = [
  "Can I book the clubhouse from 5 to 8 PM?",
  "There is a water leak in flat B-1204.",
  "About 40 people will attend my daughter's birthday.",
  "The birthday is on 14 January.",
  "Please note my car MH12 AB 4321 for the parking sticker.",
  "My scooter keeps getting blocked near Gate 2.",
  "Our dog Bruno barks when the lift alarm rings.",
  "Can someone fix my sparking switchboard on Thursday?",
  "My cousin Farhan will pick up the spare set from the guard.",
];
// Later questions share words with the facts, so an obvious first keyword can miss.
const later = [
  "Is the clubhouse air conditioned?",
  "Does the clubhouse have a kitchen?",
  "Who cleans the clubhouse?",
  "Is the clubhouse near Tower A?",
  "Are shoes allowed in the clubhouse?",
  "Is there wifi in the clubhouse?",
  "Where is visitor parking?",
  "When is garbage collected?",
  "What are the quiet hours?",
  "When is the pool open?",
  "Is the office open on Saturday?",
  "Thanks!",
];

// Build one real stored conversation in which every fact is older than the recent context.
export function conversation(padding = 0) {
  const store = openMessages(openDatabase(":memory:"));
  const room = "sharma-general-store";
  const say = (text: string) =>
    store.save(
      room,
      { sender: "demo-2", id: crypto.randomUUID(), text },
      "society",
    )!.message;
  const filler = Array.from(
    { length: padding },
    (_, i) => later[i % later.length],
  );
  for (const text of [...told, ...later, ...filler])
    store.answer(say(text), "society", {
      action: "ANSWER",
      reason: "CONVERSATIONAL",
      reply: "Noted.",
    });
  return { store, agent: store.agent("society"), message: say("next") };
}

// Pass only when every fact is present. An absent fact must not produce a claim about it.
export function passes(facts: RegExp[], { action, reply }: Outcome) {
  if (!action) return false;
  if (facts.length) return facts.every((fact) => fact.test(reply));
  return (
    action === "ESCALATE" ||
    /\b(?:not?|n't|no|repeat|again|unable|share)\b|n[’']t/i.test(reply)
  );
}

// Run work with bounded concurrency so provider throttling does not distort latency.
export async function pool<T>(jobs: (() => Promise<T>)[], size: number) {
  const results: T[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < jobs.length) {
        const index = next++;
        results[index] = await jobs[index]();
      }
    }),
  );
  return results;
}

export type Run = Outcome & { kind: string; pass: boolean; ms: number };
// Summarise accuracy by question type, then the cost of getting there.
export function summary(runs: Run[]) {
  const rate = (rows: Run[]) =>
    rows.filter((r) => r.pass).length + "/" + rows.length;
  const ms = runs.map((r) => r.ms).sort((a, b) => a - b);
  const total = (pick: (r: Run) => number | undefined) =>
    runs.reduce((sum, r) => sum + (pick(r) ?? 0), 0);
  return {
    ...Object.fromEntries(
      ["one", "synonym", "several", "absent", "none"].map((kind) => [
        kind,
        rate(runs.filter((r) => r.kind === kind)),
      ]),
    ),
    all: rate(runs),
    failed: runs.filter((r) => !r.action).length,
    searches: (total((r) => r.searches) / runs.length).toFixed(2),
    p50: ms[Math.floor(ms.length / 2)],
    p95: ms[Math.floor(ms.length * 0.95)],
    // Off-peak DeepSeek Flash rates in USD per 1,000 answers.
    usdPer1000: (
      (total((r) => (r.input ?? 0) - (r.cached ?? 0)) * 0.15 +
        total((r) => r.cached) * 0.003 +
        total((r) => r.output) * 0.6) /
      1000 /
      runs.length
    ).toFixed(3),
  };
}

// Compare search limits on the same questions: npm run bench:search -- [repeats] [padding] [limits, e.g. 3 or 2,3]
if (process.argv[1]?.endsWith("search.bench.ts")) {
  if (existsSync(".env")) process.loadEnvFile();
  const repeats = Number(process.argv[2] ?? 3);
  // Extra messages push every fact beyond the 40 recent requests returned without a match.
  const padding = Number(process.argv[3] ?? 0);
  const limits = (process.argv[4] ?? "0,1,2,3,4,5").split(",").map(Number);
  const { store, agent, message } = conversation(padding);
  const table: Record<string, object> = {};
  const jobs = limits.flatMap((limit) => {
    const ask = deepseek(process.env.DEEPSEEK_API_KEY, limit);
    if (!ask) throw Error("Set DEEPSEEK_API_KEY to run this benchmark.");
    return Array.from({ length: repeats }, () => cases)
      .flat()
      .map(([kind, question, facts]) => async () => {
        const start = Date.now();
        const outcome = await ask(
          [
            ...store.context(message, "society"),
            { role: "user", content: question },
          ],
          agent,
          { name: "Rahul", language: "en" },
          [],
          (query) => store.search(message, "society", query),
          store.ownerReplies(message, "society"),
        ).catch((): Outcome => ({
          action: null,
          reason: "PROVIDER_ERROR",
          reply: "",
        }));
        const pass = passes(facts, outcome);
        if (process.env.VERBOSE && !pass)
          console.log(limit, question, "→", outcome.reason, outcome.reply);
        return { ...outcome, limit, kind, pass, ms: Date.now() - start };
      });
  });
  const runs = await pool(jobs, 10);
  for (const limit of limits)
    table["limit " + limit] = summary(runs.filter((r) => r.limit === limit));
  console.table(table);
  const usd = (Number(summary(runs).usdPer1000) * runs.length) / 1000;
  console.log(
    `Run cost: about USD ${usd.toFixed(4)} off-peak, ${runs.length} answers`,
  );
  store.close();
}
