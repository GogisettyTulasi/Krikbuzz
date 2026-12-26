
import express from 'express';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { PrismaClient } from '@prisma/client';

import { step, score, result } from './engine.js';
import { summarise } from './summary.js';
import { withLock, duePace, subscribe, publish } from './cluster.js';
import { commentate } from './llm.js';
import { addRoutes, scoringOps } from './api.js';
import { notifyWicket } from './push.js';

const db = new PrismaClient();
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const wrap = fn => (req, res, next) =>
  fn(req, res, next).catch(next);

const ballsSince = async since =>
  (await db.matchBall.findMany({
    where: { seq: { gt: since } },
    orderBy: { seq: 'asc' }
  })).map(r => r.message);

const parseSince = v =>
  (/^\d{1,9}$/.test(v ?? '0') ? Number(v ?? 0) : null);

if (process.env.TRUST_PROXY) {
  app.set('trust proxy', Number(process.env.TRUST_PROXY));
}

app.use(express.json({ limit: '10kb' }));

app.get('/api/health', (req, res) =>
  res.json({ status: 'ok' })
);

app.get('/api/matches/history', wrap(async (req, res) => {
  const rows = await db.matchBall.findMany({ where: { state: { path: ['status'], equals: 'complete' } }, orderBy: { seq: 'desc' }, take: 20 });
  res.json({ matches: rows.map(({ state: s }) => ({ cycle: s.cycle, result: result(s), firstInnings: s.target - 1, chase: `${s.runs}/${s.wickets}` })) });
}));
app.get('/api/matches', wrap(async (req, res) => {
  const last = await db.matchBall.findFirst({
    orderBy: { seq: 'desc' }
  });

  res.json({
    matches: [{
      id: 'demo',
      simulated: true,
      seq: last?.seq ?? 0,
      score: last?.message.score ?? null
    }]
  });
}));

app.get('/api/matches/:id/balls', wrap(async (req, res) => {
  const since = parseSince(req.query.since);

  if (req.params.id !== 'demo') {
    return res.status(404).json({ error: 'Match not found' });
  }

  if (since === null) {
    return res.status(400).json({ error: 'Invalid since' });
  }

  res.json({ balls: await ballsSince(since) });
}));

// WebSocket connections
const clients = new Map();

const send = (ws, m) => {
  if (ws.bufferedAmount > 1e6) {
    return ws.terminate();
  }

  if (m.type === 'ball') {
    if (m.seq <= ws.lastSeq) return;
    ws.lastSeq = m.seq;
  }

  if (ws.readyState === 1) {
    ws.send(JSON.stringify(m));
  }
};

wss.on('connection', ws => {
  ws.isAlive = true;

  ws.on('pong', () => {
    ws.isAlive = true;
  });
});

// WebSocket heartbeat
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
    } else {
      ws.isAlive = false;
      ws.ping();
    }
  }
}, 30000).unref();

wss.on('connection', async (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const since = parseSince(q.get('since'));

  if (q.get('matchId') !== 'demo' || since === null) {
    return ws.close(1008, 'Bad request');
  }

  ws.lastSeq = since;

  const buffer = [];
  clients.set(ws, buffer);

  ws.on('close', () => clients.delete(ws));
  ws.on('error', () => ws.terminate());

  try {
    const history = await ballsSince(since);

    for (const m of [...history, ...buffer]) {
      send(ws, m);
    }

    if (clients.has(ws)) {
      clients.set(ws, null);
    }

  } catch (e) {
    console.error('WebSocket history error:', e);
    ws.close(1011);
  }
});

// Match state and delivery
const load = async () =>
  await db.matchBall.findFirst({
    orderBy: { seq: 'desc' }
  });

let delivered = 0;
let queue = Promise.resolve();

const fanOut = m => {
  for (const [ws, buffer] of clients) {
    if (buffer) {
      if (m.type === 'ball') buffer.push(m);
    } else {
      send(ws, m);
    }
  }
};

const deliver = m => (
  queue = queue.then(async () => {
    if (m && m.type !== 'ball') {
      return fanOut(m);
    }

    const balls =
      m && m.seq === delivered + 1
        ? [m]
        : await ballsSince(delivered);

    for (const b of balls) {
      fanOut(b);
      delivered = b.seq;
    }
  }).catch(e => {
    console.error('Delivery failed:', e.message);
  })
);

const broadcast = m => publish(m, deliver);

// Advance the match by one delivery
async function advance() {
  const last = await load();
  const next = step(last?.state ?? null);

  const message = {
    type: 'ball',
    seq: (last?.seq ?? 0) + 1,
    matchId: 'demo',
    ...next.ball,
    score: score(next.state)
  };

  await db.$transaction([
    db.matchBall.create({
      data: {
        seq: message.seq,
        message,
        state: next.state
      }
    }),
    ...scoringOps(db, next.state),
  ]);

  // Broadcast delivery to connected clients
  await broadcast(message);

  // Send browser push notification when a wicket falls
  if (message.wicket) {
    try {
      await notifyWicket(db, message);
    } catch (err) {
      console.error('Wicket push failed:', err.message);
    }
  }

  // AI commentary
  commentate(db, message, broadcast);

  // Generate innings summary when innings ends
  if (next.state.status !== 'live') {
    summarise(db, next.state, broadcast);
  }

  return message;
}

// Recover missing innings summaries
async function recoverSummaries() {
  const rows = await db.matchBall.findMany({
    orderBy: { seq: 'desc' },
    take: 600
  });

  for (const { state: s } of rows.filter(
    r => r.state.status !== 'live' && r.state.overs
  )) {
    const existing = await db.inningsSummary.findMany({
      where: {
        cycle: s.cycle,
        innings: s.innings
      }
    });

    if (!existing.length) {
      await summarise(db, s, broadcast);
    }
  }
}

// API routes
addRoutes(app, {
  db,
  wrap,
  exclusive: withLock,
  advance,
  broadcast,
  getState: async () => (await load())?.state ?? null
});

// Error handling
app.use((err, req, res, next) => {
  if (err.status !== 400) {
    console.error(err.message);
  }

  const status = err.status || 500;

  res.status(status).json({
    error: status === 503
      ? 'Temporarily unavailable'
      : status < 500
        ? 'Bad request'
        : 'Server error'
  });
});

// Initialise delivery sequence
delivered = (await load())?.seq ?? 0;

// Subscribe to Redis pub/sub
subscribe(deliver, () => deliver());

// Recover summaries periodically
const recover = () =>
  recoverSummaries().catch(e =>
    console.error('Recovery failed:', e.message)
  );

recover();
setInterval(recover, 30000);

// Match simulation loop
const tick = async () => {
  try {
    await withLock(async () => {
      if (await duePace()) {
        await advance();
      }
    });
  } catch (e) {
    console.error('Tick failed:', e.message);
  }

  setTimeout(tick, process.env.REDIS_URL ? 500 : 2500);
};

// Start server
server.listen(process.env.PORT || 4000, () => {
  console.log(`Krikbuzz server running on port ${process.env.PORT || 4000}`);
  tick();
});
