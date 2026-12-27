# Architecture

Krikbuzz Live is a full-stack application built around a React client, an Express API and a simulated T20 match engine.

## System overview

```mermaid
flowchart LR
  Browser[Browser / PWA] -->|HTTP and WebSocket| Nginx[Nginx]
  Nginx -->|/api and /ws| API[Express + WebSocket server]
  API --> DB[(PostgreSQL)]
  API <-->|Locks, pacing, rate limits and pub/sub| Redis[(Redis)]
  API -.->|Optional AI requests| LLM[OpenAI-compatible LLM endpoint]
  API -.->|Wicket notifications| Push[Web Push service]
```

The client is served by Nginx. Nginx forwards API requests and WebSocket connections to the backend. The backend stores ball events and match state in PostgreSQL, and uses Redis for coordination when multiple backend instances are running.

## Backend responsibilities

```mermaid
flowchart TD
  Index[index.js] --> API[api.js]
  Index --> Engine[engine.js]
  Index --> Cluster[cluster.js]
  Index --> Summary[summary.js]
  Index --> Commentary[llm.js]
  API --> Rules[rules.js]
  API --> Moderation[moderation.js]
  API --> Cluster
  Moderation --> Commentary
```

- **Match engine:** advances the simulated match and calculates score state.
- **API:** handles authentication, match reads, predictions, chat and admin simulation requests.
- **Redis coordination:** provides a shared lock, simulation pacing, rate limiting and pub/sub delivery across instances. Without `REDIS_URL`, the server runs in single-instance mode with in-process coordination.
- **Commentary and Ask Match:** use an optional OpenAI-compatible chat-completions endpoint configured with `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL`. Commentary falls back to a deterministic line when the provider is not configured or unavailable. Ask Match derives its answer from the current match state and accepts only a constrained model rewording.
- **Chat moderation:** applies a local abusive-language check and, when an LLM provider is configured, an additional model moderation check.
- **Push notifications:** sends wicket notifications when VAPID credentials are configured.

## Ball delivery and reconnect

```mermaid
sequenceDiagram
  participant Engine as Match engine
  participant DB as PostgreSQL
  participant R as Redis
  participant A as Backend instance
  participant B as Connected browser
  Engine->>DB: Save ball event and state in transaction
  Engine->>R: Publish ball event (when Redis is enabled)
  R->>A: Deliver published event
  A->>B: Send sequenced ball over WebSocket
  B->>A: Reconnect with last received sequence
  A->>DB: Load events after that sequence
  A->>B: Replay missed events, then continue live delivery
```

Each ball has a monotonically increasing sequence number. On reconnect, the server loads events after the client's last sequence and buffers new live events while history is sent, preventing a gap between replay and live delivery. WebSocket connections use a 30-second heartbeat.

## Data model

- **User:** account details, password hash and role.
- **MatchBall:** sequence number, event message and resulting match state.
- **Prediction:** user prediction for a cycle, innings and over, with points assigned after the over.
- **ChatMessage:** match chat message and sender details.
- **AICommentary:** commentary text and whether it came from the AI provider or fallback.
- **InningsSummary:** generated highlights for a completed innings.
- **PushSubscription:** browser push subscription details associated with a user.

There are no separate match, team or player tables. The current demo match is identified as `demo`; team and player data are part of the match engine, and each ball stores the resulting state as JSON.

## Availability and trade-offs

Redis is used for multi-instance coordination and shared rate limits. If Redis is configured but unavailable, operations that depend on it fail rather than silently switching to inconsistent per-instance state. Without Redis configured, the application can run as a single instance.

The AI provider and Web Push credentials are optional integrations. If the AI provider is unavailable, commentary continues using the built-in fallback. Web Push notifications are sent only when VAPID settings are present.
