# AuditMesh backend

Subnet code for **AuditMesh**, an adversarial smart-contract exploit & patch subnet on Bittensor:
validator, miners, sandboxed Foundry scoring, chain adapters and the telemetry API that the Exploit Arena
frontend (`../frontend`) reads.

* Mechanism 0, **Red** (60% of emission): miners submit an attacker contract that breaks the target's invariant.
* Mechanism 1, **Blue** (40%): miners submit the smallest patch that blocks every exploit and keeps the contract working.

Design: [incentive design](../docs/incentive-design.md) · Defences: [threat model](../docs/threat-model.md) ·
Frontend contract: [telemetry API](../docs/telemetry-api.md) · Targets: [targets](../docs/targets.md) ·
Full run guide: [setup](../docs/setup.md)

## Layout

```
auditmesh/
  protocol.py          wire types, payload hashing
  rounds.py            one validator round: publish, red, blue, reveal, score, EMA, set_weights, telemetry
  chain.py             MockChain (no chain needed) and BittensorChain (SDK 11.3.8, intent style)
  store.py             SQLite telemetry (validator writes, API reads)
  net.py               btauth/1 hotkey-signed HTTP
  tasks/catalog.py     seed loader + per-round mutator
  tasks/seeds/<id>/    Target.sol, Unit.t.sol, Hidden.t.sol, Env.sol, RefExploit.sol, Variants/
  scoring/sandbox.py   forge runner (local: unshare -rn; docker: --network none --read-only ...)
  scoring/ast_check.py static checks, normalised AST hash, changed-node count
  scoring/engine.py    Red and Blue harnesses and scoring
  scoring/round_scores.py  dedup, decay, patch ranking, EMA
  miner/agent.py       strategies: llm (Claude), reference (no LLM), cheater (for demos)
  miner/server.py      miner HTTP service (/task, /reveal)
neurons/validator.py, neurons/miner.py   entry points
api/server.py          FastAPI telemetry + SSE
sandbox/               validator-owned foundry.toml, vendored test base, Dockerfile
scripts/               run_mock.sh, localnet.sh, setup_localnet.py, run_localnet.sh, export_replays.py, load_replay.py, verify_seeds.py
tests/                 anti-gaming suite (parametrised over every seed) + commit/reveal round test
```

## Prerequisites

* Python 3.11+ and `pip install -e '.[dev]'`
* Foundry `forge` 1.5.x and `solc` 0.8.28 on PATH (or set `AM_FORGE`, `AM_SOLC` to their paths).
  `foundryup` installs forge; solc: `https://github.com/ethereum/solidity/releases/download/v0.8.28/solc-static-linux`.
* For `llm` miners: Claude credentials, `ant auth login` or set `ANTHROPIC_API_KEY`. Model defaults to
  `claude-opus-5-5` (`AM_MINER_MODEL`).

## Run it

```bash
pytest -q                                  # 39 tests, ~12 s: every known cheat scores 0, every seed solvable and patchable
python scripts/verify_seeds.py             # every seed x 3 mutations, incl. cheater miner

# Whole subnet with no chain (mock chain + 3 miners + validator + API on :8000)
./scripts/run_mock.sh --rounds 4
MINERS="llm reference cheater" ./scripts/run_mock.sh       # one Claude-powered miner

# Frontend only needs the API
uvicorn api.server:app --port 8000          # reads data/auditmesh.db
python scripts/load_replay.py fixtures/replays/*.json   # load recorded rounds instead of running a validator
```

### Local subtensor (real chain, no TAO needed)

```bash
./scripts/localnet.sh                                    # docker subtensor-localnet, fast blocks
python scripts/setup_localnet.py                         # wallets, subnet, start_call, 2 mechanisms, 60/40, commit-reveal, register, stake
AM_NETUID=<printed netuid> ./scripts/run_localnet.sh --rounds 0
```

### Testnet

Same as localnet with `AM_NETWORK=test`, after getting test TAO (faucet is disabled; ask in the Bittensor Discord)
and registering the subnet with `btcli`. Don't run `setup_localnet.py` against testnet: it funds wallets from `//Alice`.

## Configuration

See `.env.example`. Key settings: `AM_CHAIN` (`mock` | `bittensor`), `AM_NETWORK`, `AM_NETUID`,
`AM_MUTATION_SECRET` (validator only), `AM_SEEDS_DIR` (private seed set), `AM_SANDBOX` (`local` | `docker`),
`AM_RED_SECONDS` / `AM_BLUE_SECONDS`.

## Status

| Part | State |
|---|---|
| Sandbox scoring, 10 seed targets, anti-gaming suite | done, tested |
| Validator round loop, miners, commit/reveal, EMA, weights | done, tested end to end on the mock chain |
| Telemetry API + SSE | done, matches ../docs/telemetry-api.md v1.1 |
| BittensorChain adapter + localnet setup script | written against bittensor SDK 11.3.8; not yet run against a live subtensor |
| Docker sandbox mode | written; image not yet built in CI |
