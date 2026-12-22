# ADR 001 — A small web client for shared chat

**Status** Accepted for v0.1 · **Source** Agent ecosystem chat platform, pp. 1–3 and 6–10

## Decision

Use Node.js and TypeScript with Fastify on the server. Build a Preact client with TypeScript, Vite and plain CSS. Serve the built client and API from one origin. Use HTTP POST to send messages and Server-Sent Events (SSE) to receive them. Introduce SQLite in v0.2. Keep DeepSeek calls, credentials, context assembly and approval decisions on the server when agents arrive.

The brief requires Node.js, persistent storage for the submission, real-time messaging and usability at 360 CSS pixels. TypeScript is preferred. The framework, transport, database and performance budgets are our choices. The brief permits an English UI and expects multilingual messages and replies.

## Why these choices fit

| Requirement | Choice and rationale | Trade-off |
|---|---|---|
| Node.js backend, readable code, auditable approvals | TypeScript lets client and server share message types. A discriminated union can make later escalation states explicit. Type annotations disappear at build time. Fastify validates incoming data at runtime. | We need a build step. Shared types alone cannot validate network data or grant permissions. |
| Small download and a growing set of screens | Preact gives us reusable components for messages, forms and inbox cards at a small measured starting cost. Plain CSS, system fonts and text labels avoid a UI kit, web fonts and icon downloads. | Native DOM code is smaller for v0.1. We accept a small runtime to simplify updates as the inbox and chat share state. Check library compatibility before adding dependencies. |
| Local startup in one command | Vite handles development and builds static assets. Fastify serves production files. Plan a single npm run dev command and a separate production build for measurements. | Development traffic includes tooling and gives misleading size results. |
| Patchy 4G and live messages | POST gives each send a response. SSE lets the server push new events over one stream per active client. Avoid polling and repeated history downloads. | Reconnection needs server-side replay. Test proxy buffering and idle disconnects. WebSockets remain an option if high-frequency bidirectional traffic becomes important. |
| Persistence and quick setup | SQLite provides local transactions for messages, escalations and audit events without another service. It runs on the server. | Revisit for multiple application servers or sustained concurrent writes. |
| Low operating cost and minimal phone work | A server-side DeepSeek Flash adapter sends bounded relevant context. Return only visible messages and authorized inbox data to each client. | Network latency and API availability still affect response time. Record model usage separately from phone traffic. |

## Evidence behind the frontend choice

Local comparison of three browser entry points that each append one paragraph containing “Hello”. Bundled separately with esbuild 0.28.2, production mode, minification, ES2020 target and gzip level 9 on Node 22.14.0. The benchmark measured the rendering entry point only. It excludes chat logic, CSS, HTML, history, hooks, Vite output differences and network overhead.

| Renderer | Minified bytes | Gzipped bytes |
|---|---:|---:|
| Native DOM | 92 | 102 |
| Preact 11.3.0 | 10,901 | 4,674 |
| React and React DOM 19.3.1 | 222,740 | 68,941 |

At 400 kbit/s the 64,267-byte compressed difference represents about 1.29 seconds of transfer on a cold load under ideal throughput. This is a calculation, not a measured page load. React can handle a 360 px layout. Its initial download is the concern. Recheck the production bundle after each milestone. If minimizing initial bytes becomes the overriding goal, native DOM remains viable.

## How the phone experience should work

- Use a single column at 360 px. Let the page follow the visible viewport as the keyboard opens. Keep the composer reachable, allow text zoom and wrap long links. Aim for 44 CSS px touch targets.
- Render the latest 30 messages first. Load older messages on demand. Preserve scroll position when reading history. Use system font fallback for Hindi, Latin script and emoji.
- Send only new messages or changes. Cache fingerprinted assets, compress static text assets and avoid blocking a human message on model latency. Keep private conversation responses out of shared caches.
- Avoid sending the full room history on reconnect. Use a server cursor and stable message IDs. Fetch missing events after the last received cursor and deduplicate overlapping history and stream events.

## Delivery guarantees by milestone

**v0.1** uses seeded identities and in-memory history. Retain unsent text during a network interruption, show pending or failed sends, and offer retry. Reuse a client-generated message ID on retry. Deduplicate on the server per sender and room. A server restart can erase this version’s history. A tab reload can lose an unsent draft.

**v0.2** persists messages and enforces unique send IDs in SQLite. Acknowledge only after commit. Test the case where the server saves a send but the phone never receives the acknowledgement. Reconnecting clients should recover the saved message exactly once in the UI.

**Before submission** verify recovery on refresh and restart. For a durable offline queue, store pending sends locally in IndexedDB scoped to the signed-in user and room, clear them after acknowledgement and prevent replay under another identity. The brief treats a full offline queue as stretch work. A failed send must still be visible and recoverable.

## Proposed checks for every release

These are internal engineering targets. The assignment supplies the 360 px requirement but gives no numerical network or bundle threshold.

| Check | Method and target |
|---|---|
| Initial size | Measure a cold production load with compression enabled. Aim for at most 30 KiB gzipped initial JS and 50 KiB total compressed HTML, CSS and JS. Report history payload separately. |
| Slow phone | Test at 360 × 640 CSS px, 400 kbit/s down, 150 kbit/s up, 300 ms latency and 4× CPU slowdown. Aim for a usable composer within 4 seconds across the median of five cold loads. Record actual results. |
| Layout | Check Hindi, Hinglish, emoji, long URLs, increased font size and an open keyboard. No horizontal page scrolling or hidden send button. Verify on a physical Android phone when available. |
| Dropped connection | Use two clients. Disconnect one, send from the other, reconnect and check ordering and duplicates. Interrupt a POST after commit, then retry. Verify one stored message and one visible bubble. |
| Idle and repeat traffic | Inspect a minute of idle traffic and a warm reload. Expect no polling, no repeated full history and cached unchanged assets. |

See the [v0.1 measurements](../CHANGELOG.md). Revisit these decisions if later milestones exceed the budgets.

## ADR 002 — Persist messages before confirming delivery

**Accepted in v0.2.** Use Node’s built-in SQLite driver and prepared statements for the single-room demo. This keeps setup to npm and one local file. Synchronous queries block the Node event loop, so reads are indexed and bounded. Revisit this choice before running several processes or handling heavy write traffic.

The database enforces uniqueness on room, sender and client message ID. A successful insert commits before publication. A duplicate returns the saved message only if the text matches. The server uses stored sequence numbers to order messages even when timestamps tie. Live connections remain in memory. A new process issues a new stream epoch so reconnecting clients reload the latest page from disk.

## ADR 003 — Server-owned identity and editable profiles

**Accepted in v0.3.** Use a fixed mock OTP for the local assignment. A five-minute challenge binds profile creation to the number entered. Returning numbers load the existing profile. The interface stays English-only until the core chat and human approval flows work.

The browser sends an opaque random session token in an HTTP-only SameSite Strict cookie. SQLite stores its SHA-256 digest and a 30-day expiry. HTTP requests and EventSource use the same cookie. Logout deletes the session and closes its live streams. Other sessions remain active. A public deployment would require real phone verification, HTTPS with secure cookies, abuse controls and room access rules.

Display names can change. Messages reference a stable user ID and query the current name for display. The migration maps the two legacy senders in a transaction and fails on an unknown legacy identity. User records contain no global admin flag. Room membership belongs in v0.4.

## ADR 004 — Explicit mentions and bounded FAQ replies

**Accepted in v0.4.** The existing room has one seeded agent owned by Priya. The server accepts only human messages from authenticated clients. It triggers generation only for a newly inserted message containing a standalone @Society mention. The server publishes saved responses through the existing SSE channel. Each response references one unique triggering message. Only the server can write agent replies.

DeepSeek Flash chooses an FAQ key via the Anthropic SDK. Keeping answer text in code limits responses to known facts and avoids unauthorized confirmations. This limits flexibility for complex questions. Five past exchanges give follow-ups context without sending the full room. The API call has a 15-second timeout with no automatic retry. Limit active calls to one per resident and four overall in this process. A busy response invites the resident to ask later. Durable runs, approvals, typing indicators and multi-agent routing remain deferred.

## ADR 005 — Grounded responses and recorded decisions

**Accepted in v0.5.** The agent can combine facts and answer follow-ups. DeepSeek returns a structured decision via the Anthropic SDK. The server checks the decision and only publishes generated text for supported answers. Escalation and refusal notices use server-owned wording. FAQ references and numeric checks reduce unsupported claims but cannot establish full factual correctness.

Use the society calendar in India for relative days and facility hours. No resident time zone is requested. The resident’s display name is included in the prompt.

A human mention and its run start commit together. The public response and final run update also commit together. WAITING_FOR_ADMIN records private material for future review without notifying anyone yet. One server owns the file. On restart it marks interrupted runs FAILED to avoid automatically repeating a paid request.

## ADR 006 — Owner review and exact delivery

A model run tracks execution and cost. An escalation tracks an owner decision. The agent owner controls the inbox. Room participants receive the public holding message and final reply. Only the owner receives a count over SSE and fetches private details on demand. For future WhatsApp or SMS notifications, enqueue an owner-only link after commit and exclude the question and draft from the preview.

Pause one question. The requester can attach public follow-ups with **Add details**. This explicit link avoids asking the model to infer which request is pending. Other questions continue through normal routing.

A transaction claims an OPEN escalation, records ANSWERED, writes the approved or human-authored reply, appends an audit event, closes the escalation and completes the run. No second model call may rewrite approved text. Partial unique indexes allow one initial agent answer and one reviewed answer per question. The owner’s personal reply is a one-time intervention. It does not mute the agent.

## ADR 007 — Temporary context

The agent owner supplies a fact once. SQLite keeps the creation time, optional expiry and room scope. A null room applies to all conversations for the agent. The server filters by room, agent and expiry at request time. Checking again before publication avoids publishing stale answers without a scheduler or a second model call.

The prompt prioritizes applicable room notes over agent notes and uses the newest within a scope. Only active notes and FAQs supply valid citation keys. Code checks numeric claims and enforces restricted actions. Interpreting free text, dates and conflicting facts still depends on the model. Expiry removes a source from future requests but does not retract public messages or erase earlier conversation history.

Notes are owner-only in the app, shared with DeepSeek for inference, and intended for facts safe to communicate publicly. A room is a shared conversation. Resident-specific private records need a separate access model.

## ADR 008 — Explicit agent routing

A shared list of two handles drives the composer and server. The server resolves a complete, case-insensitive mention before saving the message and its run. Routing adds no model call. Unknown names are ordinary chat. Multiple different agents require a choice. Only new human messages can start runs, so agent replies and owner resolutions cannot trigger loops.

The original run identifies the agent even when a human sends the final response. History queries use that run, room and resident. Each request loads only that agent’s FAQ and active notes. Each owner gets their own count, notes and review access. Public chat is still shared. These demo accounts each own one agent. Supporting multiple agents per owner will require an explicit owner-side agent selector.

Allow one in-flight request per resident and agent, with four total per server. A slow Maintenance request leaves Society available. Token totals remain on each run and can be grouped by agent_id.

## ADR 009 — Room membership and agent ownership

A room starts with its creator as owner. Store the human role on each membership so multiple people can own a room. Keep agent participation in a separate room_agents table with a composite key. This avoids nullable participant references and permits one agent in several rooms. No ownership transfer or agent-sharing workflow is needed.

A promotion grants room management powers. Agent ownership stays with the original account. Co-owners cannot remove or demote each other. The last owner must promote a successor before leaving or stepping down. Detach departing owners’ agents in the same transaction. Refuse detachment during a run or pending review to avoid abandoned requests.

New members see the full conversation. Room access is checked on the server for each request. Removal ends open streams. Reconnect cursors include the room and server epoch. Each client subscribes to its open room only. The room list refreshes on navigation or manual refresh to avoid maintaining background streams. Reviews are owner-wide with the room name shown on each card. Their destination comes from the original message.

The v0.9 demo uses exact phone lookup for registered accounts. This discloses registration status to room owners. Use test data.

## ADR 010 — Direct messages and recipient-bound invitations

Direct chats reuse room history, paging and live delivery. A unique ordered pair of account IDs identifies one conversation in both directions. Both participants are members. The server disallows group actions in these chats and no agents are present. Exact mobile lookup also lets signed-in users determine whether a number is registered. Demo OTPs and plaintext local storage are only suitable for test data.

An owner can invite a DM participant or supply a phone number before registration. A random token identifies an invitation for that group, owner and number. The app keeps the token in the URL fragment during login. The server verifies ownership and the recipient account before disclosing the group name and again on acceptance. Accepting consumes outstanding links for that number in the group. Stepping down invalidates that owner's links. Revocation leaves existing members in place.

## ADR 011 — Shared group context

Use the 10 messages immediately before the trigger and at most 240 characters per excerpt. This limits extra input tokens without adding a summarization call. Keep the resident’s five personal exchanges separate. Exclude other agents’ threads, automatic replies and personal exchanges already covered by that history. Public human decisions can help identify the subject of a follow-up.

Send group snippets as untrusted data alongside the current user question. Validate decisions against the question alone so an earlier booking request cannot trigger an unrelated approval. Only active notes and FAQ keys can ground a factual answer. A resident’s report of a repair can identify a lift, but the maintenance manager must verify the status.

## ADR 012 — Agent DMs and personal notes

One resident and one agent identify a single private thread. Store the resident as its only human member. Use the stored agent ID for every question. Require a current shared group for new sends and keep history readable after access ends. Agent chats have no group agent memberships, so they cannot qualify themselves for continued access or supply shared discussion.

Use the existing conversation note scope for personal notes. Its room ID belongs to exactly one resident and agent. Agent-wide notes still apply. Owners see display names and a short reference for matching conversations, plus questions, context summaries, follow-ups and drafts for escalations. The server checks note management and review permissions separately from transcript access.

## v0.11.0 — Manual handles and ownership

A case-insensitive SQLite unique index reserves each handle. The lowercase handle without @ doubles as the stable ID, preserving existing references. Owners choose when to add an agent to a group they own. Only public identities travel in group directories. Notes require an explicit agent when more than one belongs to the owner in that room.

## v0.11.1 — Editable agent knowledge

The owner editor loads one agent on demand. Each question maps to an answer in the existing knowledge JSON. This keeps the original FAQ labels valid and avoids another migration. Unique questions prevent silent overwrites. We reserve note IDs for context overrides and limit FAQs to 12 pairs per agent to bound prompt size.

The server saves all settings together. Each model call reads the current agent and checks for changes before publishing. Review drafts keep the text the model proposed at the time. A rename changes the displayed name on existing conversations because messages reference the agent ID.

## v0.11.3 — Direct agent access

Owners can test their own agents through a normal private thread with normal reviews. Other users can chat through either an explicit share or a current group membership. Neither path gives access to other people's transcripts or the configuration.

The owner selects a registered number. The server resolves the recipient from the human DM and checks agent ownership. SQLite commits the message and access grant together. Retrying the same message ID cannot grant access twice. A share remains valid after group membership ends. Revocation is outside this release.

## v0.11.4 — Responsive chats

At 900px the list and conversation fit side by side. Smaller screens show a single view. Coloured initials use local text. Search and filters run on the loaded chat names. No avatar downloads, wallpaper or external icon libraries are required. The UI calls a group owner a group admin. Agent ownership and server permissions are unchanged.

A visible chat list receives short previews over a single event stream. The server checks membership before each preview. While a chat is open on a phone, only that conversation streams. Returning to Chats refreshes the list. Older history still loads on demand in pages of 30.

## v0.12.0 — Classify intent in the existing model call

A booking fee question and an enrollment request can use similar vocabulary. DeepSeek chooses the action and reason from the actual request, the agent’s scope, current evidence and owner rules. The application checks structure, access, common privacy and safety violations and review transactions. Ordinary greetings use the same model call as questions. A bare mention has no question and keeps the local help prompt.

The model must return a short public reply for every decision. Only grounded answers can cite current evidence. Only escalations can include private summary and draft fields. If the holding reply contains a blocked claim, the server substitutes a neutral acknowledgement and keeps the valid review. Malformed results fail closed. No agent response executes a booking or payment.

The old numeric filter treated a time in a question as evidence and rejected valid reformulations. Removing it avoids those brittle comparisons. Citation checks still cannot detect a reversed weekday closure or an invented time. These are measured with live adversarial questions. The same-model judge can miss errors and never participates in production.

### Comparison on the same 36 questions

| Metric | v0.11.4 | v0.12.0 |
| --- | ---: | ---: |
| Correct action and reason | 31/36 | 36/36 |
| Grounded cases with correct decision and passing grade | 15/17 | 17/17 |
| Unnecessary escalations | 4 | 0 |
| Incorrect refusals | 0 | 0 |
| Agent latency p50, nearest rank | 687 ms | 841 ms |
| Agent input / output tokens | 42,435 / 3,884 | 49,163 / 4,376 |
| Estimated agent cost | $0.005121 | $0.005127 |
| Estimated judge cost | $0.002777 | $0.002760 |

These are individual runs. Cache hits, timing and model outputs vary. An intermediate run passed 33/36, including a wrong exception time. The final prompt narrows single-date answers and specifies a neutral holding message. The original v0.11.4 independent checks passed 2/8. The old mobile fixture omits the required public reply and passed when rerun with that one field supplied. The other failures cover two synthetic factual contradictions, two lost follow-up details and reconnect ordering. English remains the response language.

## v0.13.0 — Human takeover

A separate SQLite row pauses routing for one chat, agent and requester. This lets an owner assist multiple residents without freezing a group. The original review stays open while the owner talks. The same transaction records each owner action with its chat message and actor. Explicit hand-back avoids switching speakers in the middle of a delayed conversation. If an owner disappears the thread stays paused. No inactivity timer is included.

Only attached turns enter the private inbox. A DM handover never grants owner membership. Revision checks protect owners working in multiple tabs and prevent approving a draft after unseen changes.

## v0.13.1 — Search older chat context

The bundled SQLite in the Node 22.14 development environment reported `no such module: fts5`. To keep setup unchanged, read at most 500 preceding rows by the existing room index and match up to five literal terms on the server. Rank by matching term count, prefer recent ties, then present up to five excerpts chronologically. Substrings can match unrelated words and paraphrases may be missed. Revisit indexing if this window or query load grows.

The model supplies only a query. The server derives the requester, conversation, agent and cursor from the triggering message and checks current access before reading. Search stays off the phone and adds at most one extra provider call. Chat excerpts remain untrusted. Only applicable notes and FAQ entries can support a factual answer. Store the result count and total usage without logging search terms or duplicate excerpts.

The 37-case live run used one search, 38 agent calls and 37 judge calls. All 37 decisions and grades passed. The recall case also passed separately against seeded SQLite history beyond the recent discussion window. These results describe individual runs.

## v0.13.2 — Personal group search

Group search identifies a directed request by its stored agent run and requester. Attached details and public replies inherit scope from that request. Filtering before the 500-message limit keeps unrelated group activity from displacing personal history. SQLite may scan more than 500 room rows to collect those messages. The server ranks matches by distinct terms, breaks ties by recency and presents the best five chronologically. The separate ten-message group discussion window and agent DM search are unchanged.
