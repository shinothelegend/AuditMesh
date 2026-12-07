# AuditMesh architecture

AuditMesh is one Bittensor subnet with **two mechanisms**. Mechanism 0 pays for working exploits (Red Team, 60% of
emission); mechanism 1 pays for minimal correct patches (Blue Team, 40%). Every miner holds one UID and plays both
roles. A validator runs rounds, scores every submission in a Foundry sandbox it controls, and sets weights once per
mechanism. The Exploit Arena reads the validator's telemetry API.

```mermaid
flowchart LR
  subgraph Validator
    R[rounds.py<br/>round loop] --> C[tasks/catalog.py<br/>seed + mutation]
    R --> S[scoring/engine.py<br/>Red + Blue harness]
    S --> X[scoring/sandbox.py<br/>forge test, no network]
    S --> A[scoring/ast_check.py<br/>static checks, AST hash]
    R --> RS[scoring/round_scores.py<br/>dedup, ranking, EMA]
    R --> DB[(store.py<br/>SQLite telemetry)]
  end
  subgraph Miners
    M1[miner/server.py<br/>/task /reveal] --> AG[miner/agent.py<br/>llm · reference · cheater]
  end
  subgraph Chain[Subtensor]
    CM[channel commitments<br/>per mechanism]
    W[weights mech 0 / mech 1<br/>commit-reveal]
    MG[metagraph]
  end
  R -- "POST /task (btauth/1 signed)" --> M1
  M1 -- "commit am1:round:sha256" --> CM
  R -- "read commitments" --> CM
  R -- "POST /reveal" --> M1
  R -- "set_weights(mechid)" --> W
  API[api/server.py<br/>REST + SSE] --> DB
  FE[frontend/<br/>Exploit Arena] --> API
```

## Components

| Component | File | Role |
|---|---|---|
| Round loop | `backend/auditmesh/rounds.py` | Publishes a target, runs the Red and Blue phases, collects and verifies reveals, scores, updates EMA, sets weights, writes telemetry |
| Seed catalogue + mutator ([targets.md](targets.md)) | `backend/auditmesh/tasks/catalog.py`, `tasks/seeds/*` | 10 vulnerable targets; per-round identifier renames and constant jitter keyed by `AM_MUTATION_SECRET` |
| Scoring engine | `backend/auditmesh/scoring/engine.py` | Builds a Foundry project from validator-owned files plus the submission, runs the Red test or the Blue gates |
| Sandbox | `backend/auditmesh/scoring/sandbox.py`, `backend/sandbox/` | `forge test` with no network (`unshare -rn` locally, Docker `--network none --read-only` on validators), pinned `foundry.toml`, vendored test base |
| Static checks | `backend/auditmesh/scoring/ast_check.py` | Rejects imports, inline assembly, cheatcode references; normalised AST hash for dedup; changed-node count for patch size |
| Round scores | `backend/auditmesh/scoring/round_scores.py` | Commit-order ranking, AST and behavioural dedup, patch quality, EMA (alpha 0.3) |
| Chain adapters | `backend/auditmesh/chain.py` | `MockChain` (SQLite, no node needed) and `BittensorChain` (bittensor SDK 11.3.8: channel commitments, `SetWeights(mechid)`, metagraph per mechanism) |
| Miner | `backend/auditmesh/miner/` | HTTP service that accepts tasks, solves them (Claude, deterministic reference, or a deliberate cheater), commits the hash on chain, reveals after the deadline |
| Telemetry store + API | `backend/auditmesh/store.py`, `backend/api/server.py` | SQLite written by the validator; read-only FastAPI with SSE stream; contract in [telemetry-api.md](telemetry-api.md) |
| Exploit Arena | `frontend/` | Next.js 16: landing page, live arena, rounds, round detail with diffs and traces, contract queue, metagraph |

## A round, step by step

1. **Publish.** The validator picks the next seed (round robin), mutates it with its secret and sends the public part
   (source, public unit tests, invariant) to every registered miner over btauth/1-signed HTTP (`POST /task`).
2. **Red phase (mechanism 0).** Each miner writes `contract Attacker` and, before the Red deadline, posts
   `am1:<round>:sha256(payload)` as an on-chain channel commitment for mechanism 0.
3. **Reveal.** At the deadline the validator calls `POST /reveal`, recomputes the hash and keeps the payload only if it
   matches the miner's commitment and the commitment landed by the deadline block.
4. **Blue phase (mechanism 1).** Miners receive the reference exploit and submit a unified diff of `Target.sol`,
   committed the same way on mechanism 1. Red scoring runs in parallel.
5. **Score.** Red: the attacker is deployed with 10 ether by an EOA and must break the target's invariant under a
   30M gas cap, without touching cheatcodes. Blue: the patch must apply, compile, keep the contract name, pass public +
   hidden unit tests and an honest-user liveness flow, and block the reference exploit, **every valid Red exploit from
   this round** and held-out variants. Survivors are ranked by AST nodes changed and gas.
6. **Weights.** Round scores feed a per-miner, per-mechanism EMA; the validator normalises and calls
   `set_weights(mechid=0)` and `set_weights(mechid=1)` (commit-reveal on).
7. **Publish results.** Only now are submissions, traces and scores written to telemetry. While a round is open the
   API exposes commitment hashes and blocks only.

## Chain integration

* Two mechanisms per subnet (`set-mechanism-count = 2`), emission split `[39321, 26214]` (u16, sums to 65535).
  Setting the count resets the split, so `scripts/setup_localnet.py` sets the count first, then the split.
* Miners keep one UID across mechanisms; `max_allowed_uids x mechanism_count <= 256`.
* Commitments use channel commitments per mechanism; weights use Bittensor's commit-reveal to stop weight copying.
  (Commit-reveal on weights does not stop miners copying each other; that is what the hash commitments are for.)

## Trust boundaries

| Owned by the validator (never from miners) | Supplied by miners |
|---|---|
| Test files, `Env.sol` (deploy, seed, invariant, liveness), `foundry.toml`, test base, hidden tests, held-out variants, mutation secret | One attacker contract (Red) or one diff of `Target.sol` (Blue) |

Every gaming vector, its defence and the test that proves it: [threat-model.md](threat-model.md). How scores become
weights: [incentive-design.md](incentive-design.md).
