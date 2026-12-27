import Redis from 'ioredis';

export function createRedisBridge(onBall) {
  if (!process.env.REDIS_URL) return null;
  const publisher = new Redis(process.env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
  const subscriber = new Redis(process.env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
  for (const client of [publisher, subscriber]) {
    client.on('error', (error) => console.warn(`Redis unavailable: ${error.message}`));
  }
  Promise.all([publisher.connect(), subscriber.connect()]).then(async () => {
    await subscriber.subscribe('krikbuzz:balls');
  }).catch(() => {});
  subscriber.on('message', (_channel, raw) => {
    try { onBall(JSON.parse(raw)); } catch { /* ignore invalid pub/sub payload */ }
  });
  return {
    publishBall: async (ball) => {
      if (publisher.status !== 'ready') return;
      await publisher.publish('krikbuzz:balls', JSON.stringify(ball));
    },
    close: async () => Promise.all([publisher.quit(), subscriber.quit()]).catch(() => {})
  };
}
