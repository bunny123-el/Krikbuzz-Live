# Krikbuzz Live

Krikbuzz Live is a production-oriented real-time cricket platform built for a company recruitment assessment. It combines a React/Vite frontend with an Express, MongoDB and native `ws` backend.

## Features

- Automatic India vs Australia T20 demo match with a two-second delivery cadence
- Optional live matches from Cricket Data/CricAPI through server-side proxy routes
- JWT authentication and fan/admin roles
- Persistent ball replay and native WebSocket live updates
- Match scorecard, batting/bowling statistics and charts
- Locked one-prediction-per-over system with leaderboard settlement
- Persistent fan chat with moderation and rolling rate limits
- Grounded, allowlisted Match AI answers
- Async cricket commentary and fallback templates
- Responsive, accessible premium sports UI
- Rich live scorecard, detailed analytics, prediction countdown and fan leaderboard
- Light/dark themes, mobile sticky scoreboard and emoji fan chat

## Architecture

```mermaid
flowchart LR
  Browser[React PWA] -->|REST| API[Express MVC]
  Browser -->|Native WebSocket| WS[ws Rooms]
  API --> Engine[Cricket Scoring Engine]
  Engine --> Simulator[Always-live Simulator]
  Simulator --> Mongo[(MongoDB)]
  Simulator --> WS
  Browser -->|REST| Proxy[Cricket Data API proxy]
  Proxy -->|HTTPS, server key| CricketData[Cricket Data / CricAPI]
  API --> Mongo
  API --> Gemini[Gemini API optional]
  WS -. Redis Pub/Sub -.-> Instances[Additional API Instances]
```

The backend follows `routes -> controllers/services -> models`, with the scoring engine isolated from delivery scheduling. The simulator stores a delivery before broadcasting it.

## Database

Mongoose models cover users, matches, players, innings, balls, predictions, chat messages and innings summaries. When MongoDB is unavailable locally, the server uses an in-memory fallback so it remains runnable for evaluation.

Indexes include unique user email, unique match/seq deliveries, unique fan/over predictions, match chat ordering and replay ordering.

## Local setup

```bash
npm install
cp server/.env.example server/.env
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:5000`
- Health: `http://localhost:5000/api/health`
- WebSocket: `ws://localhost:5000/ws?matchId=demo&since=0`

Create an admin:

```bash
cd server
cp .env.example .env
npm run seed:admin
```

Set `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optionally Gemini credentials.

To enable provider-backed matches, set `CRICKET_API_KEY` in `server/.env`. Set `CRICKET_API_URL` only if using a compatible HTTPS CricAPI endpoint. The key remains on the server and is never sent to the browser. `/matches` lists provider matches; select one to see its live scorecard and available ball-by-ball feed. `/match/demo` remains the independent simulator.

## API

| Method | Path | Access |
|---|---|---|
| GET | `/api/health` | Public |
| POST | `/api/auth/signup` | Public fan signup |
| POST | `/api/auth/login` | Public |
| GET | `/api/matches` | Public |
| GET | `/api/matches/:id` | Public |
| GET | `/api/matches/:id/balls?since=seq` | Public |
| GET | `/api/matches/:id/scorecard` | Public |
| GET | `/api/matches/:id/stats` | Public |
| GET | `/api/matches/:id/predictions/status` | Public |
| POST | `/api/matches/:id/simulate` | Admin |
| POST | `/api/matches/:id/predictions` | Authenticated |
| GET | `/api/matches/:id/predictions/me` | Authenticated |
| GET | `/api/matches/:id/leaderboard` | Public |
| POST | `/api/matches/:id/chat` | Authenticated |
| GET | `/api/matches/:id/chat` | Public |
| POST | `/api/matches/:id/ask` | Public |
| GET | `/api/cricket/matches?offset=0` | Public, server-proxied provider data |
| GET | `/api/cricket/matches/:matchId` | Public, server-proxied provider data |
| GET | `/api/cricket/matches/:matchId/scorecard` | Public, server-proxied provider data |
| GET | `/api/cricket/matches/:matchId/balls` | Public, server-proxied provider data |
| GET | `/api/cricket/usage` | Public, current daily credit usage (no key data) |

The provider proxy calls `currentMatches`, `match_info`, `match_scorecard` and `match_bbb`. Responses are cached server-side for `CRICKET_API_CACHE_MS` (default 15 minutes); completed-match details and scorecards use `CRICKET_API_COMPLETED_CACHE_MS` (default 24 hours). Ball-by-ball requests are skipped when match info says `bbbEnabled: false` or the match is complete. Provider failures are logged with endpoint, match ID, HTTP status, provider status and a redacted provider message; the API key and full URL are never logged.

Actual upstream requests reserve credits in the persistent, git-ignored `server/.data/cricket-api-usage.json` ledger before they are sent. The default `CRICKET_API_DAILY_CREDIT_LIMIT` is 100; cached responses do not consume credits, while failed upstream attempts do. Current match endpoints cost one credit each. Future higher-cost endpoints must pass their known weight through the service request options (for example `{ credits: 3 }`); Fantasy endpoint costs should be configured from the provider plan rather than guessed. `GET /api/cricket/usage` reports the current UTC-day ledger. This local file is intended for a single backend instance; use shared persistent storage for multi-instance deployments.

When the provider explicitly reports unavailable ball-by-ball coverage, or `bbbEnabled` is false, the detail page shows an informational message instead of a red error. Completed matches keep their provider result and actual scorecard statistics; no synthetic deliveries or highlights are generated. Without `CRICKET_API_KEY`, the real-match page reports the missing configuration while the demo simulator continues to run.

## WebSocket reconnection

The client records the last applied `seq`. Reconnecting with `since=lastSeq` starts replay/buffer mode. The server captures a high-water mark, sends stored balls through that mark, then flushes buffered live deliveries without duplicates. The client reconnects with exponential backoff plus jitter and closes/reopens if it detects a sequence gap.

Required ball events use `type: "ball"` and contain `matchId`, `seq`, `cycleId`, innings and innings data.

## Cricket rules

Overs use the number of legal deliveries: one over is six legal balls. Wides and no-balls are extras and do not count as legal deliveries; byes and leg-byes count as legal deliveries but are not charged to the batter or bowler. Odd runs rotate strike; strike changes after six legal deliveries, wickets introduce the next batter, and T20 innings end after 120 legal deliveries, all ten wickets or successful target chase. The engine uses a simplified bowled dismissal and does not model LBW, caught, run-out or DRS.

Over numbering is one-based. A prediction for over N can be submitted only while N has not started. The prediction locks on the first delivery of the over, including illegal deliveries. Incomplete final overs are settled using runs actually scored through the match end. Correct predictions receive 10 points, adjacent buckets 3, and non-adjacent buckets 0.

## AI grounding

The Ask API maps natural-language questions to allowlisted JavaScript facts from the stored match snapshot. Gemini receives verified facts but never database queries or system secrets. Unsupported questions receive a deterministic fallback. Commentary and moderation are asynchronous or fail-safe. Missing Gemini credentials use local fallbacks.

## Testing

```bash
npm test
npm run build
npm run load:test -w server
npm run reconnect:test -w server
npm run test:e2e -w client
```

Latest local verification:

- `npm test -w server`: 31 tests passed.
- `npm run build -w client`: passed; Vite reports the existing large JavaScript bundle warning (about 792 kB).
- `npm run test:e2e -w client`: 5 browser tests passed, including 360px, 390px, 768px and desktop layouts.
- `npm run reconnect:test -w server`: missed delivery replay passed with ordered, unique sequence numbers.
- `npm run load:test -w server -- 50`: all 50 clients received the same delivery in 11 ms in the local run. This is a local measurement, not a production-network guarantee.

The WebSocket load and reconnect commands require the backend to be running. Live provider, MongoDB, Gemini, Redis and push behavior still require their respective credentials/services.

## Deployment

1. Deploy the backend on Render using the repository's `render.yaml` Blueprint. It uses the free web-service plan and an automatically generated `JWT_SECRET`.
2. Deploy the frontend on Vercel with the project root set to `client`.
3. In Vercel, set `VITE_API_URL` to the Render service's HTTPS URL and `VITE_WS_URL` to the same host using `wss://`.
4. In Render, set `CORS_ORIGIN` to the Vercel deployment origin.
5. To enable real provider matches, add `CRICKET_API_KEY` in Render's environment settings only. Never set it in Vercel.

The free Render service may sleep after inactivity, so its first request can take about a minute. Without `MONGODB_URI`, the app uses in-memory data that resets when the service restarts; configure MongoDB Atlas for persistent user and match data. Optional Gemini, Redis, and push features require their respective backend environment variables.

Never commit `.env` or credentials.

## Known limitations

- MongoDB fallback is in-memory and is not horizontally shared.
- Redis pub/sub and web push are optional future hooks rather than mandatory local infrastructure.
- Voice input depends on browser Speech Recognition support.
- The match simulator uses simplified outcomes and dismissals.
- Demo deliveries are generated every 2 seconds. The live page shows a countdown and ball-by-ball rows containing six positions per over.
- Real provider data requires a valid Cricket Data/CricAPI key and a plan covering the selected match and ball-by-ball endpoint. Provider-specific coverage and quota behavior depend on the subscription.
- Redis and Web Push are optional and require environment credentials.
- Live MongoDB Atlas and Gemini behavior require external credentials.
