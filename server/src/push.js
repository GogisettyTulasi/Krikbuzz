
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

const configured =
  process.env.VAPID_PUBLIC_KEY &&
  process.env.VAPID_PRIVATE_KEY &&
  process.env.VAPID_SUBJECT;

if (configured) {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT,
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
}

export async function notifyWicket(db, ball) {
  if (!configured || !ball?.wicket) return;

  const subscriptions = await db.pushSubscription.findMany();

  const payload = JSON.stringify({
    title: 'Krikbuzz Live — Wicket!',
    body: `${ball.wicket.player} is out (${ball.wicket.type})! ${ball.score.runs}/${ball.score.wickets}`,
    url: '/#live'
  });

  await Promise.allSettled(
    subscriptions.map(async sub => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth
            }
          },
          payload
        );
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await db.pushSubscription.delete({
            where: { endpoint: sub.endpoint }
          });
        } else {
          console.error('Push notification failed:', err.statusCode);
        }
      }
    })
  );
}
