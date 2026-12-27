export function completedOvers(legalBalls) {
  return { completedOvers: Math.floor(legalBalls / 6), remainingBalls: legalBalls % 6 };
}

export function runRate(totalRuns, legalBalls) {
  return legalBalls ? Number(((totalRuns * 6) / legalBalls).toFixed(2)) : 0;
}

export function oversLabel(legalBalls) {
  const v = completedOvers(legalBalls);
  return `${v.completedOvers}.${v.remainingBalls}`;
}

export function requiredRunRate(target, totalRuns, legalBalls) {
  const ballsLeft = Math.max(0, 120 - legalBalls);
  const runsNeeded = Math.max(0, target - totalRuns);
  return ballsLeft ? Number(((runsNeeded * 6) / ballsLeft).toFixed(2)) : 0;
}

export function projectScore(totalRuns, legalBalls) {
  return legalBalls ? Math.round((totalRuns * 120) / legalBalls) : 0;
}

export class CricketScoringEngine {
  constructor(team, opponent, innings = 1, target = null) {
    this.innings = innings;
    this.team = team;
    this.opponent = opponent;
    this.target = target;
    this.totalRuns = 0;
    this.wickets = 0;
    this.legalBalls = 0;
    this.strikerIndex = 0;
    this.nonStrikerIndex = 1;
    this.nextBatterIndex = 2;
    this.complete = false;
    this.overRuns = [];
    this.currentOverRuns = 0;
    this.partnershipRuns = 0;
    this.partnershipBalls = 0;
    this.fallOfWickets = [];
    this.batters = team.players.map((p) => ({
      name: p.name, role: p.role, runs: 0, balls: 0, fours: 0, sixes: 0, out: false
    }));
    this.bowlers = opponent.players.map((p) => ({
      name: p.name, balls: 0, runs: 0, wickets: 0
    }));
  }

  get striker() { return this.batters[this.strikerIndex]; }
  get nonStriker() { return this.batters[this.nonStrikerIndex]; }
  get bowler() {
    const index = Math.floor(this.legalBalls / 6) % this.bowlers.length;
    return this.bowlers[index];
  }

  generateOutcome() {
    const roll = Math.random();
    if (roll < 0.015) return { kind: 'wide', runs: 1, extras: 1, isLegal: false, wicket: false };
    if (roll < 0.025) return { kind: 'no-ball', runs: 1, extras: 1, isLegal: false, wicket: false };
    if (roll < 0.035) return { kind: 'bye', runs: 1, extras: 1, isLegal: true, wicket: false };
    if (roll < 0.045) return { kind: 'leg-bye', runs: 1, extras: 1, isLegal: true, wicket: false };
    if (roll < 0.33) return { kind: 'dot', runs: 0, extras: 0, isLegal: true, wicket: false };
    if (roll < 0.57) return { kind: 'single', runs: 1, extras: 0, isLegal: true, wicket: false };
    if (roll < 0.69) return { kind: 'double', runs: 2, extras: 0, isLegal: true, wicket: false };
    if (roll < 0.72) return { kind: 'triple', runs: 3, extras: 0, isLegal: true, wicket: false };
    if (roll < 0.84) return { kind: 'four', runs: 4, extras: 0, isLegal: true, wicket: false };
    if (roll < 0.91) return { kind: 'six', runs: 6, extras: 0, isLegal: true, wicket: false };
    return { kind: 'wicket', runs: 0, extras: 0, isLegal: true, wicket: true };
  }

  bowl(outcome = this.generateOutcome()) {
    if (this.complete) return null;
    const beforeLegal = this.legalBalls;
    const batter = this.striker;
    const bowler = this.bowler;
    const runs = outcome.runs || 0;
    const extras = outcome.extras || 0;
    const batterRuns = Math.max(0, runs - extras);
    const total = runs;

    this.totalRuns += total;
    this.currentOverRuns += total;
    this.partnershipRuns += total;
    if (outcome.kind !== 'bye' && outcome.kind !== 'leg-bye') bowler.runs += total;
    if (outcome.isLegal) {
      this.legalBalls += 1;
      batter.balls += 1;
      bowler.balls += 1;
      this.partnershipBalls += 1;
      batter.runs += batterRuns;
      if (batterRuns === 4) batter.fours += 1;
      if (batterRuns === 6) batter.sixes += 1;
    }

    let dismissal = null;
    if (outcome.wicket) {
      this.wickets += 1;
      bowler.wickets += 1;
      batter.out = true;
      dismissal = 'bowled';
      this.fallOfWickets.push({ wicket: this.wickets, runs: this.totalRuns, overs: oversLabel(this.legalBalls), batter: batter.name });
      if (this.nextBatterIndex < this.batters.length) {
        this.strikerIndex = this.nextBatterIndex++;
      }
      this.partnershipRuns = 0;
      this.partnershipBalls = 0;
    }

    if (outcome.isLegal && runs % 2 === 1) {
      [this.strikerIndex, this.nonStrikerIndex] = [this.nonStrikerIndex, this.strikerIndex];
    }

    const legalAtBall = beforeLegal;
    const over = Math.floor(legalAtBall / 6) + 1;
    const ball = (legalAtBall % 6) + 1;
    let overNo = over;
    if (!outcome.isLegal) overNo = Math.floor(beforeLegal / 6) + 1;

    const completedBefore = Math.floor(beforeLegal / 6);
    if (outcome.isLegal && this.legalBalls % 6 === 0) {
      [this.strikerIndex, this.nonStrikerIndex] = [this.nonStrikerIndex, this.strikerIndex];
      this.overRuns.push(this.currentOverRuns);
      this.currentOverRuns = 0;
    }

    if (this.wickets >= 10 || this.legalBalls >= 120 ||
      (this.target && this.innings === 2 && this.totalRuns >= this.target)) {
      this.complete = true;
    }

    const result = {
      type: 'ball',
      innings: this.innings,
      over: overNo,
      ball,
      batsman: batter.name,
      bowler: bowler.name,
      runs: batterRuns,
      extras,
      isLegal: outcome.isLegal,
      wicket: outcome.wicket,
      dismissal,
      totalRuns: this.totalRuns,
      totalWickets: this.wickets,
      legalBalls: this.legalBalls,
      timestamp: new Date().toISOString(),
      striker: { name: this.striker.name, runs: this.striker.runs, balls: this.striker.balls, fours: this.striker.fours, sixes: this.striker.sixes },
      nonStriker: { name: this.nonStriker.name, runs: this.nonStriker.runs, balls: this.nonStriker.balls, fours: this.nonStriker.fours, sixes: this.nonStriker.sixes },
      bowlerStats: { name: bowler.name, balls: bowler.balls, runs: bowler.runs, wickets: bowler.wickets },
      partnership: { runs: this.partnershipRuns, balls: this.partnershipBalls },
      batters: this.batters,
      bowlers: this.bowlers,
      fallOfWickets: this.fallOfWickets,
      overRuns: this.overRuns,
      target: this.target,
      battingTeam: this.team.name,
      bowlingTeam: this.opponent.name
    };
    result.outcome = outcome.kind;
    result.completedBefore = completedBefore;
    return result;
  }
}
