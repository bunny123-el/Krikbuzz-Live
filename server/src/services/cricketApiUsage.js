import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_FILE_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../../.data/cricket-api-usage.json');

export class CricketApiUsageLimitError extends Error {
  constructor() {
    super('Daily Cricket API credit limit reached.');
    this.name = 'CricketApiUsageLimitError';
    this.status = 429;
    this.code = 'CRICKET_API_CREDIT_LIMIT';
  }
}

export class CricketApiUsageStore {
  constructor({
    filePath = DEFAULT_FILE_PATH,
    dailyLimit = Number(process.env.CRICKET_API_DAILY_CREDIT_LIMIT || 100),
    now = () => new Date()
  } = {}) {
    this.filePath = filePath;
    this.dailyLimit = Number.isInteger(dailyLimit) && dailyLimit > 0 ? dailyLimit : 100;
    this.now = now;
    this.queue = Promise.resolve();
  }

  withLock(operation) {
    const pending = this.queue.then(operation);
    this.queue = pending.then(() => undefined, () => undefined);
    return pending;
  }

  currentDate() {
    return this.now().toISOString().slice(0, 10);
  }

  async readLedger() {
    try {
      const contents = await readFile(this.filePath, 'utf8');
      const ledger = JSON.parse(contents);
      if (!ledger || !ledger.days || typeof ledger.days !== 'object' || Array.isArray(ledger.days)) {
        throw new Error('Cricket API usage ledger has an invalid structure.');
      }
      return ledger;
    } catch (error) {
      if (error.code === 'ENOENT') return { days: {} };
      throw error;
    }
  }

  async writeLedger(ledger) {
    await mkdir(dirname(this.filePath), { recursive: true });
    const temporaryPath = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`;
    await writeFile(temporaryPath, JSON.stringify(ledger), 'utf8');
    await rename(temporaryPath, this.filePath);
  }

  async reserve(endpoint, credits = 1) {
    if (!Number.isInteger(credits) || credits < 1) throw new Error('Credit cost must be a positive integer.');
    return this.withLock(async () => {
      const ledger = await this.readLedger();
      const date = this.currentDate();
      const day = ledger.days[date] || { creditsUsed: 0, requests: [] };
      if (day.creditsUsed + credits > this.dailyLimit) throw new CricketApiUsageLimitError();

      const request = {
        id: randomUUID(),
        endpoint,
        credits,
        requestedAt: this.now().toISOString(),
        outcome: 'pending'
      };
      day.creditsUsed += credits;
      day.requests.push(request);
      ledger.days[date] = day;
      await this.writeLedger(ledger);
      return { date, requestId: request.id };
    });
  }

  async record(reservation, result) {
    return this.withLock(async () => {
      const ledger = await this.readLedger();
      const day = ledger.days[reservation.date];
      const request = day?.requests.find((entry) => entry.id === reservation.requestId);
      if (!request) throw new Error('Cricket API usage reservation was not found.');
      Object.assign(request, {
        outcome: result.outcome,
        httpStatus: result.httpStatus ?? null,
        providerStatus: result.providerStatus ?? null
      });
      await this.writeLedger(ledger);
    });
  }

  async getUsage() {
    return this.withLock(async () => {
      const date = this.currentDate();
      const ledger = await this.readLedger();
      const day = ledger.days[date] || { creditsUsed: 0, requests: [] };
      return {
        date,
        creditsUsed: day.creditsUsed,
        dailyLimit: this.dailyLimit,
        remainingCredits: Math.max(0, this.dailyLimit - day.creditsUsed),
        requests: day.requests.map(({ endpoint, credits, requestedAt, outcome, httpStatus, providerStatus }) => ({
          endpoint, credits, requestedAt, outcome, httpStatus, providerStatus
        }))
      };
    });
  }
}
