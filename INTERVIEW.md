# Technical Interview Notes

## 1. Reconnecting missed deliveries
The client retains the last applied sequence number. On reconnect it sends `since=lastSeq`. The server first records a high-water mark, retrieves stored deliveries greater than `since` and up to that mark, sends replay in ascending sequence, then flushes deliveries buffered while replay was in progress.

## 2. Preventing AI hallucinations
Ask the Match uses intent recognition to call allowlisted JavaScript calculations. Gemini receives only verified facts and cannot generate queries or invent database values. If output cannot be validated or the provider fails, the server returns deterministic data or "I don't have enough match data".

## 3. What breaks first at 100,000 users
The first bottlenecks are process memory and CPU fan-out, followed by WebSocket file descriptors and OS/network limits. MongoDB delivery writes and per-client JSON serialization also become expensive. Horizontal Redis fan-out, shared replay storage, connection gateways and backpressure are required.

## 4. Redis horizontal scaling
Redis pub/sub distributes simulator broadcasts among backend instances, while MongoDB remains the durable replay source and only one leader process owns the simulator. Shared Redis state can centralize chat and authentication rate limits.

## 5. Duplicate predictions
Predictions have a unique MongoDB compound index for user, match, cycle, innings and over. An additional in-process memory check provides immediate feedback. Late predictions are checked against the current innings and over before insertion.

## 6. Cricket scoring engine
The scoring engine receives a batter, bowler and outcome. It only increments legal deliveries for legal balls, tracks batter and bowler figures, rotates strike for odd runs and after an over, introduces the next batter on wicket, and checks innings completion independently from delivery scheduling.

## 7. Native WebSockets
Native WebSockets avoid Socket.IO protocol wrapping and match the required `ws://` contract. The server controls replay, room membership, heartbeat, JSON framing and backpressure directly.

## 8. Complete architecture
React communicates through Axios REST and native WebSocket. Express routes call services and lightweight controllers. Mongoose persists data. The simulator owns match state and schedules the engine. ws maintains match rooms and replay. Optional Gemini and Redis are isolated behind service boundaries.
