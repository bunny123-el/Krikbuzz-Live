import { Router } from 'express';
import { z } from 'zod';
import { memoryStore } from '../utils/store.js';
import Ball from '../models/Ball.js';
import Prediction from '../models/Prediction.js';
import ChatMessage from '../models/ChatMessage.js';
import { requireAuth, requireAdmin } from '../middlewares/auth.js';
import { moderateText } from '../services/aiService.js';
import { publicVapidKey, saveSubscription, removeSubscription } from '../services/pushService.js';
import InningsSummary from '../models/InningsSummary.js';

export function createMatchRoutes(simulator, broadcast = () => {}, wsStats = {}) {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json({ matches: [simulator.snapshot()] });
  });
  router.get('/:id', (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    res.json(simulator.snapshot());
  });
  router.get('/:id/balls', async (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    const since = Number.parseInt(req.query.since || '0', 10);
    if (!Number.isInteger(since) || since < 0) return res.status(400).json({ error: 'since must be a non-negative integer' });
    let balls = (memoryStore.balls.get('demo') || []).filter((b) => b.seq > since).sort((a, b) => a.seq - b.seq);
    if (global.__mongoReady) {
      const stored = await Ball.find({ matchId: 'demo', seq: { $gt: since } }).sort({ seq: 1 }).lean();
      if (stored.length) balls = stored;
    }
    res.json({ balls });
  });
  router.get('/:id/scorecard', (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    const s = simulator.snapshot();
    const requestedInnings = Number.parseInt(req.query.innings || String(s.innings), 10);
    if (!Number.isInteger(requestedInnings) || requestedInnings < 1 || requestedInnings > 2) return res.status(400).json({ error: 'Innings must be 1 or 2' });
    const record = memoryStore.inningsRecords.get(`${s.cycleId}:${requestedInnings}`);
    const source = record || (requestedInnings === s.innings ? s : null);
    if (!source) return res.status(404).json({ error: 'Innings data is not available yet' });
    const balls = memoryStore.balls.get('demo') || [];
    const inningsBalls = balls.filter((ball) => ball.cycleId === s.cycleId && ball.innings === requestedInnings);
    const current = record ? false : requestedInnings === s.innings;
    const extras = inningsBalls.reduce((sum, ball) => sum + (ball.extras || 0), 0);
    const batters = source.batters || [];
    const bowlers = source.bowlers || [];
    const fours = batters.reduce((sum, batter) => sum + (batter.fours || 0), 0);
    const sixes = batters.reduce((sum, batter) => sum + (batter.sixes || 0), 0);
    const dotBalls = inningsBalls.filter((ball) => ball.isLegal && (ball.runs || 0) + (ball.extras || 0) === 0 && !ball.wicket).length;
    const legalBallCount = inningsBalls.filter((ball) => ball.isLegal).length;
    res.json({
      matchId: 'demo',
      innings: requestedInnings,
      battingTeam: source.battingTeam,
      bowlingTeam: source.bowlingTeam,
      currentStriker: current ? s.striker?.name || null : null,
      totalRuns: source.totalRuns,
      wickets: source.wickets,
      legalBalls: source.legalBalls,
      target: source.target,
      batters,
      bowlers: bowlers.map((bowler) => ({
        ...bowler,
        overs: `${Math.floor((bowler.balls || 0) / 6)}.${(bowler.balls || 0) % 6}`,
        economy: bowler.balls ? Number(((bowler.runs * 6) / bowler.balls).toFixed(2)) : 0
      })),
      fallOfWickets: source.fallOfWickets || [],
      partnership: source.partnership || { runs: 0, balls: 0 },
      extras: {
        total: extras,
        wides: inningsBalls.filter((b) => b.outcome === 'wide').reduce((n, b) => n + b.extras, 0),
        noBalls: inningsBalls.filter((b) => b.outcome === 'no-ball').reduce((n, b) => n + b.extras, 0),
        byes: inningsBalls.filter((b) => b.outcome === 'bye').reduce((n, b) => n + b.extras, 0),
        legByes: inningsBalls.filter((b) => b.outcome === 'leg-bye').reduce((n, b) => n + b.extras, 0)
      },
      boundaries: { fours, sixes },
      dotBalls,
      dotBallPercentage: legalBallCount ? Number((dotBalls * 100 / legalBallCount).toFixed(1)) : 0
    });
  });
  router.get('/:id/stats', (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    const s = simulator.snapshot();
    const requestedInnings = Number.parseInt(req.query.innings || String(s.innings), 10);
    if (!Number.isInteger(requestedInnings) || requestedInnings < 1 || requestedInnings > 2) return res.status(400).json({ error: 'Innings must be 1 or 2' });
    const record = memoryStore.inningsRecords.get(`${s.cycleId}:${requestedInnings}`);
    const source = record || (requestedInnings === s.innings ? s : null);
    if (!source) return res.status(404).json({ error: 'Innings data is not available yet' });
    const ballsLeft = Math.max(0, 120 - source.legalBalls);
    const runsNeeded = source.target ? Math.max(0, source.target - source.totalRuns) : null;
    const balls = memoryStore.balls.get('demo') || [];
    const inningsBalls = balls.filter((ball) => ball.cycleId === s.cycleId && ball.innings === requestedInnings);
    const overRuns = source.overRuns || [];
    const wicketMarkers = overRuns.map((_, index) => inningsBalls.filter((ball) => ball.wicket && ball.over === index + 1).length);
    const overLegalBalls = overRuns.map((_, index) => inningsBalls.filter((ball) => ball.over === index + 1 && ball.isLegal).length);
    const legalBallCount = inningsBalls.filter((ball) => ball.isLegal).length;
    const currentRunRate = source.legalBalls ? Number((source.totalRuns * 6 / source.legalBalls).toFixed(2)) : 0;
    res.json({
      currentRunRate,
      requiredRunRate: runsNeeded !== null && ballsLeft ? Number((runsNeeded * 6 / ballsLeft).toFixed(2)) : 0,
      projectedScore: source.legalBalls ? Math.round(source.totalRuns * 120 / source.legalBalls) : 0,
      target: source.target,
      remainingBalls: ballsLeft,
      overRuns,
      overLegalBalls,
      wicketMarkers,
      boundaries: { fours: (source.batters || []).reduce((n, p) => n + (p.fours || 0), 0), sixes: (source.batters || []).reduce((n, p) => n + (p.sixes || 0), 0) },
      dotBallPercentage: legalBallCount ? Number((inningsBalls.filter((b) => b.isLegal && (b.runs || 0) + (b.extras || 0) === 0 && !b.wicket).length * 100 / legalBallCount).toFixed(1)) : 0,
      connectedUsers: wsStats.connectedCount ? wsStats.connectedCount('demo') : 0
    });
  });
  router.post('/:id/simulate', requireAuth, requireAdmin, (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    res.json({ status: 'running', nextDeliverySeconds: 2 });
  });
  router.get('/:id/admin/status', requireAuth, requireAdmin, (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    res.json({
      status: simulator.snapshot().status,
      simulator: 'running',
      deliveryIntervalSeconds: 2,
      connectedUsers: wsStats.connectedCount ? wsStats.connectedCount('demo') : 0,
      cycleId: simulator.snapshot().cycleId
    });
  });

  router.get('/:id/predictions/status', (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    const s = simulator.snapshot();
    const nextOver = Math.floor((s.legalBalls || 0) / 6) + 1;
    const startedKey = `${s.cycleId}:${s.innings}:${nextOver}`;
    const isOpen = !s.status || s.status === 'live'
      ? !memoryStore.startedOvers.has(startedKey) && nextOver <= 20
      : false;
    const seconds = simulator.nextDeliveryAt
      ? Math.max(0, Math.ceil((simulator.nextDeliveryAt - Date.now()) / 1000))
      : 2;
    res.json({ innings: s.innings, over: nextOver, isOpen, closesInSeconds: isOpen ? seconds : 0 });
  });

  router.post('/:id/predictions', requireAuth, async (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    const schema = z.object({ innings: z.number().int().min(1).max(2), over: z.number().int().min(1).max(20), bucket: z.enum(['0-5', '6-10', '11+']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    const s = simulator.snapshot();
    if (parsed.data.innings !== s.innings) return res.status(400).json({ error: 'This innings is not active' });
    const completedOver = Math.floor((s.legalBalls || 0) / 6);
    const nextOver = completedOver + 1;
    const startedKey = `${s.cycleId}:${parsed.data.innings}:${parsed.data.over}`;
    if (parsed.data.over !== nextOver) return res.status(400).json({ error: 'Only the upcoming over is accepting predictions' });
    if (memoryStore.startedOvers.has(startedKey)) return res.status(400).json({ error: 'Over has already started or completed' });
    if (parsed.data.over > 20) return res.status(400).json({ error: 'Invalid over' });
    const key = `${req.user.id}:${s.cycleId}:${s.innings}:${parsed.data.over}`;
    if (memoryStore.predictionLocks.has(key)) return res.status(409).json({ error: 'Prediction already submitted' });
    if (memoryStore.predictions.some((p) => p.key === key)) return res.status(409).json({ error: 'Prediction already submitted' });
    memoryStore.predictionLocks.add(key);
    const prediction = { key, userId: req.user.id, username: req.user.name, matchId: 'demo', cycleId: s.cycleId, ...parsed.data, settled: false, points: 0 };
    try {
      if (global.__mongoReady) {
        try { await Prediction.create({ userId: req.user.id, matchId: 'demo', cycleId: s.cycleId, ...parsed.data }); }
        catch (error) { if (error.code === 11000) return res.status(409).json({ error: 'Prediction already submitted' }); throw error; }
      }
      memoryStore.predictions.push(prediction);
      return res.status(201).json(prediction);
    } finally {
      memoryStore.predictionLocks.delete(key);
    }
  });
  router.get('/:id/predictions/me', requireAuth, (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    res.json({ predictions: memoryStore.predictions.filter((p) => p.userId === req.user.id) });
  });
  router.get('/:id/leaderboard', (_req, res) => {
    const totals = new Map();
    for (const p of memoryStore.predictions) {
      const row = totals.get(p.userId) || { userId: p.userId, username: p.username || 'Fan', totalPoints: 0, correctPredictions: 0, totalPredictions: 0 };
      row.totalPredictions += 1;
      row.totalPoints += p.points || 0;
      if (p.points === 10) row.correctPredictions += 1;
      totals.set(p.userId, row);
    }
    const leaderboard = [...totals.values()].sort((a, b) => b.totalPoints - a.totalPoints).map((row, i) => ({
      ...row, rank: i + 1, accuracy: row.totalPredictions ? Number((row.correctPredictions * 100 / row.totalPredictions).toFixed(1)) : 0
    }));
    res.json({ leaderboard });
  });

  router.post('/:id/chat', requireAuth, async (req, res, next) => {
    try {
      if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
      const schema = z.object({ text: z.string().trim().min(1).max(500) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
      const now = Date.now();
      const window = (memoryStore.chatWindows.get(req.user.id) || []).filter((t) => now - t < 10000);
      if (window.length >= 5) return res.status(429).json({ error: 'Chat rate limit exceeded' });
      window.push(now);
      memoryStore.chatWindows.set(req.user.id, window);
      const text = parsed.data.text;
      const moderation = await moderateText(text);
      if (!moderation.allowed) {
        const reserved = memoryStore.chatWindows.get(req.user.id) || [];
        const index = reserved.lastIndexOf(now);
        if (index >= 0) reserved.splice(index, 1);
        memoryStore.chatWindows.set(req.user.id, reserved);
        return res.status(422).json({ error: 'Message rejected by safety moderation', reason: moderation.reason });
      }
      const message = { id: crypto.randomUUID(), matchId: 'demo', userId: req.user.id, username: req.user.name, text, timestamp: new Date().toISOString() };
      const history = memoryStore.chats.get('demo') || [];
      history.push(message);
      memoryStore.chats.set('demo', history.slice(-200));
      if (global.__mongoReady) await ChatMessage.create({ matchId: 'demo', userId: req.user.id, username: req.user.name, text, timestamp: message.timestamp });
      broadcast({ type: 'chat', ...message });
      res.status(201).json(message);
    } catch (error) { next(error); }
  });
  router.get('/:id/chat', (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    res.json({ messages: memoryStore.chats.get('demo') || [] });
  });

  router.get('/:id/innings-summary/:innings', async (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    const innings = Number(req.params.innings);
    if (!Number.isInteger(innings) || innings < 1 || innings > 2) return res.status(400).json({ error: 'Innings must be 1 or 2' });
    if (global.__mongoReady) {
      const summary = await InningsSummary.findOne({ matchId: 'demo', innings }).sort({ createdAt: -1 }).lean();
      if (summary) return res.json(summary);
    }
    const summary = (memoryStore.inningsSummaries || []).filter((item) => item.innings === innings).at(-1);
    res.json(summary || { matchId: 'demo', innings, highlights: [], source: 'fallback' });
  });

  router.get('/:id/push/vapid-public-key', (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    res.json({ publicKey: publicVapidKey() });
  });
  router.post('/:id/push/subscribe', requireAuth, async (req, res, next) => {
    try {
      if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
      if (!req.body?.endpoint || !req.body?.keys?.p256dh || !req.body?.keys?.auth) {
        return res.status(400).json({ error: 'Valid push subscription required' });
      }
      await saveSubscription(req.body, req.user.id);
      res.status(201).json({ subscribed: true });
    } catch (error) { next(error); }
  });
  router.post('/:id/push/unsubscribe', requireAuth, async (req, res, next) => {
    try {
      if (!req.body?.endpoint) return res.status(400).json({ error: 'Endpoint required' });
      await removeSubscription(req.body.endpoint, req.user.id);
      res.json({ subscribed: false });
    } catch (error) { next(error); }
  });

  return router;
}
