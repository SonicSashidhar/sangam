# Sangam · v0.3

A mobile chat room with mock phone sign-in and editable profiles for residents of Gulmohar Heights. Messages survive network interruptions and server restarts.

## Run locally

Use Node 22.14+ and npm. No credentials or external services are required.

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

## Society Sahayak demo plan

Priya is the society secretary and Rahul is a resident. The current build supports human chat. The planned multi-agent demo uses two separate participants in Gulmohar Heights.

- **Society Sahayak** (`@Society`) answers questions about clubhouse hours and asks Priya to approve reservations.
- **Maintenance Desk** (`@Maintenance`) explains repair procedures and routes requests for a technician to a human.

While Rahul waits for clubhouse approval, he can ask Maintenance Desk how to report a lift fault. Only the mentioned agent answers. Priya’s decision goes back to the original booking thread. A private clubhouse closure note should affect Society Sahayak alone.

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

Back up an existing v0.2 database before upgrading. On first launch the server links Priya and Rahul messages to the seeded accounts in a transaction. Use the backup if reverting to v0.2. The server creates `data/sangam.sqlite` on startup. It uses Node’s built-in SQLite API, which prints an experimental warning on Node 22.14. No database installation or migration command is required. Chat history and demo phone numbers are plain text on disk. The database and journal files are ignored by Git.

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

Sign-in lasts 30 days unless you log out. The API derives ownership from the session and rejects sender fields from the browser. Only saved messages persist. Refreshing clears drafts. The UI is English-only. No SMS, AI, private chats or approvals yet. v0.4 introduces rooms and membership checks.

See [decisions](docs/decisions.md) and [release notes](CHANGELOG.md). Codex assisted with stack comparison, implementation, tests and documentation.
