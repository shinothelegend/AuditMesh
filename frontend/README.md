# AuditMesh · Exploit Arena (frontend)

Web console for the AuditMesh subnet: live rounds, sealed commitments, revealed exploits (Red Team, mechanism 0,
60%) and patches (Blue Team, mechanism 1, 40%), Solidity diffs, Anvil traces and the two-mechanism metagraph.
It only reads the validator's telemetry API (REST + SSE); it needs no wallet or chain RPC.

Next.js 16 (App Router, Cache Components) · React 19 · Tailwind CSS v4 · framer-motion.

## Run

```bash
npm install
npm run dev                      # http://localhost:3000, in-browser demo replay
```

Against real validator data (recorded rounds, no Foundry needed):

```bash
# backend/
pip install -e '.[dev]'
python scripts/load_replay.py fixtures/replays/*.json
uvicorn api.server:app --port 8000

# frontend/
cp .env.example .env.local
npm run dev
```

`npm run build` type-checks and builds; `npm start` serves it; `npm run lint` runs ESLint.

## Configuration

| Variable | Meaning |
|---|---|
| `NEXT_PUBLIC_TELEMETRY_URL` | Base URL of the telemetry API. Unset: the app runs a simulator, labelled **DEMO REPLAY** everywhere it shows. Inlined at build time, so rebuild after changing it. |

## Routes

| Route | Shows |
|---|---|
| `/` | Landing: what the subnet does, live round, Red vs Blue split, round lifecycle, defences, leaders |
| `/arena` | Live round with phase timer, KPIs, sealed commitments, validator log, ranked results, top miners |
| `/rounds` | All rounds with target, phase, commitments and winners |
| `/rounds/[id]` | Results per mechanism with an inspector (diff, exploit source, Anvil trace), commitments, target source. `?sub=<id>` opens a submission. |
| `/contracts` | Audit queue (active, queued, completed) with Solidity source |
| `/metagraph` | Subnet stats and a sortable neuron table with incentive per mechanism |

Submissions are fetched only after their round closes (the API returns 403 before that), so an open round shows
commitment hashes only.

## Code map

```
app/            routes; layout.tsx mounts fonts, TelemetryProvider and Shell; globals.css holds tokens
components/     Shell (nav, status, page transitions), Landing, Arena, RoundsList, RoundDetail, Contracts,
                MetagraphView, shared ui.tsx and motion.tsx primitives
lib/            types.ts (API contract), state.ts (one reducer), live.ts (REST + SSE client),
                mock.ts + fixtures.ts (demo replay), format.ts, diff.ts, solidity.tsx
```

- [docs/telemetry.md](docs/telemetry.md): how the app connects to the API, data flow, deploying, troubleshooting.
- [docs/design.md](docs/design.md): tokens, type, layout system and motion.
