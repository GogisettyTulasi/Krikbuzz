
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { allow } from './cluster.js';
import { moderate } from './moderation.js';
import { grounded } from './llm.js';
import { BUCKETS, bucketOf, points, openCycle, answer } from './rules.js';

const SECRET = process.env.JWT_SECRET;

if (!SECRET || SECRET.length < 16) {
  throw new Error('Set JWT_SECRET (16+ characters)');
}

export function scoringOps(db, s) {
  const overEnded =
    s.status !== 'live' ||
    (s.legal > 0 &&
      s.legal % 6 === 0 &&
      s.startedOver === s.legal / 6);

  if (!overEnded) return [];

  const actual = bucketOf(s.runs - s.overStartRuns);

  const where = {
    cycle: s.cycle,
    innings: s.innings,
    over: s.startedOver,
    points: null
  };

  return BUCKETS.map(b =>
    db.prediction.updateMany({
      where: { ...where, bucket: b },
      data: { points: points(b, actual) }
    })
  );
}

export function addRoutes(
  app,
  { db, wrap, exclusive, advance, broadcast, getState }
) {
  const publicUser = u => ({
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role
  });

  const session = u => ({
    token: jwt.sign(
      { sub: u.id },
      SECRET,
      { expiresIn: '7d' }
    ),
    user: publicUser(u)
  });

  const text = (v, max) =>
    typeof v === 'string' && v.trim() && v.length <= max
      ? v.trim()
      : null;

  const fail = (res, code, error) =>
    res.status(code).json({ error });

  const auth = wrap(async (req, res, next) => {
    try {
      const { sub } = jwt.verify(
        (req.headers.authorization || '').replace(/^Bearer /, ''),
        SECRET,
        { algorithms: ['HS256'] }
      );

      req.user = await db.user.findUnique({
        where: { id: sub }
      });
    } catch (e) {
      if (
        !e.name.includes('Token') &&
        e.name !== 'NotBeforeError'
      ) {
        throw e;
      }
    }

    req.user
      ? next()
      : fail(res, 401, 'Sign in required');
  });

  const demo = (req, res, next) =>
    req.params.id === 'demo'
      ? next()
      : fail(res, 404, 'Match not found');

  // Authentication rate limiting
  app.use(
    '/api/auth',
    wrap(async (req, res, next) =>
      await allow(`auth:${req.ip}`, 20, 60000)
        ? next()
        : fail(res, 429, 'Too many attempts, wait a minute')
    )
  );

  // Signup
  app.post('/api/auth/signup', wrap(async (req, res) => {
    const email = text(req.body?.email, 200)?.toLowerCase();
    const name = text(req.body?.name, 40);
    const pw = req.body?.password;

    if (
      !email?.includes('@') ||
      !name ||
      typeof pw !== 'string' ||
      pw.length < 8 ||
      pw.length > 72
    ) {
      return fail(
        res,
        400,
        'Valid email, name and 8-72 character password required'
      );
    }

    try {
      res.status(201).json(
        session(
          await db.user.create({
            data: {
              email,
              name,
              password: await bcrypt.hash(pw, 10)
            }
          })
        )
      );
    } catch (e) {
      if (e.code !== 'P2002') throw e;
      fail(res, 409, 'Account already exists');
    }
  }));

  // Login
  app.post('/api/auth/login', wrap(async (req, res) => {
    const email = text(req.body?.email, 200)?.toLowerCase();
    const pw = req.body?.password;

    const u = email
      && await db.user.findUnique({ where: { email } });

    if (
      !u ||
      typeof pw !== 'string' ||
      !await bcrypt.compare(pw, u.password)
    ) {
      return fail(res, 401, 'Wrong email or password');
    }

    res.json(session(u));
  }));

  // ==========================================
  // PUSH NOTIFICATION ROUTES
  // ==========================================

  // Return the public VAPID key
  app.get('/api/me', auth, (req, res) => res.json({ user: publicUser(req.user) })); // session check
  app.get('/api/push/public-key', (req, res) => {
    res.json({
      publicKey: process.env.VAPID_PUBLIC_KEY || null
    });
  });

  // Save a browser's push subscription
  app.post(
    '/api/push/subscribe',
    auth,
    wrap(async (req, res) => {
      const sub = req.body?.subscription;

      if (
        !sub?.endpoint ||
        !sub?.keys?.p256dh ||
        !sub?.keys?.auth
      ) {
        return fail(res, 400, 'Invalid push subscription');
      }

      await db.pushSubscription.upsert({
        where: {
          endpoint: sub.endpoint
        },
        create: {
          userId: req.user.id,
          endpoint: sub.endpoint,
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth
        },
        update: {
          userId: req.user.id,
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth
        }
      });

      res.json({
        success: true,
        message: 'Push notifications enabled'
      });
    })
  );

  // Remove a browser's push subscription
  app.delete(
    '/api/push/subscribe',
    auth,
    wrap(async (req, res) => {
      const endpoint = req.body?.endpoint;

      if (typeof endpoint !== 'string' || !endpoint.trim()) {
        return fail(res, 400, 'Endpoint required');
      }

      await db.pushSubscription.deleteMany({
        where: {
          endpoint,
          userId: req.user.id
        }
      });

      res.json({
        success: true,
        message: 'Push notifications disabled'
      });
    })
  );

  // ==========================================
  // PREDICTIONS
  // ==========================================

  app.get(
    '/api/matches/:id/predictions',
    demo,
    auth,
    wrap(async (req, res) => {
      res.json({
        predictions: await db.prediction.findMany({
          where: { userId: req.user.id },
          orderBy: { id: 'desc' },
          take: 10
        })
      });
    })
  );

  app.post(
    '/api/matches/:id/predictions',
    demo,
    auth,
    wrap(async (req, res) => {
      const { innings, over, bucket } = req.body ?? {};

      if (
        ![1, 2].includes(innings) ||
        !Number.isInteger(over) ||
        over < 1 ||
        over > 20 ||
        !BUCKETS.includes(bucket)
      ) {
        return fail(res, 400, 'Invalid prediction');
      }

      if (!await allow(`predict:${req.user.id}`, 10, 10000)) {
        return fail(res, 429, 'Too many predictions, wait a moment');
      }

      await exclusive(async () => {
        const cycle = openCycle(
          await getState(),
          innings,
          over
        );

        if (cycle === null) {
          return fail(res, 409, 'Predictions are locked for that over');
        }

        try {
          res.status(201).json({
            prediction: await db.prediction.create({
              data: {
                userId: req.user.id,
                cycle,
                innings,
                over,
                bucket
              }
            })
          });
        } catch (e) {
          if (e.code !== 'P2002') throw e;
          fail(res, 409, 'You already predicted that over');
        }
      });
    })
  );

  // ==========================================
  // LEADERBOARD
  // ==========================================

  app.get(
    '/api/matches/:id/leaderboard',
    demo,
    wrap(async (req, res) => {
      const cycle = (await getState())?.cycle ?? 1;

      const users = await db.user.findMany({
        include: {
          predictions: {
            where: {
              cycle,
              points: { not: null }
            }
          }
        }
      });

      const leaderboard = users
        .filter(u => u.predictions.length)
        .map(u => {
          const total = u.predictions.length;

          const correct = u.predictions.filter(
            p => p.points === 10
          ).length;

          return {
            userId: u.id,
            name: u.name,
            points: u.predictions.reduce(
              (n, p) => n + p.points,
              0
            ),
            correct,
            total,
            accuracy: Math.round(correct * 100 / total)
          };
        })
        .sort(
          (a, b) =>
            b.points - a.points ||
            b.correct - a.correct ||
            a.userId.localeCompare(b.userId)
        )
        .map((row, i) => ({
          rank: i + 1,
          ...row
        }));

      res.json({ leaderboard });
    })
  );

  // ==========================================
  // CHAT
  // ==========================================

  app.get(
    '/api/matches/:id/chat',
    demo,
    wrap(async (req, res) => {
      const rows = await db.chatMessage.findMany({
        where: { matchId: req.params.id },
        orderBy: { id: 'desc' },
        take: 50
      });

      res.json({ messages: rows.reverse() });
    })
  );

  app.post(
    '/api/matches/:id/chat',
    demo,
    auth,
    wrap(async (req, res) => {
      const body = text(req.body?.text, 300);

      if (!body) {
        return fail(res, 400, 'Message must be 1-300 characters');
      }

      if (!await allow(`chat:${req.user.id}`, 5, 10000)) {
        return fail(res, 429, 'Slow down: 5 messages per 10 seconds');
      }

      const verdict = await moderate(body);

      if (verdict === 'abusive') {
        return fail(res, 422, 'Message rejected as abusive');
      }

      if (verdict === 'unavailable') {
        return fail(res, 503, 'Moderation is unavailable, try again shortly');
      }

      const message = await db.chatMessage.create({
        data: {
          matchId: req.params.id,
          userId: req.user.id,
          name: req.user.name,
          text: body
        }
      });

      broadcast({
        type: 'chat',
        matchId: 'demo',
        message
      });

      res.status(201).json({ message });
    })
  );

  // ==========================================
  // COMMENTARY
  // ==========================================

  app.get(
    '/api/matches/:id/commentary',
    demo,
    wrap(async (req, res) => {
      res.json({
        commentary: await db.aICommentary.findMany({
          orderBy: { seq: 'desc' },
          take: 60
        })
      });
    })
  );

  // ==========================================
  // INNINGS SUMMARIES
  // ==========================================

  app.get(
    '/api/matches/:id/summaries',
    demo,
    wrap(async (req, res) => {
      res.json({
        summaries: await db.inningsSummary.findMany({
          where: {
            cycle: (await getState())?.cycle ?? 1
          }
        })
      });
    })
  );

  // ==========================================
  // ASK MATCH
  // ==========================================

  app.post(
    '/api/matches/:id/ask',
    demo,
    wrap(async (req, res) => {
      const question = text(req.body?.question, 300);

      if (!question) {
        return fail(res, 400, 'Question required');
      }

      const fact = answer(question, await getState());

      res.json({
        answer: /\d/.test(fact)
          ? await grounded(question, fact)
          : fact
      });
    })
  );

  // ==========================================
  // ADMIN SIMULATION
  // ==========================================

  app.post(
    '/api/matches/:id/simulate',
    demo,
    auth,
    wrap(async (req, res) => {
      if (req.user.role !== 'admin') {
        return fail(res, 403, 'Admin only');
      }

      res.json({
        ball: await exclusive(advance)
      });
    })
  );
}
