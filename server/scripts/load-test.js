import WebSocket from 'ws';

const port = Number(process.env.PORT || 5000);
const count = Number(process.argv[2] || 50);
if (!Number.isInteger(count) || count < 1) throw new Error('Client count must be a positive integer.');

const response = await fetch(`http://localhost:${port}/api/matches/demo`);
if (!response.ok) throw new Error(`Could not read the current match sequence (HTTP ${response.status}).`);
const snapshot = await response.json();
const baselineSeq = snapshot.lastSeq;
if (!Number.isInteger(baselineSeq)) throw new Error('Match response did not include a valid lastSeq.');

const clients = [];
const deliveredBySeq = new Map();
const seenByClient = new Map();
const startedAt = Date.now();
let completed = false;
let timeout;

function finish(error, result) {
  if (completed) return;
  completed = true;
  clearTimeout(timeout);
  clients.forEach((client) => client.close());
  if (error) {
    console.error(error.message);
    process.exitCode = 1;
  } else {
    console.log(`All ${count} clients received ball ${result.seq} in ${result.maxLatency}ms`);
  }
}

for (let index = 0; index < count; index++) {
  const client = new WebSocket(`ws://localhost:${port}/ws?matchId=demo&since=${baselineSeq}`);
  clients.push(client);
  seenByClient.set(client, new Set());
  client.on('message', (data) => {
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return finish(new Error('A client received invalid JSON.'));
    }
    if (message.type !== 'ball' || !Number.isInteger(message.seq) || message.seq <= baselineSeq) return;

    const seen = seenByClient.get(client);
    if (seen.has(message.seq)) return finish(new Error(`Client received duplicate sequence ${message.seq}.`));
    seen.add(message.seq);

    const delivery = deliveredBySeq.get(message.seq) || { timestamp: Date.parse(message.timestamp), receivedAt: new Map() };
    delivery.receivedAt.set(client, Date.now());
    deliveredBySeq.set(message.seq, delivery);
    if (delivery.receivedAt.size === count) {
      const maxLatency = Math.max(...delivery.receivedAt.values()) - delivery.timestamp;
      if (!Number.isFinite(maxLatency) || maxLatency < 0) return finish(new Error('Delivery timestamp was invalid.'));
      if (maxLatency > 1000) return finish(new Error(`Ball ${message.seq} took ${maxLatency}ms to reach all clients (limit 1000ms).`));
      finish(null, { seq: message.seq, maxLatency });
    }
  });
  client.on('error', () => finish(new Error('A WebSocket load-test client failed to connect.')));
}

timeout = setTimeout(() => {
  finish(new Error(`Only ${Math.max(...[...deliveredBySeq.values()].map((delivery) => delivery.receivedAt.size), 0)} of ${count} clients received the next ball within 10 seconds.`));
}, 10000);
await Promise.all(clients.map((client) => new Promise((resolve, reject) => {
  client.once('open', resolve);
  client.once('error', reject);
}))).catch((error) => finish(error));
if (!completed) console.log(`Waiting for a new delivery after sequence ${baselineSeq}…`);
while (!completed) await new Promise((resolve) => setTimeout(resolve, 50));
if (Date.now() - startedAt > 11000 && !process.exitCode) process.exitCode = 1;
process.exit(process.exitCode || 0);
