# AgentGroups · v0.1

A mobile chat room for Priya and Rahul at Sharma General Store. This first version tests live conversation and recovery from network interruptions before adding agents.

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
  S --> M[In-memory history]
  S -->|GET /events · SSE| A
  S -->|GET /events · SSE| B
```

On first connection the stream sends the latest 30 messages. GET /messages?before=31 fetches the preceding page. On reconnect the browser sends Last-Event-ID so the server can replay missing messages. A new server session resets the stream with a snapshot. A retry uses the same sender and UUID as the original POST. Editing a failed send creates a new message, so use Retry when delivery is uncertain.

## Verify

- `npm test` runs API, paging and stream replay tests.
- `npm run build` type-checks and builds production assets. Run `npm start` to serve them.
- After building, `npm run test:browser` runs Playwright against a temporary server on port 4173. Install Chrome or set BROWSER_CHANNEL to msedge for installed Edge. Tests capture screenshots under test-results.

## Limits and next step

Local demo only. Anyone can select either identity. Refresh retains server history, but unsent drafts live in the tab and a server restart loses all messages. History and retry keys grow in memory. SQLite persistence is planned for v0.2. No OTP, AI, private chats or approvals yet.

See [decisions](docs/decisions.md) and [release notes](CHANGELOG.md). Codex assisted with stack comparison, implementation, tests and documentation.
