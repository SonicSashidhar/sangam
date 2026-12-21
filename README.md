# Sangam · v0.4

A mobile chat room with mock phone sign-in and editable profiles for residents of Gulmohar Heights. Messages survive network interruptions and server restarts.

## Run locally

Use Node 22.14+ and npm. Human chat needs no credentials. Live FAQ replies require a DeepSeek API key.

```sh
npm ci
npm run dev
```

Open [Sangam](http://127.0.0.1:3000) in a normal window and a separate incognito window. Tabs in one browser profile share a session. Use the fixed demo code **123456** within five minutes of entering a number.

| Demo user | Mobile number |
|---|---|
| Priya | 9000000001 |
| Rahul | 9000000002 |

Send a message in one window and reply from the other. Enter sends and Shift+Enter inserts a new line. Try a new test number such as 9000000033 to see registration. Choose **Profile** to change your display name or log out. Returning users skip profile setup.

**Local demo only.** No SMS is sent. Anyone with the demo code can access any registered number. Use synthetic numbers and avoid personal information. All users share one room and its full history.

The server binds to loopback. Use Chrome device emulation at 360 × 640 for mobile testing. Set PORT in the shell to change the port. The example env file documents the default.

## Society Sahayak

1. Create a local `.env` beside package.json if needed. Set `DEEPSEEK_API_KEY` there and restart the server. Keep the key private. The server reads the environment first and uses the file for missing variables.
2. Sign in as Rahul and tap **@Society** or type @ to select the agent. Send “@Society When is the pool open?” and then “@Society What about Monday?” Replies carry an AI label and link to the original question.
3. Ask about gym and clubhouse hours, visitor parking, garbage collection, quiet hours or the maintenance office. Booking requests should direct residents to Priya. This version cannot grant approval or send a request to her inbox.
4. Send a message without a mention. It should reach the room without calling DeepSeek.

The Anthropic TypeScript SDK calls DeepSeek’s Anthropic-compatible endpoint with model `deepseek-flash`. The model picks an answer from the English FAQ in `src/society.ts`. Only approved answer text reaches the room. An incorrect selection is still possible.

The provider receives the current question and up to five previous question/answer pairs from that resident and agent in this room. Do not include private details in questions. Other residents see the shared chat. Ordinary messages, credentials and profile fields are excluded from model context.

If the key is missing, a request fails or the model returns an invalid choice, the agent posts an unavailable message. Ask again after resolving the issue. Tests use isolated data and simulated provider responses.

## How delivery works

```mermaid
flowchart LR
  A[Priya] -->|POST /messages| S[Fastify]
  B[Rahul] -->|POST /messages| S
  S --> M[SQLite message history]
  S -->|GET /events · SSE| A
  S -->|GET /events · SSE| B
```

On first connection the stream sends the latest 30 messages. GET /messages?before=31 fetches the preceding page. On reconnect the browser sends Last-Event-ID so the server can replay missing messages. After a restart or more than 30 missed events, the stream resets with the latest 30 messages. Use Load earlier messages for older history. A retry uses the same sender and UUID as the original POST. Editing a failed send creates a new message, so use Retry when delivery is uncertain.

## Local storage

Back up the SQLite file before upgrading. Version 0.4 adds the seeded agent and migrates messages in a transaction. On first launch the server links Priya and Rahul messages to the seeded accounts in a transaction. Use the backup if reverting to v0.2. The server creates `data/sangam.sqlite` on startup. It uses Node’s built-in SQLite API, which prints an experimental warning on Node 22.14. No database installation or migration command is required. Chat history and demo phone numbers are plain text on disk. The database and journal files are ignored by Git.

To test persistence, send a message, stop the server with Ctrl+C, run `npm run dev` again and refresh both tabs. The same message should still be visible. Use one server per database.

To start an empty demo without deleting existing history, stop the server and choose a new unused filename in PowerShell.

```powershell
$env:SANGAM_DB = "data/fresh-demo.sqlite"
npm run dev
```

After stopping the demo, use `Remove-Item Env:SANGAM_DB` in the same shell to restore the default. Keep custom files under data and outside the production assets in dist. Tests use isolated databases.

## Verify

- `npm test` runs API, paging and stream replay tests.
- `npm run build` type-checks and builds production assets. Run `npm start` to serve them.
- After building, `npm run test:browser` runs Playwright against a temporary server on port 4173. Install Chrome or set BROWSER_CHANNEL to msedge for installed Edge. Tests capture screenshots under test-results.

## Limits and next step

Sign-in lasts 30 days unless you log out. The API derives ownership from the session and rejects sender fields from the browser. Only saved messages persist. Refreshing clears drafts. The UI is English-only. No real SMS, typing indicator, private chats or approvals yet. In-flight generations are lost if the process stops. The next milestone covers escalation decisions.

See [decisions](docs/decisions.md) and [release notes](CHANGELOG.md). Codex assisted with stack comparison, implementation, tests and documentation.
