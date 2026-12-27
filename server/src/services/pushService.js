import webpush from 'web-push';
import { memoryStore } from '../utils/store.js';
import PushSubscription from '../models/PushSubscription.js';

if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.local',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
}

export function publicVapidKey() {
  return process.env.VAPID_PUBLIC_KEY || '';
}

export async function saveSubscription(subscription, userId) {
  const record = {
    userId,
    matchId: 'demo',
    endpoint: subscription.endpoint,
    keys: subscription.keys
  };
  if (global.__mongoReady) await PushSubscription.findOneAndUpdate(
    { userId, endpoint: subscription.endpoint },
    record,
    { upsert: true, new: true }
  );
  const items = memoryStore.pushSubscriptions || [];
  const next = items.filter((item) => item.endpoint !== subscription.endpoint);
  next.push(record);
  memoryStore.pushSubscriptions = next;
}

export async function removeSubscription(endpoint, userId) {
  if (global.__mongoReady) await PushSubscription.deleteOne({ userId, endpoint });
  memoryStore.pushSubscriptions = (memoryStore.pushSubscriptions || []).filter((item) => item.endpoint !== endpoint);
}

export async function sendWicketNotification(ball) {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return;
  let subscriptions = memoryStore.pushSubscriptions || [];
  if (global.__mongoReady) {
    subscriptions = await PushSubscription.find({ matchId: 'demo' }).lean();
  }
  const payload = JSON.stringify({
    title: 'Wicket!',
    body: `${ball.batsman} is out. India ${ball.totalRuns}/${ball.totalWickets}`,
    url: '/match/demo'
  });
  await Promise.allSettled(subscriptions.map((subscription) =>
    webpush.sendNotification({
      endpoint: subscription.endpoint,
      keys: subscription.keys
    }, payload)
  ));
}
