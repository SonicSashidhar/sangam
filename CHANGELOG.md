# Changelog

## v0.15.0 — Clearer existing screens

- One header and tab style on every screen. Approve comes first on review cards.
- Requests say who they are waiting for: the owner, or you.
- Agent settings keep Save in reach and ask before discarding edits. Notes are compact, and editable boxes no longer look disabled.
- Group info shows people first. The hint about what agents can read appears while mentioning one, and now says so accurately.
- **Take over** appears only on requests the agent escalated, no longer on ordinary replies.
- **Reply** replaces **Add details** and shows the quoted message, like other chat apps.
- The takeover card is a short chat with one reply box. **Hand back to AI** closes the request if the owner replied and otherwise leaves it pending. **Send & finish** is gone.
- A line above the suggested reply says when the resident added details later. It replaces the approval checkbox.
- Summaries for owners are one or two sentences and use real dates.
- `npm run demo` also loads the chats from the demo video.
- The README covers setup, design, cost and known gaps. Everyday tasks are in the [feature guide](docs/guide.md).
- The [UX walkthrough](docs/ux-walkthrough.md) follows the demo video. The guide and design decisions are much shorter.

## v0.14.0 — Repeated search, personal notes and takeover states

- The agent can search older chat up to three times per question. When no word matches, it reads the resident's own recent requests to find synonyms. `npm run bench:search` compares limits.
- Owners can add a note for one person that applies in every chat they have with that agent. In groups the agent is told to state the outcome and keep the reason private.
- Owners can take over from any of their agent's latest replies in a group, not just from a pending review.
- Takeover is now an escalation state, `TAKEN_OVER`. Every takeover and hand-back is audited and shown in the inbox.
- Shortened the fixed system prompt from 626 to 408 words. Decision and recall scores match the old prompt.
- An escalation that also cites an FAQ is kept instead of being discarded as invalid.
- Agents reply in English, Hinglish or Hindi to match the latest message. People can choose a preferred language in their profile, used when a message is too short to tell.
- Agents can cite replies the owner wrote or approved, so they can answer questions about a request's status. Word filters on questions and replies are gone: they rejected correct answers such as "not confirmed yet".
- Escalations time out after 15 minutes by default. The resident gets one holding message, the inbox marks the request overdue, and the owner can still answer. Deadlines survive restarts.
- A newer owner reply replaces an older one. Medical refusals that cite an FAQ are no longer discarded.
- `npm run demo` adds five users and three agents with notes and past chats.
- The database upgrades to version 19 on first start. Earlier releases cannot open it afterwards.

## v0.13.2 — Personal group search

- Limited group search to the last 500 messages in the requester's exchanges with the addressed agent, including automated and owner replies. The five best matches are returned in chronological order.

## v0.13.1 — Agent chat search

- Added optional keyword search in the current conversation. A single search returns up to five masked excerpts, with speaker roles and linked request text.
- Recorded hit counts and combined model usage per run. Added a live recall eval and tests for scope, redaction and repeated tool calls.

## v0.13.0 — Human takeover

- Owners can take over several reviews independently, chat from Active and hand each one back. Chat markers and owner messages persist through restarts.
- Attached details and owner messages follow the request into the next model turn. New details invalidate stale approvals.

## v0.12.0 — Agent decisions

- Added conversational answers for greetings and thanks. DeepSeek distinguishes questions about fees or payment methods from requests to take action.
- Validate all six decision pairs, including a public reply for every decision, citations for factual answers and private review fields for escalations.
- Expanded live evals from 24 to 36 and added a regression test for [greeting escalation](https://github.com/SonicSashidhar/sangam/issues/1).

## v0.11.4 — Chats and groups

- Added a searchable chat list with live previews, filters, initials and hover and selection highlights. Desktop keeps the list next to the conversation.
- Updated group admin labels, simplified the composer and moved profile access to Chats. Type @ to see agent suggestions.
- Added compact chat bubbles, day dividers, clickable quotes and a jump to the latest message.
- Production HTML, JavaScript and CSS total 23.81 KB gzipped. Median cold load to text entry was 2.24 seconds at 360px across five runs with 300 ms latency, 50 KB/s download and 4× CPU throttling.

## v0.11.3 — Direct agent sharing

- Chat with your own agent before publishing it to a group.
- Share an agent by registered mobile number. Recipients can start a private thread from the DM card or New DM.
- Added tests for owner-only sharing, duplicate delivery, independent histories and private review replies at 360px.

## v0.11.1 — Configure agents

- Owners can edit name, purpose, behaviour and review rules, and add, change or remove FAQ pairs.
- Refresh group and private chat names after a rename. Discard responses generated against stale settings.
- Added mobile editor coverage and three live class schedule cases.

## v0.11.0 — Create agents

- Create private agents with permanent manual handles. Group mentions, suggestions and DMs use the room’s agents.
- Select the correct agent when writing notes for multiple agents in one room.

## v0.10.2 — Private agent conversations

- Open a private agent chat from New DM or Room info. No mention is required.
- Owners can add expiring notes for a resident’s private thread and handle escalations without access to the full transcript.
- Added API, mobile and live model checks for private replies and separation from group context.

## v0.10.1 — Shared group context

- Agents can interpret follow-up questions using recent public discussion in the current room. The composer explains this to participants.
- Added live evaluations for a cross-resident lift status question and a misleading instruction about gym hours.

## v0.10 — Direct messages and owner invitations

- Start or reopen a two-person conversation by registered mobile number. Group settings and agent calls are disabled in DMs.
- Invite someone from a DM or generate a link for their number in Room info. Copy it or open the WhatsApp share screen.
- Preview a group after sign-in and join as a member. Enforce ownership, recipient checks and revocation on the server.

## v0.9 — Rooms and co-owners

- Create, rename and switch rooms. Add registered members by mobile number and promote them to co-owners.
- Owners manage their own agents. Stepping down or leaving removes those agents from that room. At least one owner must remain.
- Scope chat, reconnects, mentions, notes and conversation history by room. Label reviews by room and publish decisions in the original thread.
- Preserve Gulmohar Heights and all existing messages. New accounts start with an empty room list.

## v0.8 — Two agents in one room

- Mention @Society for facilities or @Maintenance for repairs. Autocomplete works with tap, Tab and Enter. Choose one agent per message.
- Arjun handles maintenance reviews and notes separately from Priya. Each agent has its own facts, conversation history and usage records.
- Added API and mobile tests for routing, review permissions and context isolation, plus three live Maintenance evals.

## v0.7 — Private context notes

- Owners can add, list and delete @Society notes from Inbox → Notes. Choose all conversations or this room and an optional expiry in IST.
- Active notes can override regular hours. Booking and safety rules still apply. A change during generation triggers a retry notice.
- Added six live evals covering festival hours, normal hours, tomorrow, room precedence, expiry and attempted note disclosure.

## v0.6.4 — Evaluation costs

- Report input, cached input, output, total tokens and estimated USD costs per case and across the suite, split by agent and judge.

## v0.6.3 — Live decision evals

- Added two FAQ answers, three escalations and two refusals covering all five decision reasons. Run them separately from offline tests with `npm run eval`.

## v0.6.2 — Inline review edits

- Edit the suggested reply directly. Approve changes to Approve & send for edits, which retain the EDIT audit action.
- Reply opens a blank personal response. Canceling a reply or decline restores any unsent suggestion edits.

## v0.6.1 — Decline an approval request

- Owners can edit the prefilled decline message or cancel before sending. Sending closes the request and records DECLINE in the audit history. The chat and resolved inbox identify who declined it.
- The UI and API exclude missing-information requests from this action.

## v0.6 — Human review

- Added an owner-only inbox, live pending count, resident follow-ups and resolved history. Owners can approve the draft, edit it or reply under their own name.
- Added persistent escalations and decision auditing. Only one resolution per question can commit. Existing pending runs are imported at startup during migration.
- Verified the local migration preserved all 24 messages, accounts, sessions and runs and imported one open request. The live DeepSeek check used a separate in-memory database.
- Twelve Node tests and eight Chrome tests cover approval, conflicts, private drafts, session checks and mobile interaction. Production assets total 13.65 kB gzipped. Median cold load to text entry was 1.761 seconds in throttled Chrome at 360 px.
- Follow-ups require **Add details**. There is no booking management, takeover or timeout. Mock OTP remains for local demonstration only.

## v0.5 — Agent decisions

- Replaced FAQ selection with generated answers, pending human review and safe refusals. Agent settings and FAQ entries now live in SQLite.
- Added resident display name and the society calendar to the prompt. No resident time zone is collected.
- Stored decision reasons, private escalation drafts, token counts when available, latency and execution state. The Admin Inbox is deferred to v0.6.
- Verified 18 original messages, users and sessions survived migration. All 11 Node and 6 Chrome tests passed. Isolated live DeepSeek checks covered facility hours, follow-ups, missing knowledge, bookings and refusal. No UI changes. Compressed frontend assets remain 11.73 kB. Median simulated cold load was 1.735 seconds.

## v0.4 — Society Sahayak

- Switched the demo to Gulmohar Heights for the Society Sahayak scenario. Existing accounts and messages are unchanged. Multiple agents remain planned for a later release.
- Added a mention shortcut, autocomplete and labelled AI replies linked to the question. SQLite preserves replies and prevents duplicate answers.
- DeepSeek Flash selects an English answer through the Anthropic TypeScript SDK. Only explicit @Society mentions invoke it. Previous turns are scoped to the resident.
- Preserved six existing local messages, users and sessions through the migration. Nine Node tests and six Chrome tests passed, including simulated SDK responses and the missing-key path. Live API quality remains unverified.
- The production build estimates 9.67 kB compressed JS and 11.73 kB total assets. Median throttled cold navigation to text entry was 1.738 seconds at 360 px. No typing indicator in this release.

## v0.3 — Phone sign-in and profiles

- Replaced the identity selector with a fixed demo OTP and a one-time display name setup. Users can edit their names and log out. Mobile numbers are read-only.
- Added persistent 30-day sessions, authenticated history and live streams. The server supplies sender IDs. A rename updates earlier messages without changing ownership.
- Migrated existing Priya and Rahul history to stable IDs. Checks against a local v0.2 backup matched all five records and found no broken foreign keys.

### Verification

Six Node tests and five Chrome tests passed. Checks included invalid phone and OTP handling, sender rejection, logout across tabs, independent logins, returning profiles, and delivery after a server restart. At 360 × 640 the median cold load to authenticated text entry was 1.735 seconds over five throttled runs. Vite estimated 9.60 kB gzipped JS and 11.51 kB total compressed assets. Physical Android testing remains open.

### Limitations

Mock code only, no mobile ownership check. All accounts can access the shared demo room. Language preferences are deferred. Next up is room membership in v0.4.

## v0.2 — Persistent messages

- Added automatic SQLite setup, persistent message order and timestamps, and 30-message history pages. A server restart restores the latest page.
- Retrying an accepted message with the same room, sender and ID returns its original record without broadcasting again. Reusing that key with different text returns HTTP 409.
- Kept the v0.1 screens and message format. Local chat files stay outside Git.

### Verification

Four Node tests and three Chrome tests passed. After reopening a file with 32 messages, the latest 30 and preceding two matched the original records exactly. A 360 × 640 two-tab test dropped a successful POST response, stopped the server process and retried after restart. Both tabs recovered without duplicates.

Vite estimated 8.27 kB gzipped JavaScript and 9.84 kB total compressed frontend assets. Median cold navigation to text entry was 1.304 seconds across five throttled Chrome runs using the v0.1 profile. Physical Android testing remains open.

### Limitations

The room and identities are still seeded. The server saves accepted messages only. Drafts and unconfirmed retries do not survive closing the tab. Next up is mobile login with a mock OTP.

## v0.1 — Two-user live chat

- Added Priya and Rahul as selectable identities in Sharma General Store.
- Added real-time messages, sender names, local timestamps, date separators, older history and a greeting shortcut.
- Added stream reconnection, missed-message replay, visible failed sends and manual retry with duplicate protection.
- Added a 360 px layout, plain CSS and an inline storefront illustration.

### Verification

A clean npm install from the lockfile passed the build, three Node tests and two Playwright tests. The 360 × 640 Chrome test used two browser sessions, a Hindi message, an emoji, a long unbroken string, a refresh, offline send and a lost HTTP response after server acceptance. Retrying produced one copy.

Vite estimated 8.27 kB gzipped JS, 1.24 kB CSS and 0.34 kB HTML, 9.85 kB total excluding history and network overhead. Cold navigation through filling the composer took 1,246, 1,239, 1,237, 1,215 and 1,219 ms, median 1,237 ms. Local Chrome emulated 400 kbit/s down, 150 kbit/s up, 300 ms latency and 4× CPU slowdown. Physical Android performance and keyboard behaviour remain unverified.

### Limitations

One shared room, simulated identities, in-memory history and manual retry. The next milestone adds SQLite so acknowledged messages survive a restart.
