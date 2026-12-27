import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { CricketApiService } from '../src/services/cricketApiService.js';

function createUsageStore() {
  return {
    reserve: vi.fn().mockResolvedValue({ date: '2026-12-27', requestId: 'request-1' }),
    record: vi.fn().mockResolvedValue(undefined),
    getUsage: vi.fn().mockResolvedValue({ date: '2026-12-27', creditsUsed: 0, dailyLimit: 100, remainingCredits: 100, requests: [] })
  };
}

function providerResponse(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(payload) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Cricket Data API integration', () => {
  it('does not make provider requests when the server key is missing', async () => {
    const fetchImpl = vi.fn();
    const usageStore = createUsageStore();
    const service = new CricketApiService({ apiKey: '', fetchImpl, usageStore });

    await expect(service.currentMatches()).rejects.toMatchObject({
      status: 503,
      publicMessage: expect.stringContaining('CRICKET_API_KEY')
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(usageStore.reserve).not.toHaveBeenCalled();
  });

  it('uses the 15-minute cache duration configured for the free plan', () => {
    const previousValue = process.env.CRICKET_API_CACHE_MS;
    process.env.CRICKET_API_CACHE_MS = '900000';

    try {
      const service = new CricketApiService({ apiKey: '' });
      expect(service.cacheTtlMs).toBe(900000);
    } finally {
      if (previousValue === undefined) delete process.env.CRICKET_API_CACHE_MS;
      else process.env.CRICKET_API_CACHE_MS = previousValue;
    }
  });

  it('removes provider credentials and caches identical requests', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(providerResponse({
        apikey: 'unit-test-api-key',
        status: 'success',
        data: [{ id: 'match-1' }],
        info: { hitsToday: 1, apiKey: 'unit-test-api-key' }
      }));
    const usageStore = createUsageStore();
    const service = new CricketApiService({
      apiKey: 'unit-test-api-key',
      cacheTtlMs: 60000,
      fetchImpl,
      usageStore
    });

    const [first, second] = await Promise.all([service.currentMatches(), service.currentMatches()]);

    expect(first).toEqual({ data: [{ id: 'match-1' }], info: { hitsToday: 1 } });
    expect(second).toEqual(first);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const url = new URL(fetchImpl.mock.calls[0][0]);
    expect(url.pathname).toBe('/v1/currentMatches');
    expect(url.searchParams.get('apikey')).toBe('unit-test-api-key');
    expect(url.searchParams.get('offset')).toBe('0');
    expect(usageStore.reserve).toHaveBeenCalledTimes(1);
    expect(usageStore.reserve).toHaveBeenCalledWith('currentMatches', 1);
  });

  it('logs safe provider status details and marks unavailable ball-by-ball data', async () => {
    const secret = 'unit-test-private-key';
    const fetchImpl = vi.fn().mockResolvedValue(providerResponse({
      status: 'failure',
      message: `Ball-by-ball commentary unavailable for this match. apikey=${secret}`
    }));
    const usageStore = createUsageStore();
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const service = new CricketApiService({ apiKey: secret, fetchImpl, usageStore });

    const result = await service.ballByBall('match-123');

    expect(result).toMatchObject({ data: [], available: false });
    const url = new URL(fetchImpl.mock.calls[0][0]);
    expect(url.pathname).toBe('/v1/match_bbb');
    expect(url.searchParams.get('id')).toBe('match-123');
    const logged = JSON.parse(log.mock.calls[0][1]);
    expect(logged).toMatchObject({ httpStatus: 200, providerStatus: 'failure' });
    expect(logged.message).toContain('[REDACTED]');
    expect(JSON.stringify(logged)).not.toContain(secret);
    expect(usageStore.record).toHaveBeenCalledWith(
      expect.anything(),
      { outcome: 'error', httpStatus: 200, providerStatus: 'failure' }
    );
  });

  it('logs quota responses without exposing credentials', async () => {
    const secret = 'unit-test-private-key';
    const fetchImpl = vi.fn().mockResolvedValue(providerResponse({
      status: 'failure',
      message: 'Daily API credit limit reached'
    }, 429));
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const service = new CricketApiService({ apiKey: secret, fetchImpl, usageStore: createUsageStore() });

    await expect(service.currentMatches()).rejects.toMatchObject({
      httpStatus: 429,
      publicMessage: expect.stringContaining('credit limit')
    });
    await expect(service.currentMatches()).rejects.toMatchObject({ httpStatus: 429 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(log.mock.calls[0][1]);
    expect(logged.httpStatus).toBe(429);
    expect(JSON.stringify(logged)).not.toContain(secret);
  });

  it('supports endpoint-specific multi-credit reservations', async () => {
    const usageStore = createUsageStore();
    const fetchImpl = vi.fn().mockResolvedValue(providerResponse({ status: 'success', data: { ok: true } }));
    const service = new CricketApiService({
      apiKey: 'unit-test-api-key',
      fetchImpl,
      usageStore
    });

    await service.request('fantasySummary', { id: 'match-1' }, { credits: 3 });

    expect(usageStore.reserve).toHaveBeenCalledWith('fantasySummary', 3);
  });

  it('skips ball-by-ball requests when match info disables coverage or marks the match complete', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(providerResponse({ status: 'success', data: { id: 'finished', matchEnded: true, bbbEnabled: true } }))
      .mockResolvedValueOnce(providerResponse({ status: 'success', data: { id: 'no-bbb', matchEnded: false, bbbEnabled: false } }));
    const service = new CricketApiService({ apiKey: 'unit-test-api-key', fetchImpl, usageStore: createUsageStore() });

    await service.matchInfo('finished');
    await service.matchInfo('no-bbb');
    await expect(service.ballByBall('finished')).resolves.toMatchObject({ data: [], available: false });
    await expect(service.ballByBall('no-bbb')).resolves.toMatchObject({ data: [], available: false });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('keeps completed match info and scorecards cached beyond the live cache window', async () => {
    let clock = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(providerResponse({ status: 'success', data: { id: 'final', matchEnded: true } }))
      .mockResolvedValueOnce(providerResponse({ status: 'success', data: { scorecard: [] } }));
    const service = new CricketApiService({
      apiKey: 'unit-test-api-key',
      cacheTtlMs: 10,
      completedCacheTtlMs: 10000,
      fetchImpl,
      usageStore: createUsageStore()
    });

    await service.matchInfo('final');
    clock += 20;
    await service.matchInfo('final');
    await service.scorecard('final');
    clock += 20;
    await service.scorecard('final');

    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('serves match, scorecard and delivery data from server-only routes', async () => {
    const cricketApi = {
      currentMatches: vi.fn().mockResolvedValue({ data: [{ id: 'match-1' }], info: null }),
      matchInfo: vi.fn().mockResolvedValue({ data: { id: 'match-1' }, info: null }),
      scorecard: vi.fn().mockResolvedValue({ data: { scorecard: [] }, info: null }),
      ballByBall: vi.fn().mockResolvedValue({ data: [], info: null, available: false }),
      getUsage: vi.fn().mockResolvedValue({ creditsUsed: 4, dailyLimit: 100, remainingCredits: 96, requests: [] })
    };
    const app = createApp({ snapshot: () => ({ matchId: 'demo' }) }, undefined, undefined, cricketApi);

    const matches = await request(app).get('/api/cricket/matches');
    const info = await request(app).get('/api/cricket/matches/match-1');
    const scorecard = await request(app).get('/api/cricket/matches/match-1/scorecard');
    const balls = await request(app).get('/api/cricket/matches/match-1/balls');
    const usage = await request(app).get('/api/cricket/usage');

    expect(matches.body.matches).toEqual([{ id: 'match-1' }]);
    expect(info.body.match).toEqual({ id: 'match-1' });
    expect(scorecard.body.scorecard).toEqual({ scorecard: [] });
    expect(balls.body.balls).toEqual([]);
    expect(balls.body.available).toBe(false);
    expect(usage.body).toMatchObject({ creditsUsed: 4, dailyLimit: 100, remainingCredits: 96 });
    expect(JSON.stringify([matches.body, info.body, scorecard.body, balls.body, usage.body])).not.toContain('apikey');
  });

  it('returns a setup message when the provider is not configured', async () => {
    const app = createApp(
      { snapshot: () => ({ matchId: 'demo' }) },
      undefined,
      undefined,
      new CricketApiService({ apiKey: '' })
    );

    const response = await request(app).get('/api/cricket/matches');

    expect(response.status).toBe(503);
    expect(response.body.error).toContain('CRICKET_API_KEY');
  });
});
