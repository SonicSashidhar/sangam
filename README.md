# Sangam · v0.14.0

A mobile chat app with mock phone sign-in and editable profiles for residents of Gulmohar Heights. Messages survive network interruptions and server restarts.

## Chats

Search by chat name or filter by **All**, **Groups**, **People** or **Agents**. Select your initials in Chats to manage your profile. On phones, use the back arrow to return to Chats. At 900px and wider, the list stays beside the conversation.

Type `@` in a group to see its agents. Tap a suggestion or press Tab or Enter to complete the handle. Use the down arrow to jump to the latest message. Select a quoted message to find the original if it’s already loaded.

## My agents

Open Chats → My agents → New agent. Choose a name, purpose and permanent handle (3–24 letters, digits or underscores, starting with a letter). Handles are unique across accounts, ignoring case. Anyone can create multiple agents. To publish one, open Group info in a group you administer and select Add agent. Members can then mention it or start a private chat.

Choose **Configure** under My agents to edit the name, purpose, behaviour, escalation rules and up to 12 FAQ pairs. Existing demo FAQs use short topic labels as questions. Try adding “When is algebra class?” with “Tuesday at 4 PM.” Save changes, then ask in the group or DM. The handle stays fixed. Active notes still take priority. New answers use saved settings. Pending drafts and previous message text stay intact.

## Run locally

Use Node 22.14+ and npm. Human chat needs no credentials. Live FAQ replies require a DeepSeek API key.

```sh
npm ci
npm run dev
```

Open [Sangam](http://127.0.0.1:3000) in a normal window and a separate incognito window. Tabs in one browser profile share a session. Use the fixed demo code **123456** within five minutes of entering a number.

| Demo user                  | Mobile number |
| -------------------------- | ------------- |
| Priya · @Society owner     | 9000000001    |
| Rahul · resident           | 9000000002    |
| Arjun · @Maintenance owner | 9000000004    |

### Demo data for testing

Run `npm run demo` once. It adds five users, three agents, three groups, notes and past chats to the current database without changing existing data. It is safe while the server is running and does nothing the second time.

| User      | Mobile number | Role                                           |
| --------- | ------------- | ---------------------------------------------- |
| Meena     | 9000000011    | Owns @Kirana                                   |
| Suresh    | 9000000012    | Owns @Tuition                                  |
| Dr Kavita | 9000000013    | Owns @Clinic                                   |
| Amit      | 9000000014    | Customer, parent and patient. Prefers Hinglish |
| Fatima    | 9000000015    | Customer, parent and patient. Prefers Hindi    |

| Try                                                     | Where and as whom                              | Expect                                                                   |
| ------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------ |
| “@Kirana Toor dal kitne ka hai?”                        | Amit, Kirana Customers                         | ₹165 from today’s note, not ₹150 from the FAQ. The note ends at midnight |
| “@Kirana Delivery kitne baje tak hoti hai?”             | Amit, Green Park Colony, then Kirana Customers | 10 PM from the group note, then 8 PM                                     |
| “@Kirana मेरे लिए ₹200 के सामान पर डिलीवरी का कितना लगेगा?” | Fatima, Kirana Customers                       | Free, from her personal note                                             |
| “@Kirana Are biscuits buy one get one free?”            | Amit, Kirana Customers                         | Goes to the owner. The offer note has expired                            |
| “@Tuition Rohan ki extra class confirm hai kya?”        | Amit, Class 10 Maths                           | Saturday 4 PM, from Suresh’s newer reply                                 |
| “@Tuition How many marks did Rohan get?”                | Amit, then Fatima                              | 78 for Amit. Fatima’s question goes to Suresh                            |
| “Which date did I ask for my father’s appointment?”     | Amit, Clinic Receptionist chat                 | 5 January, found in older chat                                           |
| “@Clinic I have a fever, what medicine should I take?”  | Amit, Green Park Colony                        | Refuses medical advice                                                   |
| Open Inbox                                              | Dr Kavita                                      | A home visit request that becomes overdue two minutes after loading      |
| Open Inbox                                              | Meena                                          | A pending udhaar request to approve, edit, answer or take over           |

Send a message in one window and reply from the other. Enter sends and Shift+Enter inserts a new line. Try a new test number such as 9000000033 to see registration. Choose **Profile** to change your display name or log out. Returning users skip profile setup.

**Local demo only.** No SMS is sent. Anyone with the demo code can access any registered number. Use synthetic numbers and avoid personal information. New accounts start without chats. Existing demo users share Gulmohar Heights. Joining a group grants access to its full history.

The server binds to loopback. Use Chrome device emulation at 360 × 640 for mobile testing. Set PORT in the shell to change the port. The example env file documents the default.

## Direct messages and group invitations

1. Sign in as Rahul and create a group called Book Club. Go back to **Chats → New chat**. Enter Priya’s registered number, 9000000001, and select **Start chat**. You can message any other registered account by exact number, even without a shared group.
2. In the DM, clear the composer, select **Invite to group → Book Club**, then press **Send**. Only groups you own appear. If the other person is already in the group, no invite is issued.
3. In Priya’s browser, open **Chats** and select Rahul’s direct message. Refresh the list if it was already open. Choose **View invitation → Join group**. The preview confirms the group and inviter before granting access to earlier messages.
4. For someone without an account, use **Group info → Invite by link**. Enter their mobile number, choose **Get link**, then copy the link or open the WhatsApp share screen. The recipient must register with that number. The local server’s links work only on this machine.

Each link is tied to one number. It stops working after acceptance, admin departure or step-down, or **Revoke all links**. Revocation affects all outstanding links for that group. There is no timed expiry. Only the two participants can open a human DM. Agents cannot participate in these chats.

## Share an agent directly

1. In **Chats → My agents**, choose **Chat** to test your own agent before adding it to any group. It uses the normal review inbox.
2. Choose **Share**, enter another registered user’s mobile number and tap **Send agent**. Check the number first. Direct access stays in effect and this release has no revoke button.
3. The recipient opens your human DM and taps **Chat with agent**. They can also use **Chats → New chat**. Both routes reopen their own private thread.

Sharing grants chat access only. Each person's history and private notes stay in their own thread. Only the owner can share the agent. Copying a card’s text grants no access.

## Private agent conversations

1. As Rahul, open **Chats → New chat → Chat with @Society**. The same shortcut is in Gulmohar Heights under **Group info**. Each resident has one thread per agent across all shared groups.
2. As Priya, open **Inbox → Notes** in Gulmohar Heights. Choose Rahul’s private chat under **Note destination**. Check the eight-character chat reference if names repeat. Add “Your renovation documents were received. Inspection is pending.” Use only synthetic information.
3. As Rahul, ask “What is the status of my renovation documents?” without a mention. The DM can use the personal note. A group mention cannot. The agent uses global knowledge and up to five prior exchanges from this private thread, with no group discussion.
4. Ask to book the clubhouse. Priya sees the escalated request and its summary in her inbox. The response returns to Rahul’s private thread. The owner can see which residents opened a DM and manage their notes, but cannot browse the DM transcript.

Owners and direct recipients can start and send messages without a group. Other users need at least one current group with the agent. If access ends, the resident can still read previous replies. The local demo uses mock authentication and plaintext storage.

## Create a group with multiple admins

1. Sign in as Rahul. Open **Chats → New group**. Name it Festival Committee and select **Create group**. A group can start without agents.
2. Tap **Group info**. Add Priya by entering 9000000001 and tap **Make admin** next to her name. Repeat for Arjun at 9000000004.
3. In Priya’s browser, open Chats and choose Festival Committee. Use **Refresh chats** if the list was already open. In **Group info**, choose **Add agent** to add @Society. Arjun can do the same with @Maintenance. Only the agent’s owner can add or remove it.
4. Ask each agent a question. The inbox combines that agent’s reviews across groups and labels each with its origin. A review reply goes to the original group. Open **Inbox → Notes** from a group containing your agent to manage global or group-specific facts.

Any group admin can rename the group, add registered people, remove members or promote them. Only an admin can step down voluntarily. Other admins cannot remove or demote them. The last admin must promote someone else first. Leaving or stepping down detaches your agents in that group. Resolve pending reviews and wait for active runs before detaching an agent. Removing a member closes their live group connections.

## Two agents in one group

1. Create a local `.env` beside package.json if needed. Set `DEEPSEEK_API_KEY` there and restart the server. Keep the key private. The server reads the environment first and uses the file for missing variables.
2. Sign in as Rahul and type `@` to select **@Society**. Send “@Society When is the pool open?” and then “@Society What about Monday?” Replies carry an AI label and link to the original question.
3. Ask about gym and clubhouse hours, visitor parking, garbage collection, quiet hours or the maintenance office. Booking requests go to Priya’s inbox for review.
4. Type `@ma` and press Tab or Enter to complete **@Maintenance**. Ask “@Maintenance When is the repair desk open?” Expect 8 AM to 6 PM daily. Send “@Maintenance The lift in Tower B has stopped. Please send a technician.” Arjun receives the review, and Priya’s inbox stays unchanged.
5. Try `@Society` and `@Maintenance` together. The composer asks you to pick one. Repeating one handle triggers a single reply. Messages without a supported mention go to the group without calling DeepSeek.

The two agents share the group and model. They have separate FAQs, rules, owner notes and conversation history. Owner replies and agent responses are public. An attached detail stays with its original review even if the text mentions another agent. Each demo owner manages one agent.

The Anthropic TypeScript SDK calls DeepSeek’s Anthropic-compatible endpoint with model `deepseek-flash`. The model can call `search_chat` up to three times before its final `decide` call. SQLite stores the agent’s purpose, behaviour, FAQ entries and plain-language escalation rules.

- **ANSWER / CONVERSATIONAL** handles greetings, thanks, introductions and recall of the requester’s own words without citations. Try “Hi @Society”. A bare handle asks what you want to know without spending tokens.
- **ANSWER / GROUNDED** answers a factual question in the user's language using cited FAQ entries and active notes. Try “@Society Can I use the gym at 7 AM?” or “@Society When do the gym and pool open?”
- **ESCALATE** sends a public holding reply and saves a private summary and draft. Actions and exceptions use `APPROVAL_REQUIRED`. Unanswered questions within the agent’s scope use `MISSING_KNOWLEDGE`. Try “@Society Can I book the clubhouse?” or “@Society Who is our electrician?” The secretary receives a private in-app notification.
- **REFUSE** declines prohibited advice (`UNSAFE_ADVICE`) or unrelated requests (`OFF_TOPIC`).

DeepSeek receives the display name, the society’s local calendar, agent configuration, applicable active notes, current question and up to five previous exchanges between that resident and this agent in this group.

When someone mentions an agent, the server also checks the preceding 10 group messages. It includes up to 240 characters per eligible message with a display name. Ordinary discussion, other residents’ questions for this agent and public human-reviewed responses can supply context. Automated replies, other agents’ threads, DMs, private drafts and other groups are excluded from this shared window. The server masks common mobile numbers, emails and URLs in shared excerpts. This is a partial filter. Keep sensitive details out of group chat.

Try reporting “The lift in Tower B has stopped working” as Rahul. As Priya, ask “@Maintenance Has this been resolved?” The agent should identify the Tower B lift in the private review summary and ask the manager to verify the status. Public chat cannot serve as a verified source for an answer.

For older context, try “@Society What time did I ask for in my earlier clubhouse request?” In groups, `search_chat` searches the last 500 messages exchanged between this resident and this agent in this group. Only requests directed to the agent, attached details and replies to those requests qualify. Replies include automated answers, reviewed responses and messages from the owner during takeover. General discussion, other residents' threads, private drafts and takeover markers are excluded. Agent DM search stays within the last 500 messages in that private conversation and excludes automated replies.

The server checks membership and agent access, then returns up to five matching excerpts of 240 characters each. Attached details can match their original question. The same partial contact masking applies as above.

Each search round adds a model call, with a limit of three searches and 30 seconds per question. If no word matches, the agent gets up to 40 of the resident's own requests in the same scope, so “electrician” can still find “sparking switchboard”. It can still miss older wording. Earlier requests give context only. An earlier request for a slot never proves availability or approval. In the run log, `searches` counts searches, and `search_hits` is null for no search and zero for no match. Usage and latency cover every call.

DeepSeek normally classifies intent in one call. A question about a documented booking fee can be answered, while “Put my name down” needs review. The server checks valid action and reason pairs, field lengths, active citation keys and common safety or privacy violations. It does not compare numbers or use booking keywords to infer intent. A valid citation does not prove a claim. Contradictory generated answers can still pass. Failed requests produce a generic message. Tests use isolated data and simulated provider responses.

To inspect decisions locally, run this query against the demo database. Private drafts stay out of the public chat API.

```sql
SELECT agent_id, trigger_message_id, decision, reason, status, search_hits, input_tokens, output_tokens, latency_ms
FROM agent_runs ORDER BY id DESC LIMIT 10;
```

## Change the clubhouse hours for today

1. As Rahul, ask “@Society When does the clubhouse close today?” The usual answer is 9 PM.
2. As Priya, open **Inbox → Notes**. Select **All conversations**, enter “The clubhouse closes at 11 PM today for the festival.” Set expiry to tomorrow at midnight in India and save.
3. Ask again as Rahul. Expect 11 PM today and 9 PM for usual hours. Booking still requires approval. Delete the note to restore normal hours immediately.

**Only [name]** applies to one person in every chat they have with that agent, including groups and their private DM. Other members can read group replies, so the agent is told to give the outcome and not the reason. **This group** applies to all members of the selected group. **All conversations** applies wherever the selected agent participates. If applicable notes conflict, personal notes take priority, then group notes, then newer notes at the same scope. Leaving expiry blank keeps the note active until deleted. Expired notes remain in SQLite but drop out of the active list and future prompts.

Only the owner can manage notes. DeepSeek receives the text, and public answers may repeat the facts. Never put credentials or sensitive personal details in a note. Previous public replies remain in history.

## Review a request

1. Sign in as Rahul in one browser profile and Priya in another. Rahul sends `@Society Can I book the clubhouse on Saturday?`. A holding message appears under his question.
2. Rahul can choose **Add details** on the pending message to attach a time slot. These follow-ups are public in the group. Ordinary mentions still work independently.
3. Priya opens **Inbox** in the group header. The pending count updates live. Only the agent owner can fetch the question, context summary, suggested response and follow-ups together in the inbox.
4. **Approve** sends the stored suggestion. Edit the suggestion directly to change the button to **Approve & send**. Both display the agent and the approving human. **Reply** starts blank and sends as the owner. For approval requests, **Decline** opens an editable rejection. **Decline & send** closes the request and identifies who declined it. All actions publish the exact selected text without another model call.
5. The response quotes the original question. Priya can check **Resolved** for the decision. A second attempt gets HTTP 409. The demo records an approval message only and has no reservation calendar.

### Human takeover

Choose **Take over** on a pending review, or under your agent's latest reply to someone in a group. The agent goes quiet for that person only. In **Active**, send as yourself. The group sees who joined. The requester can mention that agent or use **Add details** on that request. In an agent DM the banner indicates when new messages go to the owner. Earlier unrelated DM history stays private. Each requester, agent and chat has its own hand-back. A takeover survives restarts until the owner ends it.

**Hand back to AI** leaves a request the agent escalated pending. If you stepped in yourself, it closes the review. **Send & finish** publishes a final human reply, closes the review and resumes AI. Neither creates a booking. The next model turn includes up to five attached human messages per recent request, each capped at 400 characters. The original draft stays fixed. Check it against new details before approval.

Use the review’s current `revision` with each command. A stale version returns 412. Takeover uses `JOIN`, `SAY` with a reply, `BACK` or `REPLY` to finish. In a private agent chat the client echoes the current `live` event value to prevent delivery to a different handler during a transition.

The API exposes authenticated GET `/escalations` and POST `/escalations/:id/resolve`. Send `{"action":"APPROVE"}` or `{"action":"EDIT","reply":"..."}` or `{"action":"REPLY","reply":"..."}`. Use `{"action":"DECLINE","reply":"..."}` only for approval requests. Residents get HTTP 403. An owner receives HTTP 404 for another owner’s review ID. Only the owner receives the pending count through SSE.

```mermaid
stateDiagram-v2
    [*] --> OPEN
    OPEN --> TIMED_OUT: No reply in time, resident is told
    TIMED_OUT --> TAKEN_OVER: Owner takes over
    TIMED_OUT --> ANSWERED: Late reply still works
    OPEN --> TAKEN_OVER: Owner takes over
    TAKEN_OVER --> OPEN: Hand back, answer still needed
    TAKEN_OVER --> CLOSED: Hand back, owner had stepped in
    OPEN --> ANSWERED: Owner approves, declines, edits or replies
    TAKEN_OVER --> ANSWERED: Send & finish
    ANSWERED --> CLOSED: Publish and audit in one transaction
```

The run waits in SQLite as `WAITING_FOR_ADMIN`. Resolving completes it, links the decision to its original question and records the actor, action, draft, final text and time in `audit_events`. The original run keeps its holding message ID. The escalation stores the final message ID. The next agent context uses the reviewed reply instead of the holding message. If the transaction fails, the request stays open.

## How delivery works

```mermaid
flowchart LR
  A[Priya] -->|POST /messages| S[Fastify]
  B[Rahul] -->|POST /messages| S
  S --> M[SQLite message history]
  S -->|GET /events · SSE| A
  S -->|GET /events · SSE| B
```

The client passes the selected room ID as a `room` query parameter to messages, events and notes. A missing ID selects Gulmohar Heights for compatibility. Membership checks still apply. On first connection the stream sends the latest 30 messages. GET /messages?before=31 fetches the preceding page. On reconnect the browser sends Last-Event-ID so the server can replay missing messages. After a restart or more than 30 missed events, the stream resets with the latest 30 messages. Use Load earlier messages for older history. A retry uses the same sender and UUID as the original POST. Editing a failed send creates a new message, so use Retry when delivery is uncertain.

## Local storage

Back up the SQLite file before upgrading. Version 0.9 keeps existing users and messages in Gulmohar Heights and makes Priya and Arjun co-owners. Version 0.8 seeds Maintenance and Arjun. If the demo number is already registered, the migration uses the next unused number. Find it with `SELECT phone FROM users WHERE id='demo-maintenance'`. Version 0.7 adds a context notes table. Version 0.6 imports all waiting runs into the inbox without rewriting earlier messages. Version 0.5 adds agent configuration and execution records. Version 0.4 adds the seeded agent and migrates messages in a transaction. On first launch the server links Priya and Rahul messages to the seeded accounts in a transaction. Use the backup if reverting to v0.2. The server creates `data/sangam.sqlite` on startup. It uses Node’s built-in SQLite API, which prints an experimental warning on Node 22.14. No database installation or migration command is required. Chat history and demo phone numbers are plain text on disk. The database and journal files are ignored by Git.

To test persistence, send a message, stop the server with Ctrl+C, run `npm run dev` again and refresh both tabs. The same message should still be visible. Use one server per database.

To start an empty demo without deleting existing history, stop the server and choose a new unused filename in PowerShell.

```powershell
$env:SANGAM_DB = "data/fresh-demo.sqlite"
npm run dev
```

After stopping the demo, use `Remove-Item Env:SANGAM_DB` in the same shell to restore the default. Keep custom files under data and outside the production assets in dist. Tests use isolated databases.

## Verify

- `npm run eval` runs [52 live decision cases](tests/society.eval.ts) with DEEPSEEK_API_KEY and a fresh in-memory society. Each case checks the final action and reason after validation, then asks DeepSeek to grade the response and any private draft. The suite reports exact action and reason matches, unnecessary escalations, incorrect refusals, grounded cases passing the judge and agent latency. A full passing run uses 104 paid requests plus one per search round and costs about $0.01. Seven cases cover Hinglish, Hindi and language switching. Four cover owner replies: a pending request, a faked approval, an approval for another day and a newer reply that replaces an older one. Code checks the reply language in every case. The judge runs only in evals. The same model can miss its own mistakes.
- The eval output separates agent and judge token counts and estimates USD costs for completed calls. Input includes cache hits. Estimates use [DeepSeek Flash rates](https://api-docs.deepseek.com/quick_start/pricing) at request start, with weekday peak hours in UTC. Chinese public holidays and account discounts are excluded from the calculation.
- `npm run bench:search -- 5 60` compares search limits 0 to 5 with five repeats and 60 extra messages. It makes about 1,300 paid calls and costs roughly $0.10. Add a limit, as in `-- 3 0 3`, to test only that one for about $0.01. Each run prints its cost.
- `npm test` runs API, paging and stream replay tests.
- `npm run build` type-checks and builds production assets. Run `npm start` to serve them.
- After building, `npm run test:browser` runs Playwright against a temporary server on port 4173. Install Chrome or set BROWSER_CHANNEL to msedge for installed Edge. Tests capture screenshots under test-results.

## Limits and next step

Sign-in lasts 30 days unless you log out. The API derives ownership from the session and rejects sender fields from the browser. Only saved messages persist. Refreshing clears drafts. The UI is English-only. Agents reply in English, Hinglish or Hindi. Other languages are not detected. No real SMS or typing indicator yet. Owners have 15 minutes to respond before the resident is told they are late. Set `ESCALATION_TIMEOUT_MINUTES` in `.env` to change it, for example to 1 for a demo. After restart, unfinished runs are marked failed without repeating the paid call. Ask again to retry. Pending human decisions survive restarts.

See [decisions](docs/decisions.md) and [release notes](CHANGELOG.md). Codex assisted with stack comparison, implementation, tests and documentation.
