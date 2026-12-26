# 20-minute walkthrough
Before: start db, redis, server, client; `npm run demo-users` in server/; log in as judge-fan in one window and judge-admin in another. Rehearse every step once.

| Min | Do | Say |
|---|---|---|
| 0-2 | Home page | Simulated T20, every ball persisted then broadcast |
| 2-3 | Sign up, log out, log in | bcrypt, JWT, server-side roles |
| 3-6 | Live tab; admin bowls one delivery | State inside a lock, sequence numbers |
| 6-8 | Commentary tab; point at the AI and Auto labels | Model gets ball facts only; fallback on failure |
| 8-9 | Restart server with LLM_API_KEY empty | Match continues with Auto commentary. Restore the key |
| 9-11 | Scorecard: fall of wickets, maidens, result | Derived from the delivery stream |
| 11-13 | Predict next over, leaderboard | Locked once the over starts; 10 / 3 / 0 |
| 13-14 | Chat, then an abusive message | Rate limit and moderation (422) |
| 14-15 | Ask "current score?", then voice | Backend computes facts; model may only reword |
| 15-16 | DevTools offline, then online | Replay with `since`, no duplicates |
| 16-18 | Second instance: `PORT=4001 node --env-file=.env src/index.js` | Redis lock and pub/sub |
| 18-20 | ARCHITECTURE.md, test output, limitations | What is and is not verified |

Backup without internet or Gemini: everything above works with Auto commentary. Voice recognition may need internet, so type the question.
