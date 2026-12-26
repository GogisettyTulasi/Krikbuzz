# Architecture
## System and Redis fan-out
```mermaid
flowchart LR
  UI[React] -->|REST + WebSocket via Nginx| A[Instance A] & B[Instance B]
  A & B --> PG[(PostgreSQL)]
  A & B <-->|lock, pace, limits, pub/sub| R[(Redis)]
  A & B -->|optional| LLM[Gemini]
```
## Backend modules
```mermaid
flowchart TD
  index.js --> api.js & engine.js & cluster.js & summary.js & llm.js
  api.js --> rules.js & moderation.js & cluster.js
  moderation.js --> llm.js
```
## Delivery and persistence
```mermaid
sequenceDiagram
  Instance->>Redis: lock
  Instance->>PostgreSQL: read last ball and state
  Instance->>PostgreSQL: transaction (ball, prediction points)
  Instance->>Redis: publish
  Redis->>Clients: via every instance, in seq order
  Instance->>Redis: unlock
```
Reconnect: buffer live balls, send history after `since`, then the buffer; a socket never gets a seq twice. Heartbeat every 30 s.
## Commentary
```mermaid
flowchart LR
  Ball --> Q{under 3 in flight and key set?}
  Q -->|yes| AI[LLM, 2 tries] -->|text| S[store source=ai]
  Q -->|no| F[template, source=fallback]
  AI -->|failed| F
  S & F --> W[broadcast]
```
## Database
```mermaid
erDiagram
  User ||--o{ Prediction : makes
  MatchBall ||--o| AICommentary : "same seq (no FK)"
  ChatMessage }o..|| User : "userId (no FK)"
  InningsSummary { int cycle  int innings }
```
There are no separate match, team or player tables: teams are constants in engine.js and match state is stored as JSON with each ball.

## Limits
Redis down: deliveries pause and sign-in, chat posting and predictions return 503; reads work.
