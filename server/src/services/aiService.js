import { GoogleGenerativeAI } from '@google/generative-ai';

class BoundedCommentaryQueue {
  constructor(limit = 20) {
    this.limit = limit;
    this.queue = [];
    this.running = false;
  }

  enqueue(ball, deliver) {
    if (this.queue.length >= this.limit) this.queue.shift();
    this.queue.push({ ball, deliver });
    this.drain();
  }

  async drain() {
    if (this.running) return;
    this.running = true;
    while (this.queue.length) {
      const job = this.queue.shift();
      let result;
      for (let attempt = 0; attempt < 2; attempt++) {
        result = await generateCommentary(job.ball);
        if (result.source === 'ai' || !process.env.GEMINI_API_KEY) break;
      }
      job.deliver(result);
    }
    this.running = false;
  }
}

export const commentaryQueue = new BoundedCommentaryQueue();

const blocked = /\b(kill|idiot|abuse|hate|damn)\b/i;

export function fallbackCommentary(ball) {
  if (ball.wicket) return `WICKET! ${ball.batsman} is out, bowled by ${ball.bowler}.`;
  if (ball.runs === 6) return `SIX! ${ball.batsman} takes ${ball.bowler} for six runs.`;
  if (ball.runs === 4) return `FOUR! ${ball.batsman} finds the boundary off ${ball.bowler}.`;
  if (ball.outcome === 'bye') return `${ball.extras} bye${ball.extras === 1 ? '' : 's'} from ${ball.bowler}.`;
  if (ball.outcome === 'leg-bye') return `${ball.extras} leg-bye${ball.extras === 1 ? '' : 's'} from ${ball.bowler}.`;
  if (!ball.isLegal) return `${ball.outcome === 'wide' ? 'Wide' : 'No-ball'} from ${ball.bowler}.`;
  if (ball.runs === 0) return `${ball.bowler} beats ${ball.batsman}; dot ball.`;
  return `${ball.batsman} scores ${ball.runs} run${ball.runs === 1 ? '' : 's'} off ${ball.bowler}.`;
}

export async function moderateText(text) {
  if (blocked.test(text)) return { allowed: false, reason: 'obvious local safety rule' };
  if (!process.env.GEMINI_API_KEY) return { allowed: true, reason: 'local-filter-pass' };
  try {
    const ai = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = ai.getGenerativeModel({ model: process.env.GEMINI_MODEL || 'gemini-1.5-flash' });
    const result = await Promise.race([
      model.generateContent(`Classify this cricket fan chat as "safe" or "unsafe". Return JSON only: {"classification":"safe|unsafe"}. Content: ${JSON.stringify(text)}`),
      new Promise((_, reject) => setTimeout(() => reject(new Error('AI timeout')), 2500))
    ]);
    const raw = result.response.text();
    const parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
    return { allowed: parsed.classification !== 'unsafe', reason: 'gemini-moderation' };
  } catch {
    return { allowed: false, reason: 'provider-failure-fail-safe' };
  }
}

export async function generateCommentary(ball) {
  if (!process.env.GEMINI_API_KEY) return { text: fallbackCommentary(ball), source: 'fallback' };
  try {
    const ai = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = ai.getGenerativeModel({ model: process.env.GEMINI_MODEL || 'gemini-1.5-flash' });
    const prompt = `Write one short cricket commentary sentence using only this verified delivery. Do not invent distances or events. JSON: ${JSON.stringify({ batsman: ball.batsman, bowler: ball.bowler, runs: ball.runs, extras: ball.extras, outcome: ball.outcome, isLegal: ball.isLegal, wicket: ball.wicket })}`;
    const result = await Promise.race([
      model.generateContent(prompt),
      new Promise((_, reject) => setTimeout(() => reject(new Error('AI timeout')), 2500))
    ]);
    return { text: result.response.text().trim().slice(0, 220), source: 'ai' };
  } catch {
    return { text: fallbackCommentary(ball), source: 'fallback' };
  }
}

export function intentFacts(question, snapshot) {
  const q = question.toLowerCase();
  let intent = null;
  let facts = {};
  let deterministic = 'I don\'t have enough match data to answer that question.';

  if (/top scorer/.test(q)) {
    const top = [...(snapshot.batters || [])].sort((a, b) => (b.runs || 0) - (a.runs || 0))[0];
    if (top) { intent = 'top_scorer'; facts = { name: top.name, runs: top.runs }; deterministic = `${top.name} is the top scorer with ${top.runs} runs.`; }
  } else if (/most wickets|top wicket/.test(q)) {
    const top = [...(snapshot.bowlers || [])].sort((a, b) => (b.wickets || 0) - (a.wickets || 0))[0];
    if (top) { intent = 'most_wickets'; facts = { name: top.name, wickets: top.wickets }; deterministic = `${top.name} has taken the most wickets with ${top.wickets}.`; }
  } else if (/required run rate/.test(q)) {
    if (snapshot.target) { const value = ((snapshot.target - snapshot.totalRuns) * 6 / Math.max(1, 120 - snapshot.legalBalls)); facts = { requiredRunRate: Number(value.toFixed(2)) }; deterministic = `The required run rate is ${facts.requiredRunRate} runs per over.`; intent = 'required_run_rate'; }
  } else if (/current run rate|run rate/.test(q)) {
    const value = snapshot.legalBalls ? (snapshot.totalRuns * 6 / snapshot.legalBalls) : 0;
    facts = { currentRunRate: Number(value.toFixed(2)) }; deterministic = `The current run rate is ${facts.currentRunRate} runs per over.`; intent = 'current_run_rate';
  } else if (/six(es)?/.test(q)) {
    const count = (snapshot.batters || []).reduce((n, batter) => n + (batter.sixes || 0), 0);
    facts = { sixes: count }; deterministic = `The total number of sixes is ${count}.`; intent = 'sixes';
  } else if (/four(s)?/.test(q)) {
    const count = (snapshot.batters || []).reduce((n, batter) => n + (batter.fours || 0), 0);
    facts = { fours: count }; deterministic = `The total number of fours is ${count}.`; intent = 'fours';
  } else if (/batting now|who is batting/.test(q)) {
    if (snapshot.striker && snapshot.nonStriker) { facts = { striker: snapshot.striker.name, nonStriker: snapshot.nonStriker.name }; deterministic = `${snapshot.striker.name} and ${snapshot.nonStriker.name} are batting.`; intent = 'batting_now'; }
  } else if (/partnership/.test(q)) {
    facts = { runs: snapshot.partnership?.runs || 0, balls: snapshot.partnership?.balls || 0 };
    deterministic = `The current partnership is ${facts.runs} runs from ${facts.balls} balls.`; intent = 'partnership';
  } else if (/target/.test(q)) {
    if (snapshot.target) { facts = { target: snapshot.target }; deterministic = `The target is ${snapshot.target} runs.`; intent = 'target'; }
  } else if (/runs needed|win/.test(q)) {
    if (snapshot.target) { const runs = Math.max(0, snapshot.target - snapshot.totalRuns); facts = { runsNeeded: runs }; deterministic = `${runs} runs are needed to win.`; intent = 'runs_needed'; }
  } else if (/dot ball/.test(q)) {
    facts = { dotBalls: snapshot.dotBalls || 0 };
    deterministic = `${facts.dotBalls} dot ball${facts.dotBalls === 1 ? '' : 's'} have been bowled.`; intent = 'dot_balls';
  } else if (/highest.{0,12}over/.test(q)) {
    const highest = (snapshot.overRuns || []).length ? Math.max(...snapshot.overRuns) : null;
    if (highest !== null) { facts = { highestScoringOverRuns: highest }; deterministic = `The highest-scoring over has ${highest} runs.`; intent = 'highest_over'; }
  } else if (/last over|previous over/.test(q)) {
    const recent = (snapshot.recentBalls || []).filter((ball) => ball.over === (snapshot.recentBalls?.at(-1)?.over));
    if (recent.length) {
      facts = { runs: recent.reduce((sum, ball) => sum + (ball.runs || 0) + (ball.extras || 0), 0), wickets: recent.filter((ball) => ball.wicket).length };
      deterministic = `The last over produced ${facts.runs} runs and ${facts.wickets} wicket${facts.wickets === 1 ? '' : 's'}.`;
      intent = 'last_over';
    }
  } else if (/previous innings|previous match|won/.test(q)) {
    deterministic = 'The result of the previous innings or match is not available yet.';
  }
  return { intent, facts, deterministic };
}

export async function groundedNaturalAnswer(question, snapshot) {
  const mapped = intentFacts(question, snapshot);
  if (!mapped.intent) return mapped.deterministic;
  if (!process.env.GEMINI_API_KEY) return mapped.deterministic;
  try {
    const ai = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = ai.getGenerativeModel({ model: process.env.GEMINI_MODEL || 'gemini-1.5-flash' });
    const prompt = `Answer the user's cricket question naturally using only these verified facts. Never add facts, player names, records or numbers not present in facts. Return plain text only.\nQuestion: ${JSON.stringify(question)}\nFacts: ${JSON.stringify(mapped.facts)}\nFactual fallback: ${JSON.stringify(mapped.deterministic)}`;
    const result = await Promise.race([
      model.generateContent(prompt),
      new Promise((_, reject) => setTimeout(() => reject(new Error('AI timeout')), 2500))
    ]);
    const answer = result.response.text().trim().slice(0, 500);
    const numericClaims = answer.match(/\d+(?:\.\d+)?/g) || [];
    const factText = JSON.stringify(mapped.facts);
    const validNumbers = numericClaims.every((number) => factText.includes(number));
    const allowedNames = [snapshot.striker?.name, snapshot.nonStriker?.name, ...(snapshot.batters || []).map((p) => p.name), ...(snapshot.bowlers || []).map((p) => p.name)].filter(Boolean);
    const hasUnverifiedName = /[A-Z][a-z]+(?: [A-Z][a-z]+)+/.test(answer) &&
      [...answer.matchAll(/[A-Z][a-z]+(?: [A-Z][a-z]+)+/g)].some((match) => !allowedNames.includes(match[0]));
    if (!validNumbers || hasUnverifiedName) return mapped.deterministic;
    return answer;
  } catch {
    return mapped.deterministic;
  }
}

export async function generateInningsHighlights(facts, fallbackHighlights) {
  if (!process.env.GEMINI_API_KEY) return { highlights: fallbackHighlights, source: 'fallback' };
  try {
    const ai = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = ai.getGenerativeModel({ model: process.env.GEMINI_MODEL || 'gemini-1.5-flash' });
    const prompt = `Write exactly three concise cricket innings highlights using only these verified facts. Return JSON only as {"highlights":["...","...","..."]}. Do not add events, player names or numbers.\nFacts: ${JSON.stringify(facts)}`;
    const result = await Promise.race([
      model.generateContent(prompt),
      new Promise((_, reject) => setTimeout(() => reject(new Error('AI timeout')), 2500))
    ]);
    const raw = result.response.text().replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.highlights) || parsed.highlights.length !== 3 ||
      parsed.highlights.some((item) => typeof item !== 'string' || !item.trim() || item.length > 220)) {
      return { highlights: fallbackHighlights, source: 'fallback' };
    }
    const verifiedText = JSON.stringify(facts);
    const verifiedNumbers = new Set(verifiedText.match(/\d+(?:\.\d+)?/g) || []);
    const allowedNames = facts.names || [];
    const valid = parsed.highlights.every((highlight) => {
      const numbers = highlight.match(/\d+(?:\.\d+)?/g) || [];
      const names = [...highlight.matchAll(/[A-Z][a-z]+(?: [A-Z][a-z]+)+/g)].map((match) => match[0]);
      return numbers.every((number) => verifiedNumbers.has(number)) &&
        names.every((name) => allowedNames.includes(name));
    });
    return valid
      ? { highlights: parsed.highlights.map((item) => item.trim()), source: 'ai' }
      : { highlights: fallbackHighlights, source: 'fallback' };
  } catch {
    return { highlights: fallbackHighlights, source: 'fallback' };
  }
}
