# Krikbuzz Live 🏏

**A real-time simulated T20 cricket platform with live scores, ball-by-ball updates, AI-powered commentary and interactive match features.**

Krikbuzz Live brings the excitement of a live cricket match into an interactive web application. It combines real-time match simulation, WebSocket communication, AI-powered features and a modern user interface.

## ✨ Features

- **User Authentication:** Account registration, login and protected dashboard access.
- **Live Match Simulation:** Simulated T20 cricket matches with continuously updated scores.
- **Real-Time Updates:** WebSocket-powered ball-by-ball match feed.
- **Live Scorecards:** Match scores, batting and bowling statistics.
- **AI Commentary:** AI-generated match commentary with automatic fallback commentary.
- **Ask Match:** Ask questions about the ongoing match.
- **Predictions:** Interactive match prediction functionality.
- **Leaderboard:** Track match-related performance.
- **Live Chat:** Interact through match-based chat.
- **Match History:** Access previous match information and summaries.
- **Progressive Web App:** Offline support and installable application experience.
- **Docker Deployment:** Containerized application with PostgreSQL and Redis.

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, JavaScript |
| Backend | Node.js, Express.js |
| Database | PostgreSQL, Prisma ORM |
| Real-time communication | WebSockets |
| Caching and coordination | Redis |
| Authentication | JWT |
| AI integration | Gemini API |
| Deployment | Docker, Docker Compose |
| Testing | Node.js test runner, integration and cluster tests |

## 🏗️ Architecture

```mermaid
flowchart TD
    A[React Frontend] <-->|REST API| B[Express Backend]
    A <-->|WebSocket| B
    B --> C[PostgreSQL]
    B --> D[Redis]
    B --> E[Gemini API]
    B --> F[Web Push Notifications]
```

The frontend communicates with the backend through REST APIs and WebSockets. PostgreSQL stores persistent application data, while Redis supports real-time coordination and multi-instance functionality.

## 🚀 Getting Started

### Prerequisites

- Node.js and npm
- Docker Desktop
- Docker Compose
- Git

### 1. Clone the repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd krikbuzz
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Configure the required values in `.env`:

- `JWT_SECRET`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `POSTGRES_PASSWORD`
- `DATABASE_URL`
- `REDIS_URL`
- AI provider credentials, if using AI features
- VAPID keys, if using web push notifications

Never commit `.env` files or expose credentials in the repository.

### 3. Run with Docker Compose

For the application stack:

```bash
docker compose --profile app up -d --build
```

The production Compose configuration serves the application on port 80 by default. Check your configured `WEB_PORT` if you use a different port.

## 💻 Local Development

Start the infrastructure:

```bash
docker compose up -d
```

Install and start the backend:

```bash
cd server
npm install
```

Load environment variables and start the server:

```bash
set -a
. ../.env
set +a
npm start
```

Start the frontend in a separate terminal:

```bash
cd client
npm install
npm run dev
```

## 🧪 Testing

Run commands from the `server/` directory.

### Unit tests

```bash
npm test
```

Runs the engine-level unit tests.

### Integration tests

```bash
npm run test:integration
```

Tests the real server using an in-memory stand-in for Prisma. It does not require a database.

If Prisma engines cannot download during installation:

```bash
npm install --ignore-scripts
```

### PostgreSQL tests

```bash
npm run test:postgres
```

Runs integration tests against a real PostgreSQL database.

Requires Prisma installation scripts to have completed and `TEST_DATABASE_URL` to point to an empty, disposable test database.

### Cluster tests

```bash
npm run test:cluster
```

Tests Redis-backed coordination using two server processes.

Requirements:
- `redis-server` available on PATH.
- Free ports 4601, 4602, 6398 and 6399.

The cluster tests use a Redis-backed stand-in instead of PostgreSQL.

## ⚙️ Redis and Multiple Server Instances

To run two backend instances:

```bash
docker compose up -d
```

Start the first server on port 4000:

```bash
cd server
npm install
set -a
. ../.env
set +a
npm start
```

In another terminal, start the second server using the same environment:

```bash
cd server
PORT=4001 node src/index.js
```

Start the frontend separately:

```bash
cd client
npm install
npm run dev
```

Both server instances use the same Redis infrastructure.

## 🗄️ Database Migrations

Docker applies migrations from `server/prisma/migrations` during startup.

**Important:** An existing database previously created using `npm start` with `prisma db push` may require migration baselining before Docker startup. Otherwise, Prisma may report error `P3005`.

Back up the database first.

For the initial migration, the documented baseline procedure is:

```bash
docker compose --profile app build server
docker compose --profile app run --rm server npx prisma migrate resolve --applied 0_init
```

This records the migration as applied without modifying the existing tables.

Do not use this command blindly on a database that has not been checked. Confirm the existing schema matches the migration first.

## 🔌 API Endpoints

All endpoints are under `/api`.

The current simulated match ID is `demo`.

| Method | Endpoint | Authentication |
|---|---|---|
| GET | `/health` | Public |
| POST | `/auth/signup` | Public |
| POST | `/auth/login` | Public |
| GET | `/matches` | Public |
| GET | `/matches/demo/balls?since=0` | Public |
| GET | `/matches/demo/commentary` | Public |
| GET | `/matches/demo/summaries` | Public |
| GET | `/matches/demo/leaderboard` | Public |
| GET | `/matches/demo/chat` | Public |
| POST | `/matches/demo/chat` | User |
| GET | `/matches/demo/predictions` | User |
| POST | `/matches/demo/predictions` | User |
| POST | `/matches/demo/ask` | Public |
| POST | `/matches/demo/simulate` | Admin |

### Example request bodies

**Sign Up**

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
  "bucket": "6-9"
}
```

**Ask Match**

```json
{
  "question": "Who is currently batting?"
}
```

## 🔐 Judge Accounts

Generate demo users using:

```bash
cd server
npm run demo-users
```

This uses `server/.env` and prints newly generated random passwords.

Refer to `WALKTHROUGH.md` for additional instructions.

## 🌐 Production and HTTPS

The Docker Compose configuration serves plain HTTP by default.

For production deployment:

- Terminate TLS using a hosting platform, load balancer or reverse proxy such as Caddy.
- Forward WebSocket upgrade requests correctly.
- Configure `TRUST_PROXY=2` when running behind the TLS proxy and Nginx.
- Set `WEB_PORT=127.0.0.1:8080` if the reverse proxy runs on the same host.
- Use a URL-safe `POSTGRES_PASSWORD`.
- Use HTTPS for PWA installation and web push outside localhost.

Signing in over plain HTTP on a public network exposes credentials to interception. Always use HTTPS in production.

## 🔄 Continuous Integration

The GitHub Actions workflow is located at:

```text
.github/workflows/ci.yml
```

It expects this directory to be the repository root and runs the project's test suite, including real PostgreSQL tests.

## 📁 Project Structure

```text
krikbuzz/
├── client/                 # React frontend
├── server/                 # Express backend
│   ├── prisma/             # Prisma schema and migrations
│   ├── src/                # Backend application
│   └── test/               # Backend tests
├── .github/
│   └── workflows/          # CI configuration
├── docker-compose.yml
├── .env.example
├── PROJECT_PROGRESS.md
├── WALKTHROUGH.md
└── README.md
```

## 🤖 AI Acknowledgement

AI assistance was used during development. Code was written with **Claude**.

## 📌 Project Status

Refer to [`PROJECT_PROGRESS.md`](PROJECT_PROGRESS.md) for implementation progress and [`WALKTHROUGH.md`](WALKTHROUGH.md) for usage instructions.

---

**Krikbuzz Live — Every Ball. Every Moment. Live.**



