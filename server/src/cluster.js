import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
// Without REDIS_URL: single-instance mode. With it: every operation fails with 503 while Redis is down.
const url = process.env.REDIS_URL;
const options = { connectTimeout: Number(process.env.REDIS_CONNECT_TIMEOUT_MS || 2000), maxRetriesPerRequest: 1,
  enableOfflineQueue: false, retryStrategy: n => Math.min(n * 200, Number(process.env.REDIS_MAX_RETRY_MS || 2000)) };
const connect = () => { const c = new Redis(url, options); c.on('error', e => console.error('redis', e.code || e.message)); return c; };
const redis = url && connect(), sub = url && connect();
const unavailable = e => Object.assign(e, { status: 503 });
const run = (...args) => redis.call(...args).catch(e => { throw unavailable(e); });

let chain = Promise.resolve();
export function withLock(fn) {
  const task = chain.then(async () => {
    if (!url) return fn();
    const token = randomUUID(), deadline = Date.now() + 5000;
    while (!await run('SET', 'kb:lock', token, 'PX', 10000, 'NX')) {
      if (Date.now() > deadline) throw unavailable(new Error('lock timeout'));
      await new Promise(r => setTimeout(r, 10 + Math.random() * 20));
    }
    try { return await fn(); }
    finally { // release only our own lock; if this fails it expires
      await run('EVAL', "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end", 1, 'kb:lock', token).catch(() => {});
    }
  });
  chain = task.catch(() => {});
  return task;
}
/** True for only one instance per window, so two instances do not double the delivery rate. */
export const duePace = async () => !url || !!await run('SET', 'kb:pace', 1, 'PX', 2300, 'NX');

const local = new Map();
export async function allow(key, max, ms) {
  const now = Date.now();
  if (!url) {
    const times = (local.get(key) ?? []).filter(t => now - t < ms);
    if (times.length >= max) return false;
    local.set(key, [...times, now]); return true;
  }
  return !!await run('EVAL', `redis.call('zremrangebyscore',KEYS[1],0,ARGV[1]-ARGV[2])
    if redis.call('zcard',KEYS[1])>=tonumber(ARGV[3]) then return 0 end
    redis.call('zadd',KEYS[1],ARGV[1],ARGV[4]); redis.call('pexpire',KEYS[1],ARGV[2]); return 1`,
    1, `kb:rate:${key}`, now, ms, max, randomUUID());
}
export function subscribe(onMessage, onReconnect) {
  if (!url) return;
  sub.on('message', (_, raw) => onMessage(JSON.parse(raw)));
  const listen = () => sub.subscribe('kb:events').then(onReconnect).catch(e => console.error(e.message));
  sub.on('ready', listen); // every (re)connection; startup never waits for Redis
  if (sub.status === 'ready') listen();
}
export async function publish(message, deliver) {
  if (!url) return deliver(message);
  await run('PUBLISH', 'kb:events', JSON.stringify(message)).catch(e => console.error('publish failed', e.message));
}
