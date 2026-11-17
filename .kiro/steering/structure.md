---
inclusion: always
---
# Structure
- /web: Vite app (index.html, src/machine, src/call, src/owner, src/settings, src/styles)
- /worker: Cloudflare Worker (src/index.ts, src/providers/*)
- /shared: types and the message schema used by both
- /tests: unit and property-based tests
- /.kiro: specs, steering, hooks (never gitignored)
- README.md: what it is, live URL, how to run, how Kiro was used
