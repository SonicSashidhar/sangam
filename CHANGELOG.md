# Changelog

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
