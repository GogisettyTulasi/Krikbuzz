// In-memory substitute for @prisma/client, ONLY for sandboxes that cannot download Prisma engines.
import Redis from 'ioredis';
const store = {};
// STANDIN_REDIS_URL shares rows between processes (a test database, not PostgreSQL; transactions are not atomic).
const shared = process.env.STANDIN_REDIS_URL && new Redis(process.env.STANDIN_REDIS_URL);
const match = (row, where = {}) => Object.entries(where).every(([k, v]) => v?.path ? row[k]?.[v.path[0]] === v.equals : v?.gt !== undefined ? row[k] > v.gt : v?.not !== undefined ? row[k] !== v.not : row[k] === v);
const unique = { user: ['email'], prediction: ['userId', 'cycle', 'innings', 'over'], matchBall: ['seq'], aICommentary: ['seq'] };
const defaults = { user: { role: 'fan' }, prediction: { points: null }, chatMessage: { matchId: 'demo' } };
function redisTable(name) {
  const key = `db:${name}`;
  const all = async () => (await shared.hvals(key)).map(v => JSON.parse(v)).sort((a, b) => a.n - b.n);
  const idOf = r => unique[name] ? JSON.stringify(unique[name].map(k => r[k])) : r.n;
  const load = async () => { store[name] = await all(); return memory(name); };
  const create = async ({ data }) => {
    const n = await shared.incr(`${key}:n`);
    const row = { id: name === 'user' ? `u${n}` : n, n, createdAt: new Date(), ...defaults[name], ...data };
    if (!await shared.hsetnx(key, idOf(row), JSON.stringify(row))) throw Object.assign(new Error('unique'), { code: 'P2002' });
    return row;
  };
  const patch = async (where, data) => { for (const r of await all()) if (match(r, where)) await shared.hset(key, idOf(r), JSON.stringify({ ...r, ...data })); };
  return {
    create, findMany: async q => (await load()).findMany(q), findFirst: async q => (await load()).findFirst(q), findUnique: async q => (await load()).findUnique(q),
    updateMany: async ({ where, data }) => patch(where, data),
    upsert: async ({ where, update, create: data }) => (await load()).findUnique({ where }).then(r => r ? patch(where, update) : create({ data })),
  };
}
const table = name => shared ? redisTable(name) : memory(name);
function memory(name) {
  const rows = (store[name] ??= []);
  const findMany = async ({ where, orderBy, take, include } = {}) => {
    let out = rows.filter(r => match(r, where));
    if (orderBy) { const [[k, d]] = Object.entries(orderBy); out.sort((a, b) => (a[k] - b[k]) * (d === 'desc' ? -1 : 1)); }
    if (include?.predictions) out = out.map(u => ({ ...u, predictions: (store.prediction ?? []).filter(p => p.userId === u.id && match(p, include.predictions.where)) }));
    return structuredClone(out.slice(0, take));
  };
  const create = async ({ data }) => {
    const keys = unique[name];
    if (keys && rows.some(r => keys.every(k => r[k] === data[k]))) throw Object.assign(new Error('unique'), { code: 'P2002' });
    const id = name === 'user' ? `u${rows.length + 1}` : rows.length + 1;
    const row = { id, createdAt: new Date(), ...defaults[name], ...structuredClone(data) };
    rows.push(row); return structuredClone(row);
  };
  return {
    findMany, create,
    findFirst: async q => (await findMany(q))[0] ?? null,
    findUnique: async q => (await findMany(q))[0] ?? null,
    updateMany: async ({ where, data }) => { rows.filter(r => match(r, where)).forEach(r => Object.assign(r, data)); },
    upsert: async ({ where, update, create: data }) => { const r = rows.find(x => match(x, where)); return r ? Object.assign(r, update) : create({ data }); },
  };
}
export class PrismaClient {
  constructor() { for (const n of ['user', 'prediction', 'matchBall', 'chatMessage', 'aICommentary', 'inningsSummary']) this[n] = table(n); }
  $transaction(ops) { return Promise.all(ops); }
  async $disconnect() {}
}
