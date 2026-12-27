# Mandatory and Bonus Evaluation

## Verified mandatory result: 88 / 100

| Area | Score | Evidence |
|---|---:|---|
| Project architecture and dependencies | 12 / 12 | Vite React frontend, Express/Mongoose backend, MVC service boundaries and scripts |
| Authentication and authorization | 11 / 12 | JWT, bcrypt, fan/admin roles and 401/403 behavior verified; live Mongo environment not verified |
| Database design | 10 / 12 | Required models and indexes exist; Mongo persistence, transactions and restart resume are not live-verified |
| Cricket simulator and engine | 13 / 14 | Six-ball overs, wides, no-balls, runs, wickets, chase and restart logic implemented; some unsupported dismissals remain simplified |
| Match APIs | 12 / 12 | Required health, match, replay, scorecard, stats and admin routes implemented |
| WebSocket replay and realtime | 12 / 14 | Native ws rooms, replay high-water, ordered buffering and 50-client test pass; Redis and network-scale behavior remain unverified |
| Predictions and leaderboard | 12 / 12 | Locking, duplicate prevention, settlement scoring and live refresh implemented |
| Chat and AI | 10 / 12 | Chat persistence/rate limits/moderation and grounded fallback Q&A work; live Gemini moderation and commentary are credential-dependent |
| Frontend and accessibility | 12 / 12 | All required pages, responsive breakpoints, mobile navigation, focus styles, reduced motion and API-backed data |
| Testing and documentation | 6 / 8 | 31 backend Vitest tests and 5 Playwright browser tests pass; 50-client local fan-out and reconnect replay verified; live Mongo/Gemini integration remains unverified |

## Verified bonus result: 18 / 30

| Bonus | Score | State |
|---|---:|---|
| Voice Ask the Match | 4 / 5 | Browser Speech Recognition implemented; browser compatibility not automated |
| Offline PWA | 5 / 5 | Manifest, service worker shell and IndexedDB snapshot caching implemented; full browser-offline installation was not separately exercised |
| AI innings summary | 3 / 5 | Three-highlight generation and storage/display API implemented; live Gemini summary is fallback-first |
| Wicket push notifications | 4 / 5 | VAPID routes, subscription model and push sender implemented; credentials and browser delivery unverified |
| Redis horizontal scaling | 2 / 5 | Optional pub/sub bridge and environment support implemented; multi-instance and leader-election behavior untested |

**Overall verified: 106 / 130 (mandatory 88 + bonus 18).**

## Remaining unverified or incomplete

- Live Cricket Data/CricAPI responses and account quota behavior (provider key required)
- Live MongoDB Atlas connectivity and full transaction behavior
- Live Gemini API commentary, moderation and natural-language answers
- Redis pub/sub across two real backend instances
- VAPID key generation and browser push delivery
- Physical mobile and desktop visual browser review
- Production HTTPS/WSS deployment
- Web push unsubscribe UI button beyond backend API
- Mongo restart state reconstructs the engine from persisted state, but live multi-cycle restart must still be exercised
