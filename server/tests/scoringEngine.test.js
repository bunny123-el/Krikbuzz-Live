import { describe, it, expect } from 'vitest';
import { CricketScoringEngine, completedOvers, runRate, oversLabel } from '../src/simulator/scoringEngine.js';
import { INDIA, AUSTRALIA } from '../src/utils/squads.js';
import { getActualBucket, settlementPoints } from '../src/services/predictionService.js';

const teamA = { name: 'India', players: INDIA };
const teamB = { name: 'Australia', players: AUSTRALIA };

describe('cricket scoring engine', () => {
  it('uses legal deliveries for over completion', () => {
    const engine = new CricketScoringEngine(teamA, teamB);
    for (let i = 0; i < 6; i++) engine.bowl({ kind: 'dot', runs: 0, extras: 0, isLegal: true, wicket: false });
    expect(completedOvers(engine.legalBalls)).toEqual({ completedOvers: 1, remainingBalls: 0 });
    expect(oversLabel(engine.legalBalls)).toBe('1.0');
  });
  it('does not count wides or no-balls as legal deliveries', () => {
    const engine = new CricketScoringEngine(teamA, teamB);
    engine.bowl({ kind: 'wide', runs: 1, extras: 1, isLegal: false, wicket: false });
    engine.bowl({ kind: 'no-ball', runs: 1, extras: 1, isLegal: false, wicket: false });
    expect(engine.legalBalls).toBe(0);
    expect(engine.totalRuns).toBe(2);
  });
  it('credits byes and leg-byes to extras without charging the bowler', () => {
    const engine = new CricketScoringEngine(teamA, teamB);
    const bowler = engine.bowler;
    const bye = engine.bowl({ kind: 'bye', runs: 1, extras: 1, isLegal: true, wicket: false });
    const legBye = engine.bowl({ kind: 'leg-bye', runs: 1, extras: 1, isLegal: true, wicket: false });
    expect(bye.totalRuns).toBe(1);
    expect(legBye.totalRuns).toBe(2);
    expect(engine.striker.runs + engine.nonStriker.runs).toBe(0);
    expect(bowler.runs).toBe(0);
  });
  it('calculates run rate safely', () => {
    expect(runRate(145, 75)).toBe(11.6);
    expect(runRate(0, 0)).toBe(0);
  });
  it('rotates strikers after an odd run', () => {
    const engine = new CricketScoringEngine(teamA, teamB);
    const first = engine.striker.name;
    engine.bowl({ kind: 'single', runs: 1, extras: 0, isLegal: true, wicket: false });
    expect(engine.striker.name).not.toBe(first);
  });
  it('ends an innings at 10 wickets', () => {
    const engine = new CricketScoringEngine(teamA, teamB);
    for (let i = 0; i < 10 && !engine.complete; i++) engine.bowl({ kind: 'wicket', runs: 0, extras: 0, isLegal: true, wicket: true });
    expect(engine.complete).toBe(true);
  });
  it('includes authoritative live score fields in every delivery', () => {
    const engine = new CricketScoringEngine(teamA, teamB);
    const ball = engine.bowl({ kind: 'six', runs: 6, extras: 0, isLegal: true, wicket: false });
    expect(ball.totalRuns).toBe(6);
    expect(ball.legalBalls).toBe(1);
    expect(ball.striker.name).toBe('Rohit Sharma');
    expect(ball.bowlerStats.name).toBeTruthy();
    expect(ball.partnership.runs).toBe(6);
    expect(ball.batters).toHaveLength(11);
  });
  it('settles prediction buckets using 10, 3 and 0 points', () => {
    expect(getActualBucket(8)).toBe('6-10');
    expect(settlementPoints('6-10', 8)).toBe(10);
    expect(settlementPoints('0-5', 8)).toBe(3);
    expect(settlementPoints('11+', 8)).toBe(3);
  });
  it('completes the chase immediately when the target is reached', () => {
    const chase = new CricketScoringEngine(teamB, teamA, 2, 7);
    const ball = chase.bowl({ kind: 'six', runs: 6, extras: 0, isLegal: true, wicket: false });
    expect(ball.totalRuns).toBe(6);
    expect(chase.complete).toBe(false);
    chase.bowl({ kind: 'single', runs: 1, extras: 0, isLegal: true, wicket: false });
    expect(chase.complete).toBe(true);
  });
});
