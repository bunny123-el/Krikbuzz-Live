import dotenv from 'dotenv';
import http from 'http';
import { fileURLToPath } from 'node:url';
import { connectDatabase } from './config/db.js';
import { createApp } from './app.js';
import { MatchSimulator } from './simulator/matchSimulator.js';
import { createWsServer } from './websocket/wsServer.js';
import { createRedisBridge } from './services/redisService.js';
import { CricketApiService } from './services/cricketApiService.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });
if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'local-development-secret-change-in-production';

const port = Number(process.env.PORT || 5000);
const server = http.createServer();
const cricketApi = new CricketApiService();
await connectDatabase().then((connected) => { global.__mongoReady = connected; });

let ws;
const simulator = new MatchSimulator((message) => ws?.broadcast(message));
await simulator.initialize();
ws = createWsServer(server);
const redis = createRedisBridge((ball) => ws.broadcast(ball));
const broadcast = (message) => {
  ws.broadcast(message);
  if (message.type === 'ball') redis?.publishBall(message).catch(() => {});
};
const app = createApp(simulator, broadcast, ws, cricketApi);
server.on('request', app);
simulator.start();

server.listen(port, () => console.log(`Krikbuzz Live API and WebSocket listening on http://localhost:${port}`));

async function shutdown() {
  simulator.stop();
  await redis?.close();
  ws.wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
