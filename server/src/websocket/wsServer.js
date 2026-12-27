import { WebSocketServer, WebSocket } from 'ws';
import Ball from '../models/Ball.js';
import { memoryStore } from '../utils/store.js';

export function createWsServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true });
  const rooms = new Map();
  const heartbeat = setInterval(() => {
    wss.clients.forEach((client) => {
      if (client.__isAlive === false) return client.terminate();
      client.__isAlive = false;
      client.ping();
    });
  }, 30000);

  httpServer.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname !== '/ws') return socket.destroy();
    wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request, url));
  });

  wss.on('connection', async (socket, request, url) => {
    const matchId = url.searchParams.get('matchId') || 'demo';
    const since = Math.max(0, Number.parseInt(url.searchParams.get('since') || '0', 10) || 0);
    socket.__isAlive = true;
    socket.__matchId = matchId;
    socket.__buffering = true;
    socket.__buffer = [];
    socket.__highWater = memoryStore.matches.get(matchId)?.lastSeq || 100;
    socket.on('pong', () => { socket.__isAlive = true; });
    socket.on('message', (data) => {
      try { JSON.parse(data.toString()); } catch { /* ignore malformed client messages */ }
    });
    socket.on('close', () => {
      const room = rooms.get(matchId);
      if (room) room.delete(socket);
    });
    socket.on('error', () => socket.terminate());

    const room = rooms.get(matchId) || new Set();
    room.add(socket);
    rooms.set(matchId, room);

    let replay = (memoryStore.balls.get(matchId) || []).filter((ball) => ball.seq > since && ball.seq <= socket.__highWater);
    if (global.__mongoReady) {
      try {
        const stored = await Ball.find({ matchId, seq: { $gt: since, $lte: socket.__highWater } }).sort({ seq: 1 }).lean();
        const mongoReplay = stored.map((b) => ({ ...b, timestamp: b.timestamp?.toISOString?.() || b.timestamp }));
        const merged = new Map();
        replay.forEach((ball) => merged.set(ball.seq, ball));
        mongoReplay.forEach((ball) => merged.set(ball.seq, ball));
        replay = [...merged.values()];
      } catch { /* memory replay remains available */ }
    }
    replay = [...new Map(replay.sort((a, b) => a.seq - b.seq).map((ball) => [ball.seq, ball])).values()];
    for (const ball of replay) send(socket, ball);
    socket.__buffering = false;
    const replaySeqs = new Set(replay.map((ball) => ball.seq));
    socket.__buffer
      .filter((message) => message.type !== 'ball' || (message.seq > socket.__highWater && !replaySeqs.has(message.seq)))
      .sort((a, b) => (a.seq || 0) - (b.seq || 0))
      .forEach((message) => send(socket, message));
    socket.__buffer = [];
  });

  function send(socket, message) {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > 1024 * 1024) {
      socket.terminate();
      return;
    }
    socket.send(JSON.stringify(message), { binary: false });
  }

  function broadcast(message) {
    const room = rooms.get(message.matchId);
    if (!room) return;
    for (const socket of room) {
      if (socket.__buffering) socket.__buffer.push(message);
      else send(socket, message);
    }
  }

  wss.on('close', () => clearInterval(heartbeat));
  return {
    wss,
    broadcast,
    connectedCount: (matchId = 'demo') => rooms.get(matchId)?.size || 0
  };
}
