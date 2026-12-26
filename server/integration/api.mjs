// Boots the real server and drives it over HTTP and WebSocket. Needs a disposable database.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
Object.assign(process.env, { PORT: '4555', JWT_SECRET: 'integration-test-secret', ADMIN_EMAIL: 'admin@test.dev', ADMIN_PASSWORD: 'admin-password', LLM_API_KEY: '' });
await import('../src/seed-admin.js');
await import('../src/index.js');
await new Promise(r => setTimeout(r, 500));
after(() => setTimeout(() => process.exit(), 200));

const call = async (path, body, token) => {
  const r = await fetch('http://localhost:4555/api' + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) } });
  return { status: r.status, body: await r.json() };
};
const open = since => new Promise((res, rej) => {
  const ws = new WebSocket(`ws://localhost:4555/ws?matchId=demo&since=${since}`), seqs = [], at = new Map();
  ws.on('message', d => { const m = JSON.parse(d); if (m.type === 'ball') { seqs.push(m.seq); at.set(m.seq, performance.now()); } });
  ws.on('open', () => res({ ws, seqs, at })); ws.on('error', rej);
});
const wait = () => new Promise(r => setTimeout(r, 300));
const contiguous = (seqs, from) => seqs.forEach((n, i) => assert.equal(n, from + i + 1));
let fan, admin;
const bowl = async () => (await call('/matches/demo/simulate', {}, admin)).body.ball;

test('health, matches, balls', async () => {
  assert.deepEqual((await call('/health')).body, { status: 'ok' });
  assert.equal((await call('/matches')).body.matches[0].id, 'demo');
  assert.ok((await call('/matches/demo/balls?since=0')).body.balls.length >= 1);
  assert.equal((await call('/matches/demo/balls?since=x')).status, 400);
});
test('auth and roles', async () => {
  const user = { email: 'fan@test.dev', password: 'password123', name: 'Fan', role: 'admin' };
  const made = await call('/auth/signup', user);
  assert.equal(made.body.user.role, 'fan');
  assert.equal((await call('/auth/signup', user)).status, 409);
  assert.equal((await call('/auth/login', { ...user, password: 'wrong-password' })).status, 401);
  fan = (await call('/auth/login', user)).body.token;
  admin = (await call('/auth/login', { email: 'admin@test.dev', password: 'admin-password' })).body.token;
  assert.equal((await call('/matches/demo/simulate', {}, fan)).status, 403);
  assert.equal((await call('/matches/demo/simulate', {})).status, 401);
});
test('prediction lock and scoring', async () => {
  const p = { innings: 1, over: 2, bucket: '6-10' };
  assert.equal((await call('/matches/demo/predictions', p, fan)).status, 201);
  assert.equal((await call('/matches/demo/predictions', p, fan)).status, 409);
  assert.equal((await call('/matches/demo/predictions', { ...p, over: 1 }, fan)).status, 409);
  for (let b = await bowl(); b.over < 3; b = await bowl());
  const [row] = (await call('/matches/demo/leaderboard')).body.leaderboard;
  assert.equal(row.total, 1);
  assert.ok([0, 3, 10].includes(row.points));
});
test('chat, moderation, rate limit, ask', async () => {
  assert.equal((await call('/matches/demo/chat', { text: 'Great six!' }, fan)).status, 201);
  assert.equal((await call('/matches/demo/chat', { text: 'you idiot' }, fan)).status, 422);
  for (let i = 0; i < 3; i++) await call('/matches/demo/chat', { text: 'go' }, fan);
  assert.equal((await call('/matches/demo/chat', { text: 'go' }, fan)).status, 429);
  assert.equal((await call('/matches/demo/chat')).body.messages.length, 4);
  assert.match((await call('/matches/demo/ask', { question: 'run rate?' })).body.answer, /run rate/);
});
test('innings summary and commentary endpoint', async () => {
  for (let b = await bowl(); b.score.status === 'live'; b = await bowl());
  await wait();
  assert.equal((await call('/matches/demo/summaries')).body.summaries[0].highlights.length, 3);
  assert.ok(Array.isArray((await call('/matches/demo/commentary')).body.commentary));
});
test('commentary reaches sockets and history without a model', async () => {
  const c = await open((await call('/matches')).body.matches[0].seq), got = [];
  c.ws.on('message', d => { const m = JSON.parse(d); if (m.type === 'commentary') got.push(m); });
  const ball = await bowl(); await wait(); c.ws.close();
  assert.equal(got.filter(m => m.ballSeq === ball.seq && m.source === 'fallback').length, 1);
  const rows = (await call('/matches/demo/commentary')).body.commentary.filter(x => x.seq === ball.seq);
  assert.equal(rows.length, 1);
  assert.equal((await call('/matches/demo/predictions', null, fan)).body.predictions.length, 1);
});
test('session check and match history', async () => {
  assert.equal((await call('/me', null, fan)).status, 200);
  assert.equal((await call('/me', null, 'bad-token')).status, 401);
  for (let b = await bowl(); b.score.status !== 'complete'; b = await bowl());
  const [m] = (await call('/matches/history')).body.matches;
  assert.match(m.result, /won by|tied/);
});
test('replay, live, reconnect', async () => {
  const a = await open(0);
  await bowl(); await wait(); a.ws.close();
  contiguous(a.seqs, 0);
  const last = a.seqs.at(-1);
  await bowl(); await bowl(); await bowl();
  const b = await open(last);
  await bowl(); await wait(); b.ws.close();
  assert.ok(b.seqs.length >= 4);
  contiguous(b.seqs, last);
});
test('50 clients: no gaps or duplicates, under 1s', async t => {
  const since = (await call('/matches')).body.matches[0].seq;
  const clients = await Promise.all(Array.from({ length: 50 }, () => open(since)));
  const sent = [];
  for (let i = 0; i < 20; i++) { const t0 = performance.now(); sent.push([(await bowl()).seq, t0]); }
  await wait();
  const lat = clients.flatMap(c => { contiguous(c.seqs, since); return sent.map(([s, t0]) => c.at.get(s) - t0); }).sort((x, y) => x - y);
  assert.equal(lat.length, 1000);
  assert.ok(lat.every(ms => ms < 1000));
  t.diagnostic(`p50 ${lat[500].toFixed(1)}ms p95 ${lat[950].toFixed(1)}ms max ${lat.at(-1).toFixed(1)}ms`);
  clients.forEach(c => c.ws.close());
});
