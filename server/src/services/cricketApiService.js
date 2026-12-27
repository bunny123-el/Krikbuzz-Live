import { CricketApiUsageLimitError, CricketApiUsageStore } from './cricketApiUsage.js';

const DEFAULT_BASE_URL = 'https://api.cricapi.com/v1/';
const DEFAULT_CACHE_TTL_MS = 900000;
const DEFAULT_COMPLETED_CACHE_TTL_MS = 86400000;
const REQUEST_TIMEOUT_MS = 8000;

export class CricketApiError extends Error {
  constructor(status, message, { code = 'CRICKET_API_ERROR', httpStatus = null, providerStatus = null } = {}) {
    super(message);
    this.name = 'CricketApiError';
    this.status = status;
    this.publicMessage = message;
    this.code = code;
    this.httpStatus = httpStatus;
    this.providerStatus = providerStatus;
  }
}

function isCompletedMatch(match) {
  if (match?.matchEnded === true || match?.matchEnded === 1 || match?.matchEnded === 'true') return true;
  return /\b(won by|draw|tied|abandoned|no result|completed|match ended)\b/i.test(match?.status || '');
}

function providerErrorMessage(payload) {
  const candidates = [payload?.message, payload?.msg, payload?.reason, payload?.error?.message, payload?.error];
  const value = candidates.find((candidate) => typeof candidate === 'string' && candidate.trim());
  return value || '';
}

function isUnavailableBallData(message) {
  return /\b(no (ball[- ]by[- ]ball|commentary|delivery|data)|not (available|enabled|supported|found)|unavailable|coverage not available)\b/i.test(message);
}

function isQuotaOrAccessError(message, httpStatus) {
  return httpStatus === 401 || httpStatus === 403 || httpStatus === 429 ||
    /\b(quota|credits?|rate limit|subscription|plan|unauthori[sz]ed|forbidden|api key|expired)\b/i.test(message);
}

function sanitizeProviderValue(value, apiKey) {
  if (typeof value === 'string') {
    let safe = apiKey
      ? value.split(apiKey).join('[REDACTED]').split(encodeURIComponent(apiKey)).join('[REDACTED]')
      : value;
    return safe.replace(/([?&]apikey=)[^&\s"'<>]+/gi, '$1[REDACTED]');
  }
  if (Array.isArray(value)) return value.map((item) => sanitizeProviderValue(item, apiKey));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .filter(([key]) => !/^api[-_]?key$/i.test(key))
      .map(([key, item]) => [key, sanitizeProviderValue(item, apiKey)]));
  }
  return value;
}

export class CricketApiService {
  constructor({
    apiKey = process.env.CRICKET_API_KEY,
    baseUrl = process.env.CRICKET_API_URL || DEFAULT_BASE_URL,
    cacheTtlMs = Number(process.env.CRICKET_API_CACHE_MS || DEFAULT_CACHE_TTL_MS),
    completedCacheTtlMs = Number(process.env.CRICKET_API_COMPLETED_CACHE_MS || DEFAULT_COMPLETED_CACHE_TTL_MS),
    dailyCreditLimit = Number(process.env.CRICKET_API_DAILY_CREDIT_LIMIT || 100),
    creditCosts = {},
    usageStore = new CricketApiUsageStore({ dailyLimit: dailyCreditLimit }),
    timeoutMs = REQUEST_TIMEOUT_MS,
    fetchImpl = globalThis.fetch
  } = {}) {
    this.apiKey = apiKey?.trim() || '';
    this.baseUrl = new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
    if (this.baseUrl.protocol !== 'https:') throw new Error('CRICKET_API_URL must use HTTPS.');
    this.cacheTtlMs = Number.isFinite(cacheTtlMs) && cacheTtlMs > 0 ? cacheTtlMs : DEFAULT_CACHE_TTL_MS;
    this.completedCacheTtlMs = Number.isFinite(completedCacheTtlMs) && completedCacheTtlMs > 0
      ? completedCacheTtlMs
      : DEFAULT_COMPLETED_CACHE_TTL_MS;
    this.timeoutMs = timeoutMs;
    this.fetchImpl = fetchImpl;
    this.creditCosts = creditCosts;
    this.usageStore = usageStore;
    this.cache = new Map();
    this.errorCache = new Map();
    this.inFlight = new Map();
    this.completedMatches = new Set();
    this.ballByBallDisabled = new Set();
  }

  currentMatches(offset = 0) {
    return this.request('currentMatches', { offset });
  }

  matchInfo(id) {
    return this.request('match_info', { id });
  }

  scorecard(id) {
    return this.request('match_scorecard', { id });
  }

  ballByBall(id) {
    if (this.completedMatches.has(id) || this.ballByBallDisabled.has(id)) {
      return Promise.resolve({ data: [], info: null, available: false });
    }
    return this.request('match_bbb', { id });
  }

  getUsage() {
    return this.usageStore.getUsage();
  }

  async request(endpoint, params, { credits = this.creditCosts[endpoint] ?? 1 } = {}) {
    if (!this.apiKey || this.apiKey.toLowerCase() === 'your_api_key_here') {
      throw new CricketApiError(503, 'Cricket API is not configured. Set CRICKET_API_KEY on the server.');
    }
    if (!this.fetchImpl) throw new CricketApiError(503, 'This server does not support outbound API requests.');

    const cacheKey = `${endpoint}?${new URLSearchParams(params)}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    const cachedError = this.errorCache.get(cacheKey);
    if (cachedError && cachedError.expiresAt > Date.now()) throw cachedError.error;
    if (cachedError) this.errorCache.delete(cacheKey);
    if (this.inFlight.has(cacheKey)) return this.inFlight.get(cacheKey);

    const pending = this.fetchTracked(endpoint, params, credits);
    this.inFlight.set(cacheKey, pending);
    try {
      const value = await pending;
      const ttl = this.completedMatches.has(params.id) ? this.completedCacheTtlMs : this.cacheTtlMs;
      this.cache.set(cacheKey, { value, expiresAt: Date.now() + ttl });
      this.errorCache.delete(cacheKey);
      return value;
    } catch (error) {
      if (error instanceof CricketApiError && error.httpStatus !== null) {
        const ttl = this.completedMatches.has(params.id) ? this.completedCacheTtlMs : this.cacheTtlMs;
        this.errorCache.set(cacheKey, { error, expiresAt: Date.now() + ttl });
      }
      throw error;
    } finally {
      this.inFlight.delete(cacheKey);
    }
  }

  async fetchTracked(endpoint, params, credits) {
    let reservation;
    try {
      reservation = await this.usageStore.reserve(endpoint, credits);
    } catch (error) {
      if (error instanceof CricketApiUsageLimitError) {
        throw new CricketApiError(429, error.message, { code: error.code });
      }
      throw error;
    }

    try {
      const result = await this.fetchData(endpoint, params);
      await this.usageStore.record(reservation, {
        outcome: 'success',
        httpStatus: result.httpStatus,
        providerStatus: result.providerStatus
      });
      const response = { data: result.data, info: result.info };
      if (result.available !== undefined) response.available = result.available;
      return response;
    } catch (error) {
      await this.usageStore.record(reservation, {
        outcome: 'error',
        httpStatus: error.httpStatus,
        providerStatus: error.providerStatus
      });
      if (error.code === 'BALL_BY_BALL_UNAVAILABLE') {
        return { data: [], info: null, available: false };
      }
      throw error;
    }
  }

  async fetchData(endpoint, params) {
    const url = new URL(endpoint, this.baseUrl);
    url.searchParams.set('apikey', this.apiKey);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    let response;
    try {
      response = await this.fetchImpl(url, { signal: controller.signal });
    } catch (error) {
      if (controller.signal.aborted) throw new CricketApiError(504, 'Cricket data provider timed out.');
      throw new CricketApiError(502, 'Unable to reach the cricket data provider.');
    } finally {
      clearTimeout(timeout);
    }

    let responseText;
    try {
      responseText = await response.text();
    } catch {
      this.logProviderFailure(endpoint, params, response.status, null, 'Unable to read provider response body.');
      throw new CricketApiError(502, 'Cricket data provider returned an unreadable response.', { httpStatus: response.status });
    }
    let payload;
    try {
      payload = JSON.parse(responseText);
    } catch {
      this.logProviderFailure(endpoint, params, response.status, null, 'Provider response was not valid JSON.');
      throw new CricketApiError(502, 'Cricket data provider returned invalid JSON.', { httpStatus: response.status });
    }

    const message = providerErrorMessage(payload);
    const providerStatus = typeof payload?.status === 'string' ? payload.status : null;
    const hasData = payload?.data !== undefined && payload.data !== null;
    if (!response.ok || providerStatus !== 'success' || !hasData) {
      const safeMessage = this.sanitizeProviderMessage(message);
      this.logProviderFailure(endpoint, params, response.status, providerStatus, safeMessage);
      const unavailable = endpoint === 'match_bbb' && response.ok &&
        ((providerStatus === 'success' && !hasData) || (isUnavailableBallData(safeMessage) && !isQuotaOrAccessError(safeMessage, response.status)));
      if (unavailable) {
        throw new CricketApiError(404, 'Ball-by-ball commentary is unavailable for this match.', {
          code: 'BALL_BY_BALL_UNAVAILABLE',
          httpStatus: response.status,
          providerStatus
        });
      }
      const reason = safeMessage ? `: ${safeMessage}` : '';
      const providerHttpStatus = response.status ? ` (HTTP ${response.status})` : '';
      throw new CricketApiError(502, `Cricket data provider could not return the requested data${providerHttpStatus}${reason}`, {
        code: 'CRICKET_API_PROVIDER_RESPONSE',
        httpStatus: response.status,
        providerStatus
      });
    }

    if (endpoint === 'match_info' && params.id) {
      if (payload.data.bbbEnabled === false || payload.data.bbbEnabled === 0 || payload.data.bbbEnabled === 'false') {
        this.ballByBallDisabled.add(params.id);
      }
      if (isCompletedMatch(payload.data)) this.completedMatches.add(params.id);
    }
    return {
      data: sanitizeProviderValue(payload.data, this.apiKey),
      info: sanitizeProviderValue(payload.info || null, this.apiKey),
      httpStatus: response.status,
      providerStatus
    };
  }

  sanitizeProviderMessage(message) {
    if (!message) return '';
    let safe = String(message);
    if (this.apiKey) {
      safe = safe.split(this.apiKey).join('[REDACTED]');
      safe = safe.split(encodeURIComponent(this.apiKey)).join('[REDACTED]');
    }
    return safe
      .replace(/([?&]apikey=)[^&\s"'<>]+/gi, '$1[REDACTED]')
      .replace(/\b(api[-_ ]?key\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]')
      .slice(0, 300);
  }

  logProviderFailure(endpoint, params, httpStatus, providerStatus, message) {
    console.warn('[CricketAPI] provider request failed', JSON.stringify({
      endpoint,
      matchId: params.id || undefined,
      httpStatus,
      providerStatus,
      message: this.sanitizeProviderMessage(message)
    }));
  }
}
