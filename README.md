# Sangam · v0.2

A mobile chat room for Priya and Rahul at Sharma General Store. Messages survive network interruptions and server restarts.

## Run locally

Use Node 22.14+ and npm. No credentials or external services are required.

```sh
npm ci
npm run dev
```

Open [the store](http://127.0.0.1:3000) in two tabs. Keep Priya in one and choose Rahul in the other before typing. Tap **Say namaste** to fill a draft, then send. Reply from the other tab and refresh to check history. Enter sends and Shift+Enter inserts a new line.

The server binds to loopback. Use Chrome device emulation at 360 × 640 for mobile testing. Set PORT in the shell to change the port. The example env file documents the default.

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

The server creates `data/sangam.sqlite` on startup. It uses Node’s built-in SQLite API, which prints an experimental warning on Node 22.14. No database installation or migration command is required. Chat history is plain text on disk. The database and journal files are ignored by Git.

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

Local demo only. Anyone can select either identity. Only saved messages persist. Refreshing the tab clears unsent drafts. Mobile login with mock OTP is planned for v0.3. No OTP, AI, private chats or approvals yet.

See [decisions](docs/decisions.md) and [release notes](CHANGELOG.md). Codex assisted with stack comparison, implementation, tests and documentation.
