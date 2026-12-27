import { WebSocket } from 'ws';
import Match from '../models/Match.js';
import Ball from '../models/Ball.js';
import { CricketScoringEngine } from './scoringEngine.js';
import { INDIA, AUSTRALIA } from '../utils/squads.js';
import { memoryStore } from '../utils/store.js';
import { commentaryQueue, generateInningsHighlights } from '../services/aiService.js';
import Prediction from '../models/Prediction.js';
import { getActualBucket, settlementPoints } from '../services/predictionService.js';
import InningsSummary from '../models/InningsSummary.js';
import { sendWicketNotification } from '../services/pushService.js';

const DELIVERY_INTERVAL_MS = 2000;

export class MatchSimulator {
  constructor(broadcast) {
    this.broadcast = broadcast;
    this.running = false;
    this.timer = null;
    this.seq = 100;
    this.cycleId = 1;
    this.innings = 1;
    this.target = null;
    this.engine = null;
  }

  async initialize() {
    const teams = {
      name: 'India', shortName: 'IND', players: INDIA
    };
    const opponents = {
      name: 'Australia', shortName: 'AUS', players: AUSTRALIA
    };
    this.teams = teams;
    this.opponents = opponents;
    this.engine = new CricketScoringEngine(teams, opponents, 1);
    if (global.__mongoReady) {
      try {
        const lastBall = await Ball.findOne({ matchId: 'demo' }).sort({ seq: -1 }).lean();
        if (lastBall?.seq) this.seq = Math.max(this.seq, lastBall.seq);
        const savedMatch = await Match.findOne({ matchId: 'demo' }).lean();
        if (savedMatch?.cycleId) {
          this.cycleId = savedMatch.cycleId;
          this.innings = savedMatch.innings || 1;
          this.target = savedMatch.inningsState?.target ?? null;
          if (savedMatch.inningsState?.engine) this.restoreEngine(savedMatch.inningsState.engine);
        }
      } catch (error) { console.warn(`Could not resume match: ${error.message}`); }
    }
    const match = {
      matchId: 'demo', teamA: teams, teamB: opponents, status: 'live',
      cycleId: this.cycleId, innings: this.innings, lastSeq: this.seq
    };
    memoryStore.matches.set('demo', match);
  }

  restoreEngine(state) {
    const team = state.innings === 2 ? this.opponents : this.teams;
    const opponent = state.innings === 2 ? this.teams : this.opponents;
    const engine = new CricketScoringEngine(team, opponent, state.innings, state.target);
    Object.assign(engine, state);
    this.engine = engine;
  }

  snapshot() {
    const e = this.engine;
    const inningsBalls = (memoryStore.balls.get('demo') || []).filter((ball) =>
      ball.cycleId === this.cycleId && ball.innings === this.innings);
    return {
      matchId: 'demo',
      cycleId: this.cycleId,
      status: e?.complete ? (this.innings === 2 ? 'completed' : 'live') : 'live',
      innings: this.innings,
      teamA: this.teams,
      teamB: this.opponents,
      battingTeam: this.innings === 1 ? 'India' : 'Australia',
      bowlingTeam: this.innings === 1 ? 'Australia' : 'India',
      totalRuns: e?.totalRuns || 0,
      wickets: e?.wickets || 0,
      legalBalls: e?.legalBalls || 0,
      striker: e?.striker ? { name: e.striker.name, runs: e.striker.runs, balls: e.striker.balls } : null,
      nonStriker: e?.nonStriker ? { name: e.nonStriker.name, runs: e.nonStriker.runs, balls: e.nonStriker.balls } : null,
      bowler: e?.bowler ? { name: e.bowler.name, balls: e.bowler.balls, runs: e.bowler.runs, wickets: e.bowler.wickets } : null,
      target: this.target,
      lastSeq: this.seq,
      recentBalls: inningsBalls.slice(-12),
      batters: e?.batters || [],
      bowlers: e?.bowlers || [],
      fallOfWickets: e?.fallOfWickets || [],
      overRuns: e ? [...e.overRuns, ...(e.currentOverRuns || e.legalBalls % 6 ? [e.currentOverRuns] : [])] : [],
      recentOvers: e?.overRuns || [],
      dotBalls: inningsBalls.filter((ball) => ball.isLegal && (ball.runs || 0) + (ball.extras || 0) === 0 && !ball.wicket).length,
      partnership: e ? { runs: e.partnershipRuns, balls: e.partnershipBalls } : { runs: 0, balls: 0 }
    };
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.nextDeliveryAt = Date.now() + DELIVERY_INTERVAL_MS;
    this.timer = setInterval(async () => {
      try {
        await this.tick();
      } catch (error) {
        console.error('Simulator error:', error);
      } finally {
        this.nextDeliveryAt = Date.now() + DELIVERY_INTERVAL_MS;
      }
    }, DELIVERY_INTERVAL_MS);
  }

  stop() {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.nextDeliveryAt = null;
  }

  async tick() {
    if (!this.running || !this.engine) return;
    if (this.__tickInFlight) return;
    this.__tickInFlight = true;
    try {
      await this.runTick();
    } finally {
      this.__tickInFlight = false;
    }
  }

  async runTick() {
    if (!this.engine) return;
    if (this.engine.complete) {
      if (this.innings === 1) {
        this.target = this.engine.totalRuns + 1;
        await this.saveInningsSummary(1);
        this.innings = 2;
        this.engine = new CricketScoringEngine(this.opponents, this.teams, 2, this.target);
        memoryStore.matches.get('demo').innings = 2;
        this.broadcast({
          type: 'innings_end', matchId: 'demo', innings: 1, target: this.target,
          nextInnings: 2, battingTeam: 'Australia', timestamp: new Date().toISOString()
        });
        return;
      }
      this.broadcast({ type: 'match_end', matchId: 'demo', cycleId: this.cycleId, timestamp: new Date().toISOString(), result: this.result() });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      this.cycleId += 1;
      this.innings = 1;
      this.target = null;
      await this.saveInningsSummary(2);
      this.engine = new CricketScoringEngine(this.teams, this.opponents, 1);
      memoryStore.matches.set('demo', { matchId: 'demo', teamA: this.teams, teamB: this.opponents, status: 'live', cycleId: this.cycleId, innings: 1, lastSeq: this.seq });
      this.broadcast({ type: 'match_reset', matchId: 'demo', cycleId: this.cycleId, timestamp: new Date().toISOString() });
      return;
    }

    const beforeLegal = this.engine.legalBalls;
    const result = this.engine.bowl();
    this.seq += 1;
    Object.assign(result, { matchId: 'demo', seq: this.seq, cycleId: this.cycleId });
    memoryStore.startedOvers.add(`${this.cycleId}:${this.innings}:${result.over}`);
    const existing = memoryStore.balls.get('demo') || [];
    existing.push(result);
    memoryStore.balls.set('demo', existing);
    memoryStore.matches.get('demo').lastSeq = this.seq;
    if (global.__mongoReady) {
      try { await Ball.create(result); } catch (error) {
        if (error.code !== 11000) console.error('Ball persistence failed:', error.message);
      }
      Match.findOneAndUpdate(
        { matchId: 'demo' },
        { $set: { cycleId: this.cycleId, innings: this.innings, lastSeq: this.seq, status: 'live', inningsState: { target: this.target, engine: { ...this.engine, target: this.target } } } },
        { upsert: true }
      ).catch((error) => console.warn(`Could not persist match state: ${error.message}`));
    }
    this.broadcast(result);
    if (result.wicket) sendWicketNotification(result).catch(() => {});
    commentaryQueue.enqueue(result, (commentary) => {
      const stored = memoryStore.balls.get('demo') || [];
      const ball = stored.find((item) => item.seq === result.seq);
      if (ball) Object.assign(ball, { commentary: commentary.text, commentarySource: commentary.source });
      if (global.__mongoReady) {
        Ball.updateOne({ matchId: 'demo', seq: result.seq }, { $set: { commentary: commentary.text, commentarySource: commentary.source } }).catch(() => {});
      }
      this.broadcast({ type: 'commentary', matchId: 'demo', seq: result.seq, cycleId: result.cycleId, ...commentary, timestamp: new Date().toISOString() });
    });
    if (this.engine.legalBalls % 6 === 0 && this.engine.legalBalls > beforeLegal) this.settleOver(result.over);
    else if (this.engine.complete) this.settleOver(result.over, this.engine.currentOverRuns);
  }

  async saveInningsSummary(innings) {
    const topBatter = [...(this.engine?.batters || [])].sort((a, b) => b.runs - a.runs)[0];
    const topBowler = [...(this.engine?.bowlers || [])].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
    const teamName = this.engine?.team?.name || (innings === 1 ? 'India' : 'Australia');
    const facts = {
      team: teamName,
      innings,
      runs: this.engine?.totalRuns || 0,
      wickets: this.engine?.wickets || 0,
      overs: `${Math.floor((this.engine?.legalBalls || 0) / 6)}.${(this.engine?.legalBalls || 0) % 6}`,
      topBatter: topBatter ? { name: topBatter.name, runs: topBatter.runs, balls: topBatter.balls } : null,
      topBowler: topBowler ? { name: topBowler.name, wickets: topBowler.wickets, runs: topBowler.runs } : null,
      boundaries: {
        fours: (this.engine?.batters || []).reduce((sum, batter) => sum + (batter.fours || 0), 0),
        sixes: (this.engine?.batters || []).reduce((sum, batter) => sum + (batter.sixes || 0), 0)
      },
      names: [teamName, topBatter?.name, topBowler?.name].filter(Boolean)
    };
    const highlights = [
      `${teamName} finished with ${facts.runs} runs for ${facts.wickets} wickets.`,
      topBatter ? `${topBatter.name} top-scored with ${topBatter.runs} runs from ${topBatter.balls} balls.` : 'No batting highlight is available.',
      topBowler ? `${topBowler.name} led the bowling figures with ${topBowler.wickets} wickets.` : 'No bowling highlight is available.'
    ].slice(0, 3);
    const summary = { matchId: 'demo', cycleId: this.cycleId, innings, highlights, source: 'fallback' };
    memoryStore.inningsSummaries = memoryStore.inningsSummaries || [];
    memoryStore.inningsSummaries.push(summary);
    memoryStore.inningsRecords.set(`${this.cycleId}:${innings}`, {
      cycleId: this.cycleId,
      innings,
      battingTeam: innings === 1 ? 'India' : 'Australia',
      bowlingTeam: innings === 1 ? 'Australia' : 'India',
      totalRuns: this.engine?.totalRuns || 0,
      wickets: this.engine?.wickets || 0,
      legalBalls: this.engine?.legalBalls || 0,
      target: this.target,
      batters: structuredClone(this.engine?.batters || []),
      bowlers: structuredClone(this.engine?.bowlers || []),
      fallOfWickets: structuredClone(this.engine?.fallOfWickets || []),
      partnership: { runs: this.engine?.partnershipRuns || 0, balls: this.engine?.partnershipBalls || 0 },
      overRuns: structuredClone([
        ...(this.engine?.overRuns || []),
        ...(this.engine && (this.engine.currentOverRuns || this.engine.legalBalls % 6) ? [this.engine.currentOverRuns] : [])
      ])
    });
    if (global.__mongoReady) {
      await InningsSummary.create(summary).catch((error) => console.warn(`Could not save innings summary: ${error.message}`));
    }
    this.broadcast({ type: 'innings_summary', matchId: 'demo', ...summary, timestamp: new Date().toISOString() });
    if (process.env.GEMINI_API_KEY) {
      generateInningsHighlights(facts, highlights).then(async (result) => {
        if (result.source !== 'ai') return;
        Object.assign(summary, result);
        if (global.__mongoReady) {
          await InningsSummary.updateOne(
            { matchId: 'demo', cycleId: summary.cycleId, innings },
            { $set: { highlights: result.highlights, source: result.source } }
          );
        }
        this.broadcast({ type: 'innings_summary', matchId: 'demo', ...summary, timestamp: new Date().toISOString() });
      }).catch((error) => console.warn(`Could not generate innings summary: ${error.message}`));
    }
  }

  settleOver(over, providedRuns) {
    const actualRuns = providedRuns ?? this.engine.overRuns.at(-1) ?? 0;
    for (const prediction of memoryStore.predictions) {
      if (prediction.settled || prediction.cycleId !== this.cycleId || prediction.innings !== this.innings || prediction.over !== over) continue;
      prediction.actualRuns = actualRuns;
      prediction.points = settlementPoints(prediction.bucket, actualRuns);
      prediction.settled = true;
      if (global.__mongoReady) {
        Prediction.updateOne(
          { userId: prediction.userId, matchId: 'demo', cycleId: this.cycleId, innings: this.innings, over, settled: false },
          { $set: { actualRuns, points: prediction.points, settled: true } }
        ).catch((error) => console.error('Prediction settlement failed:', error.message));
      }
    }
    this.broadcast({ type: 'leaderboard', matchId: 'demo', cycleId: this.cycleId, over, actualRuns, timestamp: new Date().toISOString() });
  }

  result() {
    if (this.innings !== 2) return null;
    if (this.engine.totalRuns >= this.target) return { winner: 'Australia', margin: `${10 - this.engine.wickets} wickets` };
    return { winner: 'India', margin: `${this.target - 1 - this.engine.totalRuns} runs` };
  }
}
