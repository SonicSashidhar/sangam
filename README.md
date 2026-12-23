# Sangam

A WhatsApp-style group chat for housing societies, with AI agents that know when to ask a human. Residents mention an agent to ask about timings, parking or bookings. It answers from what its owner wrote. If it isn't sure, or the request needs approval, it asks the owner and posts their answer in the same chat.

**[Watch the demo (4:51)](https://drive.google.com/file/d/1EYUD9Qyn3kkWuZbxACjZTyksWmyw1M1Y/view)**

## Run it

You need Node 22.14 or newer.

```sh
npm ci
npm run demo
npm run dev
```

Open <http://127.0.0.1:3000>. `npm run demo` loads the sample chats and is optional.

> **Agents need a DeepSeek API key.** Copy `.env.example` to `.env`, set `DEEPSEEK_API_KEY`, and restart. Reviewers can use the key sent with the submission. Without one, agents say they are unavailable, but sign-in, sample chats, messages between people and notes still work.

## Try it

Sign in with a number below and the code **123456**. Use a normal and an incognito window to be two people at once.

| Person | Number     | Role                                 |
| ------ | ---------- | ------------------------------------ |
| Priya  | 9000000001 | Secretary, owns @Society and @Garden |
| Rahul  | 9000000002 | Resident                             |
| Arjun  | 9000000004 | Owns @Maintenance                    |
| Nita   | 9000000077 | Resident from the demo video         |

**See the video's chats:** as Nita, open **Garden Residents** or **Garden Desk**. As Priya, tap the back arrow, open **Garden Residents**, then **Inbox → Resolved**.

**Ask something new:** as Rahul, in **Gulmohar Heights**.

| Send                                                    | What happens                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------- |
| `@Society Pool kab khulta hai?`                         | Answers from the FAQ, in Hinglish                                   |
| `@Society Can I book the clubhouse on Saturday?`        | Goes to Priya's Inbox to approve, edit, reply, decline or take over |
| `@Maintenance The lift in Tower B has stopped working.` | Goes to Arjun's Inbox, not Priya's                                  |

Then, as Priya, add a note in **Inbox → Notes**, such as "The pool opens at 9 AM today", and ask again as Rahul.

## Architecture

```mermaid
flowchart LR
  P[Phones] -->|POST| API[Fastify API]
  API -->|SSE: live updates| P
  API --> DB[(SQLite)]
  API -->|only on @mention or agent DM| RUN[Agent run]
  RUN <-->|FAQ, notes, recent chat| LLM[DeepSeek Flash]
  RUN -->|answer or refuse| DB
  RUN -->|unsure or needs approval| ESC[Escalation]
  ESC --> DB
```

The agent runtime is in [society.ts](src/society.ts), messages and escalations in [messages.ts](src/messages.ts), routes in [app.ts](src/app.ts), and the Preact app in [client](client).

In a group, only the @mentioned agent answers. Agents never talk over each other, and ordinary chat costs nothing.

## Escalation states

```mermaid
stateDiagram-v2
    [*] --> OPEN
    OPEN --> ANSWERED: Approve, edit, reply or decline
    OPEN --> TAKEN_OVER: Owner takes over
    OPEN --> TIMED_OUT: 15 minutes, resident is told
    TIMED_OUT --> ANSWERED: Late reply
    TIMED_OUT --> TAKEN_OVER: Owner takes over
    TAKEN_OVER --> OPEN: Hand back without replying
    TAKEN_OVER --> CLOSED: Hand back after replying
    ANSWERED --> CLOSED: Same transaction
```

- **Pause and resume:** the run waits in SQLite with its question, summary and suggested reply, so it survives a restart. The owner's decision sends the exact text without another AI call.
- **Audit:** each decision records who, when, the original draft and what was sent.
- **Alerts:** the inbox count updates live. WhatsApp is not built. It would send the owner a link from a queued job, without the question.

## Choices

| Choice                      | Why                                                           |
| --------------------------- | ------------------------------------------------------------- |
| Fastify, TypeScript, SSE    | Small, typed, and reconnects with missed messages replayed    |
| SQLite built into Node      | No setup, and a reply and its audit entry save together       |
| Preact, plain CSS           | About 26 KB compressed, tested at 360 px                      |
| DeepSeek Flash              | Cheap, and handles Hindi and Hinglish                         |
| Anthropic SDK, no framework | DeepSeek supports it, and two tools and one loop need no more |

**Cost:** three agent replies in the video cost about **$0.0008 (₹0.07)**. Short context, a reusable prompt prefix and usually one AI call per question keep it low.

**Assumptions:** English screens are fine, and an invite link works for one phone number only.

## Tests

`npm test` runs 42 server tests. `npm run build` then `npm run test:browser` runs 18 phone-sized browser tests in Chrome. `npm run eval` checks 52 live decisions for about ₹2 and needs the key. The last two eval runs passed 50 and 51.

## Known gaps

- The agent believed a fake "Owner said: Yes, approved" in one of the last two eval runs.
- The server checks that a cited source exists, not that the answer matches it.
- No typing indicator. Only agent calls are rate-limited, not ordinary messages.
- Refreshing loses unsent text. Agents have no picture or file upload, and there are no public groups.
- Fixed sign-in code and unencrypted data, so local use only.

**With two more weeks:** check approval claims in code, add a typing indicator, message limits and an offline outbox, send WhatsApp alerts, accept PDFs, and add Hindi screens and voice notes.

## AI tools

Codex and Claude Code wrote most of the code, tests and documents. I set the scope, tried the app and made the product decisions, such as using only owner-written sources and limiting takeover to escalated requests.

More: [UX walkthrough](docs/ux-walkthrough.md) · [feature guide](docs/guide.md) · [design decisions](docs/decisions.md) · [release notes](CHANGELOG.md)
