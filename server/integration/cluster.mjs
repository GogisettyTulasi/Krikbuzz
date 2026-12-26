// Two real server processes, real Redis (needs redis-server on PATH), Redis-backed stand-in instead of PostgreSQL.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
const procs = new Set(), sleep = ms => new Promise(r => setTimeout(r, ms));
const start = (cmd, args, env) => { const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: 'ignore' }); procs.add(p); return p; };
const redisServer = port => start('redis-server', ['--port', String(port), '--save', '', '--appendonly', 'no']);
const instance = port => start('node', ['--import', './integration/register-standin.mjs', 'src/index.js'], {
  PORT: String(port), JWT_SECRET: 'integration-test-secret', LLM_API_KEY: '',
  REDIS_URL: 'redis://127.0.0.1:6399', STANDIN_REDIS_URL: 'redis://127.0.0.1:6398' });
const A = 4601, B = 4602;
const call = async (port, path, body, token) => {
  const r = await fetch(`http://127.0.0.1:${port}/api${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) } });
  return { status: r.status, body: await r.json() };
};
const up = async port => { for (let i = 0; i < 100; i++) { try { await call(port, '/health'); return; } catch { await sleep(100); } } throw new Error('not up'); };
const open = (port, since) => new Promise((res, rej) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=${since}`), seqs = [], at = new Map();
  ws.on('message', d => { const m = JSON.parse(d); if (m.type === 'ball') { seqs.push(m.seq); at.set(m.seq, performance.now()); } });
  ws.on('open', () => res({ ws, seqs, at })); ws.on('error', rej);
});
const balls = async (port, since = 0) => (await call(port, `/matches/demo/balls?since=${since}`)).body.balls;
const latest = async () => (await balls(A)).at(-1)?.seq ?? 0;
const gapless = (seqs, from) => seqs.forEach((n, i) => assert.equal(n, from + i + 1));
let coord, b, admin, fan;
before(async () => {
  redisServer(6398); coord = redisServer(6399); await sleep(500);
  instance(A); b = instance(B); await up(A); await up(B);
  const signup = async email => (await call(A, '/auth/signup', { email, password: 'password123', name: 'T' })).body.token;
  fan = await signup('fan@test.dev'); admin = await signup('admin@test.dev');
  // promote in the test database
  const { default: Redis } = await import('ioredis'); const db = new Redis('redis://127.0.0.1:6398');
  for (const [k, v] of Object.entries(await db.hgetall('db:user'))) { const u = JSON.parse(v); if (u.email === 'admin@test.dev') await db.hset('db:user', k, JSON.stringify({ ...u, role: 'admin' })); }
  db.disconnect();
});
after(() => procs.forEach(p => p.kill('SIGKILL')));
const bowl = port => call(port, '/matches/demo/simulate', {}, admin);

test('50 clients across two instances while both generate', async t => {
  const since = await latest();
  const clients = await Promise.all(Array.from({ length: 50 }, (_, i) => open(i % 2 ? A : B, since)));
  const sent = [];
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    for (const r of await Promise.all([bowl(A), bowl(B)])) { assert.equal(r.status, 200); sent.push([r.body.ball.seq, t0]); }
  }
  await sleep(500);
  assert.equal(new Set(sent.map(s => s[0])).size, 40);
  const lat = clients.flatMap(c => { gapless(c.seqs, since); return sent.map(([s, t0]) => c.at.get(s) - t0); }).sort((x, y) => x - y);
  assert.equal(lat.length, 2000);
  assert.ok(lat.every(ms => ms < 1000));
  t.diagnostic(`request-to-client p50 ${lat[1000].toFixed(1)} p95 ${lat[1900].toFixed(1)} max ${lat.at(-1).toFixed(1)} ms`);
  clients.forEach(c => c.ws.close());
});
test('shared rate limits', async () => {
  const statuses = async (n, fn) => { const out = []; for (let i = 0; i < n; i++) out.push((await fn(i % 2 ? A : B)).status); return out; };
  const chat = await statuses(8, p => call(p, '/matches/demo/chat', { text: 'go' }, fan));
  assert.equal(chat.filter(s => s === 201).length, 5);
  const pred = await statuses(12, p => call(p, '/matches/demo/predictions', { innings: 2, over: 20, bucket: '11+' }, fan));
  assert.equal(pred.filter(s => s === 429).length, 2);
  const login = await statuses(22, p => call(p, '/auth/login', { email: 'x@y.z', password: 'nopenope' }));
  assert.equal(login.filter(s => s === 429).length, 4); // 2 signups already counted
});
test('Redis outage and recovery', async () => {
  const since = await latest(), c = await open(B, since);
  coord.kill('SIGKILL'); await sleep(500);
  assert.equal((await bowl(A)).status, 503);
  coord = redisServer(6399); await sleep(3500);
  assert.equal((await bowl(A)).status, 200);
  await sleep(500);
  assert.ok(c.seqs.length >= 1); gapless(c.seqs, since); c.ws.close();
});
test('starts during a Redis outage, then recovers', async () => {
  coord.kill('SIGKILL'); await sleep(300);
  instance(4603); await up(4603);
  for (const p of ['/matches', '/matches/demo/balls?since=0', '/matches/demo/leaderboard', '/matches/demo/chat'])
    assert.equal((await call(4603, p)).status, 200, p);
  assert.equal((await bowl(4603)).status, 503);
  assert.equal((await call(4603, '/auth/login', { email: 'a@b.c', password: 'password123' })).status, 503);
  coord = redisServer(6399); await sleep(3500);
  const since = await latest(), c = await open(4603, since);
  assert.equal((await bowl(A)).status, 200); await sleep(500);
  assert.ok(c.seqs.length >= 1); gapless(c.seqs, since); c.ws.close();
});
test('instance restart and replay', async () => {
  const since = await latest();
  b.kill('SIGKILL'); await bowl(A); await bowl(A);
  b = instance(B); await up(B);
  const c = await open(B, since); await bowl(A); await sleep(500);
  assert.ok(c.seqs.length >= 3); gapless(c.seqs, since); c.ws.close();
  gapless((await balls(B)).map(x => x.seq), 0);
});
