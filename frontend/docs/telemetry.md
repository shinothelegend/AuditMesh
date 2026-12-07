# Connecting to the telemetry API

The frontend never talks to the chain. It reads the validator's telemetry API (`backend/api/server.py`), whose
contract is [`docs/telemetry-api.md`](../../docs/telemetry-api.md) (v1.1). `lib/types.ts` mirrors those types.

## Three ways to run

| Mode | Backend command (from `backend/`) | Frontend | Needs |
|---|---|---|---|
| Demo replay | none | `NEXT_PUBLIC_TELEMETRY_URL` unset | nothing |
| Recorded rounds | `python scripts/load_replay.py fixtures/replays/*.json && uvicorn api.server:app --port 8000` | `NEXT_PUBLIC_TELEMETRY_URL=http://localhost:8000` | Python 3.11+ |
| Live subnet on a mock chain | `./scripts/run_mock.sh` (validator + 3 miners + API on :8000) | same | Foundry (forge 1.5, solc 0.8.28) |
| Testnet / localnet | run the validator with the Bittensor chain adapter, then the API | point at the API host | subtensor, registered NetUID |

The recorded fixtures hold four closed rounds (access-control, oracle, unchecked-return, reentrancy), each with an
honest miner, a copier and a cheater, so duplicates and rejections are visible.

## Data flow

```
          REST snapshot on load                       SSE /api/stream
 /api/contracts  /api/rounds?limit=20       round · contract · commitment · submission
 /api/rounds/current  /api/metagraph        trace · metagraph · ping
 /api/rounds/{id}/commitments                        │
 /api/rounds/{id}/submissions (closed only)          │
                 │                                   │
                 └──────────► lib/state.ts reducer ◄─┘
                                     │
                        React context (useT) → pages
```

- `lib/live.ts` loads the snapshot, then opens `EventSource(<url>/api/stream)`. On error it closes, waits 3 s,
  reloads the snapshot and reconnects. The header dot shows `live`, `connecting` or `offline`.
- Commitments carry `roundId` (v1.1). Older payloads without it are filed under the current round.
- Submissions and traces are requested only for closed rounds. Opening an older round's page fetches its round,
  commitments and submissions on demand.
- Contract ids contain `@` (e.g. `vault-reentrancy@r-000003`); the client encodes them where they appear in URLs.

## Deploying

Any static-friendly Next host works (Vercel, a Node server with `npm start`, or a container). Set
`NEXT_PUBLIC_TELEMETRY_URL` at build time to the public URL of the API, and make sure the API sends CORS headers
for the frontend's origin (the backend allows `*` by default) and keeps SSE connections open through any proxy
(disable response buffering for `/api/stream`).

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Header says `offline`, panels show "Validator unreachable" | API not running or wrong URL; check `curl $URL/api/health` |
| Data loads but nothing updates | SSE blocked by a proxy; check `curl -N $URL/api/stream` prints events |
| "DEMO REPLAY" banner still shows | `NEXT_PUBLIC_TELEMETRY_URL` was not set at build time; rebuild |
| Results tab says "Sealed until the round closes" | Expected: submissions are revealed only after the blue phase |
