import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { memoryStore } from '../src/utils/store.js';

const simulator = {
  snapshot: () => ({ matchId: 'demo', cycleId: 1, innings: 1, status: 'live', battingTeam: 'India', totalRuns: 0, wickets: 0, legalBalls: 0, teamA: { name: 'India' }, teamB: { name: 'Australia' }, batters: [], bowlers: [], recentBalls: [], overRuns: [], partnership: { runs: 0, balls: 0 } }),
};
const app = createApp(simulator);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-vitest';
global.__mongoReady = false;

describe('required API contracts', () => {
  it('returns health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
  it('signs up and returns the public fan shape', async () => {
    const res = await request(app).post('/api/auth/signup').send({ name: 'Test Fan', email: 'fan@example.com', password: 'StrongPassword123' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('fan');
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });
  it('rejects missing authentication on admin simulation', async () => {
    const res = await request(app).post('/api/matches/demo/simulate');
    expect(res.status).toBe(401);
  });
  it('returns match replay shape', async () => {
    const res = await request(app).get('/api/matches/demo/balls?since=0');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('balls');
  });
  it('reports prediction lock status from the server', async () => {
    memoryStore.startedOvers.delete('1:1:1');
    try {
      const open = await request(app).get('/api/matches/demo/predictions/status');
      expect(open.body).toMatchObject({ innings: 1, over: 1, isOpen: true, closesInSeconds: 2 });
      memoryStore.startedOvers.add('1:1:1');
      const locked = await request(app).get('/api/matches/demo/predictions/status');
      expect(locked.body.isOpen).toBe(false);
    } finally {
      memoryStore.startedOvers.delete('1:1:1');
    }
  });
  it('returns 404 for unknown match', async () => {
    expect((await request(app).get('/api/matches/unknown')).status).toBe(404);
  });
  it('locks and prevents duplicate fan predictions', async () => {
    const signup = await request(app).post('/api/auth/signup').send({ name: 'Predict Fan', email: 'predict@example.com', password: 'StrongPassword123' });
    const token = signup.body.token;
    const requests = Array.from({ length: 8 }, () => request(app).post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`).send({ innings: 1, over: 1, bucket: '6-10' }));
    const responses = await Promise.all(requests);
    expect(responses.filter((res) => res.status === 201)).toHaveLength(1);
    expect(responses.some((res) => res.status === 409)).toBe(true);
  });
  it('rejects abusive chat and applies the rolling 5-message limit', async () => {
    const signup = await request(app).post('/api/auth/signup').send({ name: 'Chat Fan', email: 'chat@example.com', password: 'StrongPassword123' });
    const token = signup.body.token;
    const abusive = await request(app).post('/api/matches/demo/chat').set('Authorization', `Bearer ${token}`).send({ text: 'You are an idiot' });
    expect(abusive.status).toBe(422);
    const results = [];
    for (let i = 0; i < 6; i++) {
      results.push((await request(app).post('/api/matches/demo/chat').set('Authorization', `Bearer ${token}`).send({ text: `Great shot ${i}` })).status);
    }
    expect(results.slice(0, 5).every((status) => status === 201)).toBe(true);
    expect(results[5]).toBe(429);
  });
  it('rejects predictions after an over starts, including for illegal deliveries', async () => {
    const signup = await request(app).post('/api/auth/signup').send({ name: 'Locked Fan', email: 'locked@example.com', password: 'StrongPassword123' });
    memoryStore.startedOvers.add('1:1:1');
    const res = await request(app).post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${signup.body.token}`)
      .send({ innings: 1, over: 1, bucket: '11+' });
    expect(res.status).toBe(400);
  });
  it('returns enriched scorecard and analytics data', async () => {
    const scorecard = await request(app).get('/api/matches/demo/scorecard?innings=1');
    expect(scorecard.status).toBe(200);
    expect(scorecard.body).toHaveProperty('batters');
    expect(scorecard.body).toHaveProperty('bowlers');
    expect(scorecard.body).toHaveProperty('extras');
    expect(scorecard.body).toHaveProperty('fallOfWickets');
    expect(scorecard.body).toHaveProperty('partnership');
    const stats = await request(app).get('/api/matches/demo/stats');
    expect(stats.status).toBe(200);
    expect(stats.body).toHaveProperty('projectedScore');
    expect(stats.body).toHaveProperty('remainingBalls');
    expect(stats.body).toHaveProperty('boundaries');
    expect(stats.body).toHaveProperty('dotBallPercentage');
    expect(stats.body).toHaveProperty('overLegalBalls');
  });
  it('reports extras by type and excludes scored byes from dot-ball analytics', async () => {
    const priorBalls = memoryStore.balls.get('demo');
    memoryStore.balls.set('demo', [
      { cycleId: 1, innings: 1, seq: 1, over: 1, runs: 0, extras: 1, outcome: 'bye', isLegal: true, wicket: false },
      { cycleId: 1, innings: 1, seq: 2, over: 1, runs: 0, extras: 0, outcome: 'dot', isLegal: true, wicket: false }
    ]);
    try {
      const scorecard = await request(app).get('/api/matches/demo/scorecard?innings=1');
      const stats = await request(app).get('/api/matches/demo/stats?innings=1');

      expect(scorecard.body.extras).toMatchObject({ total: 1, byes: 1, legByes: 0 });
      expect(scorecard.body.dotBalls).toBe(1);
      expect(scorecard.body.dotBallPercentage).toBe(50);
      expect(stats.body.dotBallPercentage).toBe(50);
    } finally {
      if (priorBalls) memoryStore.balls.set('demo', priorBalls);
      else memoryStore.balls.delete('demo');
    }
  });
});
