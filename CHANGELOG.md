# Changelog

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
