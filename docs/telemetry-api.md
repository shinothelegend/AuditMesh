# Telemetry API (v1.1)

The validator writes every round to a SQLite store; `backend/api/server.py` serves it read-only to the Exploit Arena.
The contract is stable: only additive changes (v1.1 added `Commitment.roundId`).
Base URL: `NEXT_PUBLIC_TELEMETRY_URL` (default `http://localhost:8000`). JSON, CORS open, read-only, no auth.
All timestamps are unix seconds (number). All wei/token amounts are decimal strings. `mechanism` 0 = Red (exploit), 1 = Blue (patch).

## Types

```ts
type Phase = "red" | "blue" | "scoring" | "closed";
// red:     miners submit exploits (mech 0); only commitments are public
// blue:    miners submit patches against target + reference exploit (mech 1); only commitments are public
// scoring: deadlines passed, validator is running the sandbox
// closed:  scores final, submissions revealed

interface Round {
  id: string;               // e.g. "r-000042"
  contractId: string;
  phase: Phase;
  startedAt: number;
  redDeadline: number;      // end of red phase
  blueDeadline: number;     // end of blue phase
  closedAt: number | null;
  startBlock: number;
  currentBlock: number;
  commitmentCount: number;
  winnerRed: number | null; // uid
  winnerBlue: number | null;// uid
}

interface Contract {
  id: string;               // e.g. "vault-reentrancy@r-000042" (seed id + round mutation)
  seedId: string;           // e.g. "vault-reentrancy"
  name: string;             // e.g. "EtherVault"
  vulnClass: string;        // "reentrancy" | "access-control" | "oracle" | "rounding" | "unchecked-call" | ...
  invariant: string;        // human sentence, e.g. "vault ETH balance >= sum of deposits"
  source: string;           // Solidity source shown to miners
  status: "queued" | "active" | "exploited" | "patched" | "unbroken";
  addedAt: number;
}

interface Commitment {      // public while the round is open (and kept after close)
  roundId: string;          // added in v1.1
  uid: number;
  hotkey: string;
  mechanism: 0 | 1;
  hash: string;             // "0x" + sha256 of the submission
  block: number;            // block the commitment landed in (localnet/testnet) or validator receive block
  at: number;
}

interface Submission {      // only returned once round.phase === "closed"
  id: string;
  roundId: string;
  uid: number;
  hotkey: string;
  mechanism: 0 | 1;
  hash: string;             // matches the Commitment
  astHash: string;          // normalised AST hash used for dedup
  duplicateOf: string | null; // submission id this duplicates
  passed: boolean;          // mech 0: invariant broken; mech 1: all gates passed
  rejectReason: string | null; // e.g. "uses vm cheatcode", "compile error", "timeout", "unit tests failed"
  testsPassed: number;      // mech 1: unit + liveness tests passing; mech 0: 0/1
  testsTotal: number;
  exploitsBlocked: number | null; // mech 1 only
  exploitsTotal: number | null;   // mech 1 only
  changedNodes: number | null;    // mech 1 only, AST nodes changed by patch
  gasUsed: number;
  gasDelta: number | null;        // mech 1 only, honest-flow gas vs. original
  drainedWei: string | null;      // mech 0 only
  score: number;            // 0..1 round score
  code: string;             // mech 0: attacker Solidity; mech 1: unified diff vs contract.source
  trace: string[];          // forge -vvvv trace lines
  submittedAt: number;
}

interface Neuron {
  uid: number;
  hotkey: string;
  coldkey: string;
  stake: string;            // TAO, decimal string
  isValidator: boolean;
  incentive: [number, number]; // per mechanism, 0..1
  emission: [string, string];  // per mechanism, TAO per tempo, decimal string
  trust: number;
  ema: [number, number];       // validator's local EMA score per mechanism
}

interface Metagraph {
  netuid: number;
  network: "mock" | "local" | "test" | "finney";   // "mock" = no chain, simulated
  block: number;
  tempo: number;
  mechanismCount: number;     // 2
  split: [number, number];    // u16, sums to 65535, e.g. [39321, 26214]
  neurons: Neuron[];
}
```

## Endpoints

| Method | Path | Returns |
|---|---|---|
| GET | `/api/health` | `{ ok: true, version: "1", network, netuid }` |
| GET | `/api/rounds/current` | `Round` (404 if none yet) |
| GET | `/api/rounds?limit=20` | `Round[]` newest first |
| GET | `/api/rounds/{id}` | `Round` |
| GET | `/api/rounds/{id}/commitments` | `Commitment[]` (always available, open or closed rounds) |
| GET | `/api/rounds/{id}/submissions` | `Submission[]`; `403 {error:"round not closed"}` until closed |
| GET | `/api/rounds/{id}/export` | `{ round, contract, commitments, submissions, metagraph }` (replay file; closed rounds only) |
| GET | `/api/contracts` | `Contract[]` |
| GET | `/api/contracts/{id}` | `Contract` |
| GET | `/api/metagraph` | `Metagraph` |
| GET | `/api/stream` | Server-sent events, below |

## SSE `/api/stream`

Each event has `event:` name and `data:` JSON. On connect the server sends `round`, `metagraph` and current `contract` snapshots.

| event | data |
|---|---|
| `round` | `Round` (on every phase change and every new block tick, at most 1/s) |
| `contract` | `Contract` (new or status change) |
| `commitment` | `Commitment` |
| `submission` | `Submission` (emitted only when its round closes) |
| `trace` | `{ submissionId: string, line: string }` (only after close, for live trace playback) |
| `metagraph` | `Metagraph` (after set-weights / every tempo) |
| `ping` | `{ at: number }` every 15 s |

## Data sources

* **Live:** `./scripts/run_mock.sh` or `./scripts/run_localnet.sh` runs a validator that writes the store while the API
  serves it, including the SSE stream.
* **Recorded:** `python scripts/load_replay.py fixtures/replays/*.json` loads closed rounds (the `/api/rounds/{id}/export`
  shape) into the store; the repo ships one recorded round for each of the 10 targets.

See [setup.md](setup.md) for the full commands.
