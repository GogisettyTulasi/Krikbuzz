# Krikbuzz Live (simulated T20 match)

## Run
    cp .env.example .env && docker compose up -d
    cd server && npm install && set -a && . ../.env && set +a && npm start
    cd client && npm install && npm run dev

Tests: `cd server && npm test` (engine only).

## Status
See PROJECT_PROGRESS.md. Set JWT_SECRET, ADMIN_EMAIL and ADMIN_PASSWORD in .env. Run ONE server instance.

AI usage: code written with Claude.

## Tests (run inside server/)
- `npm test`: unit tests.
- `npm run test:integration`: real server, **in-memory stand-in** for Prisma. No database. If Prisma engines cannot download, install with `npm install --ignore-scripts`.
- `npm run test:postgres`: same tests on real PostgreSQL. Needs `npm install` (with scripts) and `DATABASE_URL` pointing to an **empty, disposable** database.

## Redis and two instances
    cp .env.example .env    # set passwords and secrets
    docker compose up -d
    cd server && npm install && set -a && . ../.env && set +a && npm start   # port 4000
    PORT=4001 node src/index.js                                              # second terminal, same env
    cd client && npm install && npm run dev
`npm run test:cluster` (in server/) needs `redis-server` on PATH and free ports 4601, 4602, 6398, 6399. It uses real Redis and two processes, with a Redis-backed stand-in instead of PostgreSQL.

## Production with Docker
    docker compose --profile app up -d --build     # after filling in .env; serves port 80
Use a URL-safe POSTGRES_PASSWORD. Installing the PWA needs HTTPS (or localhost), so put TLS in front of port 80.

## CI
`.github/workflows/ci.yml` expects this folder to be the repository root. It runs every test, including real PostgreSQL.

## HTTPS
Compose serves plain HTTP. In production, terminate TLS in front of it (hosting platform, load balancer or Caddy), forward WebSocket upgrades, and set `TRUST_PROXY=2` (TLS proxy plus Nginx) so rate limits see real client IPs. Set `WEB_PORT=127.0.0.1:8080` if the proxy runs on the same host. Signing in over plain HTTP exposes passwords.

## Database migrations and tests (current)
- Docker applies `server/prisma/migrations` at startup. **A database created earlier by `npm start` (`db push`) must be baselined once**, or the server container stops with error P3005:

      docker compose --profile app build server
      docker compose --profile app run --rm server npx prisma migrate resolve --applied 0_init

  Back up first. This only records the migration; it does not change your tables.
- `npm run test:postgres` needs `TEST_DATABASE_URL` naming an empty database containing "test".

## API (all under /api; match id is `demo`)
| Method and route | Auth | Body / result |
|---|---|---|
| GET /health | none | `{"status":"ok"}` |
| POST /auth/signup | none | `{email,password,name}` → `{token,user}` |
| POST /auth/login | none | `{email,password}` → `{token,user}` |
| GET /matches | none | `{matches:[{id,seq,score}]}` |
| GET /matches/demo/balls?since=0 | none | `{balls}` |
| GET /matches/demo/commentary | none | `{commentary}` |
| GET /matches/demo/summaries | none | `{summaries}` |
| GET /matches/demo/leaderboard | none | `{leaderboard}` |
| GET /matches/demo/chat | none | `{messages}` |
| POST /matches/demo/chat | user | `{text}` → 201, 422, 429, 503 |
| GET /matches/demo/predictions | user | own `{predictions}` |
| POST /matches/demo/predictions | user | `{innings,over,bucket}` → 201, 409 locked |
| POST /matches/demo/ask | none | `{question}` → `{answer}` |
| POST /matches/demo/simulate | admin | `{ball}` |

## Judge accounts
`npm run demo-users` in server/ (uses server/.env) prints new random passwords. See WALKTHROUGH.md.
