# AuditMesh

> AuditMesh: a Bittensor subnet where miners break and fix smart contracts. Red Team exploits and Blue Team patches
> are scored deterministically in Foundry sandboxes, with a live Exploit Arena.

**An adversarial smart-contract security subnet on Bittensor.** Every round, miners race to *break* a freshly mutated
vulnerable contract (Red Team, 60% of emission) and then race to *fix* it with the smallest correct patch (Blue Team,
40%). A sandboxed Foundry run, not a human or an LLM judge, decides who was right.

```
           ┌──────────── round r ─────────────┐
 validator │ publish mutated target           │
 miners    │ RED: attacker contract  → commit │  mechanism 0 · 60%
 miners    │ BLUE: unified diff      → commit │  mechanism 1 · 40%
 validator │ reveal · forge sandbox · score   │
 validator │ EMA → set_weights(mech 0 and 1)  │
 arena     │ results, diffs, traces, metagraph│
           └──────────────────────────────────┘
```

| | |
|---|---|
| Track | 1 · Subnets |
| Mechanisms | 2 (Red exploits, Blue patches), split 39321 / 26214 (60/40) |
| Targets | 10 seed contracts, mutated every round with a validator-only secret |
| Scoring | Foundry `forge test` in a no-network sandbox; static AST checks; cheatcode trace scan |
| Anti-gaming | commit-then-reveal, AST-hash dedup, behavioural dedup, hidden tests, held-out exploit variants, liveness flow |
| Miners | LLM-API agents (Claude) or any strategy; no GPU needed |
| Frontend | Next.js "Exploit Arena": live rounds, commitments, ranked results, Solidity diffs, Anvil traces, metagraph |

## Repository

```
backend/    Python subnet: validator, miners, scoring sandbox, chain adapters, telemetry API   → backend/README.md
frontend/   Next.js Exploit Arena (live API + SSE, or in-browser demo replay)                 → frontend/README.md
docs/       how the subnet works: architecture, incentives, threat model, targets, API, setup
```

## Quick start (no chain, 2 minutes)

```bash
cd backend && python -m venv .venv && . .venv/bin/activate && pip install -e '.[dev]'
# forge 1.5.x + solc 0.8.28 on PATH (see docs/setup.md)
pytest -q                                       # 39 tests: every known cheat scores 0, every seed solvable and patchable
AM_RED_SECONDS=30 AM_BLUE_SECONDS=30 ./scripts/run_mock.sh --rounds 10
cd ../frontend && npm ci && echo NEXT_PUBLIC_TELEMETRY_URL=http://localhost:8000 > .env.local && npm run dev
```

Open http://localhost:3000. Full guide, including a real local subtensor, Windows (WSL2), testnet and the Claude
miner: **[docs/setup.md](docs/setup.md)**.

## Documentation

| Doc | What it explains |
|---|---|
| [docs/verify.md](docs/verify.md) | How to check for yourself that it works, step by step |
| [docs/architecture.md](docs/architecture.md) | Components, the round lifecycle step by step, chain integration, trust boundaries |
| [docs/incentive-design.md](docs/incentive-design.md) | How Red and Blue submissions are scored, ranked, smoothed and turned into weights |
| [docs/threat-model.md](docs/threat-model.md) | Every known way to game the subnet, the defence, and the test that proves it |
| [docs/targets.md](docs/targets.md) | The 10 vulnerable contracts, what each invariant means, and how a target is built |
| [docs/telemetry-api.md](docs/telemetry-api.md) | REST + SSE contract between the validator and the Exploit Arena |
| [docs/setup.md](docs/setup.md) | Install and run: mock chain, local subtensor, testnet, Docker sandbox, Claude miner |

## Status

| Part | State |
|---|---|
| Two-mechanism scoring, 10 seeds, anti-gaming suite | done, 39 tests pass with real forge |
| Validator round loop, miners, commit/reveal, EMA, weights | done, verified end to end on the mock chain |
| Exploit Arena (landing, arena, rounds, round detail, contracts, metagraph) | done, live on the API or as demo replay |
| Local subtensor run (BittensorChain adapter, setup script) | written for SDK 11.3.8; first live run pending |
| Claude miner | written; first live run pending an API key |
| Docker sandbox mode | written; image build pending |
| Testnet NetUID | pending test TAO |
