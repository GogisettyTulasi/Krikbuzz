# Krikbuzz Live 🏏

A real-time simulated T20 cricket platform with live scores, ball-by-ball updates, match commentary and interactive features.

Krikbuzz Live runs a simulated cricket match and streams each delivery to connected browsers. The application brings match data, predictions and fan interaction together in one place.

## Features

- **Accounts and access control:** Sign-up, login and protected user actions.
- **Live match simulation:** A continuously advancing simulated T20 match.
- **Live ball feed:** Sequenced ball-by-ball updates over WebSockets, with replay after reconnecting.
- **Scorecards:** Match scores and batting and bowling statistics.
- **Commentary:** AI-assisted commentary with a built-in fallback.
- **Ask Match:** Ask questions answered from the current match state.
- **Predictions and leaderboard:** Predict over outcomes and view points.
- **Match chat:** Send and receive match-related messages.
- **Match history and innings summaries:** Review completed match information.
- **Progressive Web App:** Installable client with offline support.
- **Web Push:** Optional wicket notifications when VAPID credentials are configured.

## Technology

| Area | Technologies |
|---|---|
| Frontend | React, Vite, JavaScript |
| Backend | Node.js, Express.js |
| Database | PostgreSQL, Prisma ORM |
| Real-time communication | WebSockets |
| Multi-instance coordination | Redis |
| Authentication | JWT |
| AI integration | OpenAI-compatible chat-completions API |
| Deployment | Docker, Docker Compose, Railway |
| Automated checks | Node.js test runner, integration tests, Redis cluster tests, PostgreSQL tests |

## Architecture

The browser loads the React application from Nginx. Nginx forwards REST API and WebSocket traffic to the Express backend. PostgreSQL stores match events, state and user data. Redis coordinates simulation pacing, locks, rate limits and event delivery when multiple backend instances are used.

The AI provider is optional and is configured with `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL`. Commentary uses a deterministic fallback when the provider is unavailable. Web Push requires VAPID settings.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the system diagrams, data model and design trade-offs.

## Getting started

### Prerequisites

- Git
- Node.js and npm (for local development)
- Docker Desktop and Docker Compose (for the containerized setup)

### 1. Clone the repository

```bash
git clone https://github.com/GogisettyTulasi/Krikbuzz.git
cd Krikbuzz
```

### 2. Configure environment variables

Create a local environment file from the example:

```bash
cp .env.example .env
```

Replace the example secrets and passwords with values for your environment. Keep `.env` private; only the placeholder `.env.example` belongs in Git.

### 3. Start the application with Docker Compose

```bash
docker compose --profile app up -d --build
```

The web service is exposed on port 80 by default. Set `WEB_PORT` in `.env` to use another host port.

To stop the containers:

```bash
docker compose --profile app down
```

Add `-v` only if you intentionally want to remove the PostgreSQL data volume.

## Local development

Start PostgreSQL and Redis:

```bash
docker compose up -d db redis
```

Install backend dependencies:

```bash
cd server
npm install
```

The backend start script reads `server/.env`. Copy the root environment file into the server directory before starting it:

```bash
cp ../.env .env
npm start
```

Keep both environment files out of Git. The root `.env` is used by Docker Compose; `server/.env` is read by the backend start script.

In a separate terminal, install and start the frontend:

```bash
cd client
npm install
npm run dev
```

The Vite development server uses the client configuration for local API access. The containerized setup uses Nginx to proxy API and WebSocket traffic.

## Tests

Run backend test commands from the `server/` directory.

### Unit tests

```bash
npm test
```

Runs the engine-level unit tests.

### API integration tests

```bash
npm run test:integration
```

Exercises the API using an in-memory Prisma stand-in and does not require a running database.

### PostgreSQL tests

```bash
npm run test:postgres
```

Runs integration tests against PostgreSQL. Set `TEST_DATABASE_URL` to an empty, disposable test database before running it.

### Redis cluster tests

```bash
npm run test:cluster
```

Exercises Redis-backed coordination with two server processes. It requires `redis-server` on PATH and free ports 4601, 4602, 6398 and 6399. The cluster tests use a Redis-backed stand-in rather than PostgreSQL.

## API

All HTTP endpoints are prefixed with `/api`. The current simulated match ID is `demo`.

| Method | Endpoint | Access |
|---|---|---|
| GET | `/health` | Public |
| POST | `/auth/signup` | Public |
| POST | `/auth/login` | Public |
| GET | `/me` | Signed-in user |
| GET | `/matches` | Public |
| GET | `/matches/history` | Public |
| GET | `/matches/:id/balls?since=0` | Public |
| GET | `/matches/:id/commentary` | Public |
| GET | `/matches/:id/summaries` | Public |
| GET | `/matches/:id/leaderboard` | Public |
| GET | `/matches/:id/chat` | Public |
| POST | `/matches/:id/chat` | Signed-in user |
| GET | `/matches/:id/predictions` | Signed-in user |
| POST | `/matches/:id/predictions` | Signed-in user |
| POST | `/matches/:id/ask` | Public |
| POST | `/matches/:id/simulate` | Admin |
| GET | `/push/public-key` | Public |
| POST | `/push/subscribe` | Signed-in user |
| DELETE | `/push/subscribe` | Signed-in user |

The WebSocket endpoint is `/ws`. Connect with the match ID and last received sequence, for example:

```text
/ws?matchId=demo&since=0
```

### Example request bodies

**Sign up**

```json
{
  "email": "user@example.com",
  "password": "your-password",
  "name": "Example User"
}
```

**Login**

```json
{
  "email": "user@example.com",
  "password": "your-password"
}
```

**Send a chat message**

```json
{
  "text": "What a fantastic shot!"
}
```

**Submit a prediction**

```json
{
  "innings": 1,
  "over": 5,
  "bucket": "6-10"
}
```

**Ask Match**

```json
{
  "question": "Who is currently batting?"
}
```

## Demo accounts

To generate demo users, run this command from the `server/` directory:

```bash
npm run demo-users
```

The script reads `server/.env` and prints the generated account credentials. Keep those credentials private and share them only through the appropriate submission channel if requested.

## Continuous integration

The GitHub Actions workflow is `.github/workflows/ci.yml`. It runs backend unit and integration tests, Redis cluster tests, PostgreSQL tests, a Prisma migration check, a frontend build and a Docker/Nginx smoke test.

## Project structure

```text
Krikbuzz/
├── client/                 # React frontend and Nginx configuration
├── server/                 # Express API and match engine
│   ├── prisma/             # Prisma schema and migrations
│   ├── src/                # Backend modules
│   └── test/               # Unit and integration tests
├── .github/
│   └── workflows/          # CI workflow
├── .env.example            # Safe environment template
├── .gitignore
├── ARCHITECTURE.md
├── docker-compose.yml
└── README.md
```

## AI assistance

AI tools were used as development aids during implementation. The application also includes optional AI-assisted match commentary and match-question responses; the match state and scoring are handled by the application logic.

---

*Krikbuzz Live — Every Ball. Every Moment. Live.*
