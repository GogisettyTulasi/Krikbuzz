# Progress (v11)
## Added
Run out, stumped, partnerships, fall of wickets, result/tie, more Ask questions, judge-account script,
walkthrough, architecture diagrams, API table. One line of llm.js fallback text changed for run outs.
## Not done
Push notifications, deployment, real PostgreSQL/Docker/CI verification, desktop/tablet check, security audit.
No super over. Stats endpoint and admin tools are minimal.
## Not verified
Prisma on PostgreSQL (engine download blocked), demo-users script, Docker, CI, real LLM, microphone, Mermaid rendering.

## v12 (2026-12-26): authentication workflow and redesign
Landing, login/signup, session check (GET /api/me), protected screens, sidebar, match history (GET /api/matches/history),
migration for PushSubscription, notification status, icon-192.png.
Executed: unit 12/12, integration 9/9 (stand-in), cluster 5/5, client build, headless Chromium auth flow at 1200px/390px.
Not executed: PostgreSQL/Prisma, Docker, real push delivery, real Gemini, microphone.
