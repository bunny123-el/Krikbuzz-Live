import WebSocket from 'ws';

const port = Number(process.env.PORT || 5000);
const baseUrl = `http://localhost:${port}`;
const snapshotResponse = await fetch(`${baseUrl}/api/matches/demo`);
if (!snapshotResponse.ok) throw new Error(`Could not read match snapshot (HTTP ${snapshotResponse.status}).`);
const snapshot = await snapshotResponse.json();
const baselineSeq = snapshot.lastSeq;
if (!Number.isInteger(baselineSeq)) throw new Error('Match response did not include a valid lastSeq.');

function waitForBall(socket, since, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', onMessage);
      reject(new Error(`No delivery arrived after sequence ${since}.`));
    }, timeoutMs);
    const onMessage = (data) => {
      const message = JSON.parse(data);
      if (message.type !== 'ball' || message.seq <= since) return;
      clearTimeout(timer);
      socket.off('message', onMessage);
      resolve(message);
    };
    socket.on('message', onMessage);
  });
}

async function waitForStoredBall(since, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const response = await fetch(`${baseUrl}/api/matches/demo/balls?since=${since}`);
    if (!response.ok) throw new Error(`Could not read delivery replay (HTTP ${response.status}).`);
    const { balls } = await response.json();
    const missed = balls.find((ball) => ball.seq > since);
    if (missed) return missed;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`No stored delivery arrived after sequence ${since}.`);
}

const first = new WebSocket(`ws://localhost:${port}/ws?matchId=demo&since=${baselineSeq}`);
const firstBallPromise = waitForBall(first, baselineSeq);
await new Promise((resolve, reject) => {
  first.once('open', resolve);
  first.once('error', reject);
});
const firstBall = await firstBallPromise;
const firstClosed = new Promise((resolve) => first.once('close', resolve));
first.close();
await firstClosed;

const missedBall = await waitForStoredBall(firstBall.seq);
const reconnected = new WebSocket(`ws://localhost:${port}/ws?matchId=demo&since=${firstBall.seq}`);
const replay = [];
const replayedMissedBall = new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`Reconnect did not replay sequence ${missedBall.seq}.`)), 5000);
  reconnected.on('message', (data) => {
    const message = JSON.parse(data);
    replay.push(message);
    if (message.type === 'ball' && message.seq === missedBall.seq) {
      clearTimeout(timer);
      resolve();
    }
  });
});
await new Promise((resolve, reject) => {
  reconnected.once('open', resolve);
  reconnected.once('error', reject);
});
await replayedMissedBall;

const replayedSeqs = replay.filter((message) => message.type === 'ball').map((message) => message.seq);
const unique = new Set(replayedSeqs);
const valid = replayedSeqs.includes(missedBall.seq) &&
  replayedSeqs.every((seq) => seq > firstBall.seq) &&
  unique.size === replayedSeqs.length &&
  replayedSeqs.every((seq, index) => index === 0 || seq > replayedSeqs[index - 1]);
reconnected.close();
if (!valid) throw new Error('Reconnect replay contained a duplicate, stale, or unordered delivery.');
console.log(`Reconnect replay passed: missed=${missedBall.seq}, replayed=${replayedSeqs.length}, ordered=true, unique=true`);
