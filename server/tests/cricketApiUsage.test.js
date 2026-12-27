import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CricketApiUsageLimitError, CricketApiUsageStore } from '../src/services/cricketApiUsage.js';

describe('persistent Cricket API credit tracking', () => {
  let directory;
  let filePath;
  const now = () => new Date('2026-12-27T12:00:00.000Z');

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'krikbuzz-api-usage-'));
    filePath = join(directory, 'usage.json');
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('persists weighted requests across store instances and enforces the daily limit', async () => {
    const first = new CricketApiUsageStore({ filePath, dailyLimit: 5, now });
    const reservation = await first.reserve('match_bbb', 2);
    await first.record(reservation, { outcome: 'error', httpStatus: 200, providerStatus: 'failure' });

    const restarted = new CricketApiUsageStore({ filePath, dailyLimit: 5, now });
    await restarted.reserve('fantasySummary', 3);

    await expect(restarted.reserve('match_info', 1)).rejects.toBeInstanceOf(CricketApiUsageLimitError);
    await expect(restarted.getUsage()).resolves.toMatchObject({
      date: '2026-12-27',
      creditsUsed: 5,
      dailyLimit: 5,
      remainingCredits: 0,
      requests: [
        { endpoint: 'match_bbb', credits: 2, outcome: 'error', httpStatus: 200, providerStatus: 'failure' },
        { endpoint: 'fantasySummary', credits: 3, outcome: 'pending' }
      ]
    });
  });
});
