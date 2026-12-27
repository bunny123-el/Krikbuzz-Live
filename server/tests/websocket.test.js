import http from 'http';
import WebSocket from 'ws';
import { describe, it, expect, afterEach } from 'vitest';
import { createWsServer } from '../src/websocket/wsServer.js';
import { memoryStore } from '../src/utils/store.js';

function waitForOpen(ws) {
  return new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
}

describe('native WebSocket replay and fan rooms', () => {
  let server;
  let wsService;
  afterEach(async () => {
    wsService?.wss.close();
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
  });

  it('broadcasts ordered deliveries to 50 simultaneous clients', async () => {
    server = http.createServer();
    wsService = createWsServer(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    memoryStore.matches.set('demo', { lastSeq: 100 });
    const sockets = Array.from({ length: 50 }, () => new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=100`));
    await Promise.all(sockets.map(waitForOpen));
    const received = new Map(sockets.map((socket) => [socket, []]));
    const receivedAt = new Map();
    sockets.forEach((socket) => socket.on('message', (data) => {
      const message = JSON.parse(data);
      received.get(socket).push(message);
      if (message.seq === 101 && !receivedAt.has(socket)) receivedAt.set(socket, performance.now());
    }));
    const ball = { type: 'ball', matchId: 'demo', seq: 101, innings: 1, runs: 4, isLegal: true };
    memoryStore.matches.get('demo').lastSeq = 101;
    memoryStore.balls.set('demo', [ball]);
    const broadcastAt = performance.now();
    wsService.broadcast(ball);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect([...received.values()].every((messages) => messages.filter((message) => message.seq === 101).length === 1)).toBe(true);
    expect(Math.max(...receivedAt.values()) - broadcastAt).toBeLessThan(1000);
    sockets.forEach((socket) => socket.close());
  });

  it('replays missed balls in sequence and captures new live deliveries', async () => {
    server = http.createServer();
    wsService = createWsServer(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const balls = [101, 102, 103].map((seq) => ({ type: 'ball', matchId: 'demo', seq, innings: 1, runs: 1, isLegal: true }));
    memoryStore.balls.set('demo', balls);
    memoryStore.matches.set('demo', { lastSeq: 103 });
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=100`);
    const messages = [];
    ws.on('message', (data) => messages.push(JSON.parse(data)));
    await waitForOpen(ws);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(messages.map((message) => message.seq)).toEqual([101, 102, 103]);
    const live = { type: 'ball', matchId: 'demo', seq: 104, innings: 1, runs: 6, isLegal: true };
    memoryStore.matches.get('demo').lastSeq = 104;
    memoryStore.balls.get('demo').push(live);
    wsService.broadcast(live);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(messages.map((message) => message.seq)).toEqual([101, 102, 103, 104]);
    ws.close();
  });
});
