# Setup and run guide

To check that a working copy behaves as designed, follow [verify.md](verify.md).

Four ways to run AuditMesh, from zero setup to a real chain:

| Mode | Needs | Use it for |
|---|---|---|
| A. Demo replay (frontend only) | Node 20+ | Looking at the Arena with simulated rounds |
| B. Mock chain | Python 3.11+, Foundry, solc | The whole subnet on one machine, no blockchain |
| C. Local subtensor | B + Docker | Real chain: registration, commitments, weights per mechanism |
| D. Testnet | C + test TAO | A public NetUID |

> **Windows:** run everything inside **WSL2 (Ubuntu)**. The local sandbox uses Linux namespaces (`unshare -rn`) and the
> scripts are bash. Install Docker Desktop with the WSL2 backend and enable integration for your Ubuntu distro.
> Clone the repo inside the WSL file system (`~/auditmesh`), not under `/mnt/c`, or forge will be slow.

## 0. Prerequisites

```bash
# Python 3.11+
cd backend
python3 -m venv .venv && . .venv/bin/activate
pip install -e '.[dev]'

# Foundry 1.5.x and solc 0.8.28 (Linux x86_64; on macOS use foundryup and solc-select)
mkdir -p ~/.local/bin
curl -sSL https://github.com/foundry-rs/foundry/releases/download/v1.5.1/foundry_v1.5.1_linux_amd64.tar.gz | tar xz -C ~/.local/bin
curl -sSL -o ~/.local/bin/solc https://github.com/ethereum/solidity/releases/download/v0.8.28/solc-static-linux
chmod +x ~/.local/bin/solc
export PATH=~/.local/bin:$PATH     # add to ~/.bashrc
forge --version && solc --version

pytest -q                          # 51 passed in ~35 s
```

`AM_FORGE` and `AM_SOLC` can point at the binaries instead of PATH; bare names are resolved to absolute paths
(forge rejects a relative `solc`).

## A. Demo replay (frontend only)

```bash
cd frontend
npm ci
npm run dev                        # http://localhost:3000, labelled DEMO REPLAY
```

## B. Whole subnet on the mock chain

```bash
cd backend && . .venv/bin/activate
AM_RED_SECONDS=30 AM_BLUE_SECONDS=30 ./scripts/run_mock.sh --rounds 10
# 3 miners (reference, reference, cheater) + validator + API on :8000; logs in data/logs/
```

In another terminal:

```bash
cd frontend
echo NEXT_PUBLIC_TELEMETRY_URL=http://localhost:8000 > .env.local
npm run build && npm start         # http://localhost:3000
```

Useful variations:

| Command | Effect |
|---|---|
| `MINERS="llm reference cheater" ./scripts/run_mock.sh` | One Claude-powered miner (needs `ANTHROPIC_API_KEY`) |
| `./scripts/run_mock.sh --seed rounding-direction --rounds 1` | Force one target |
| `python scripts/verify_seeds.py` | Every seed x 3 mutations: reference exploit, variants, reference patch, cheats |
| `python scripts/export_replays.py fixtures/replays` | Save closed rounds as replay JSON |
| `python scripts/load_replay.py fixtures/replays/*.json` | Load recorded rounds into the API without running a validator |

## C. Local subtensor (real chain, no TAO)

```bash
cd backend && . .venv/bin/activate
./scripts/localnet.sh                                   # docker: ghcr.io/raofoundation/subtensor-localnet:v499
python scripts/setup_localnet.py                        # wallets, subnet, 2 mechanisms, 60/40, commit-reveal, registrations, stake
AM_NETUID=<printed netuid> ./scripts/run_localnet.sh --rounds 0
```

`setup_localnet.py` funds wallets from `//Alice`, so never point it at testnet or mainnet. Owner admin calls are
rate limited and rejected near the end of a tempo; the script retries.

## D. Testnet

1. Get test TAO (the faucet is disabled; ask in the Bittensor Discord).
2. Create a coldkey and hotkeys with `btcli`, register a subnet (`btcli subnet create --network test`), then set the
   mechanism count to 2, the split to `[39321, 26214]` and enable commit-reveal weights.
3. Register the validator and miners, stake the validator, then:

```bash
AM_CHAIN=bittensor AM_NETWORK=test AM_NETUID=<netuid> python -m neurons.validator --wallet validator
AM_CHAIN=bittensor AM_NETWORK=test AM_NETUID=<netuid> python -m neurons.miner --wallet miner1 --port 8101 \
  --external <public-ip>:8101 --strategy llm
```

Miners must be reachable from the validator on their served axon address.

## Docker sandbox (validators)

```bash
docker build -t auditmesh/sandbox:latest backend/sandbox/
AM_SANDBOX=docker ./scripts/run_mock.sh --rounds 1
```

Runs forge with `--network none --read-only --pids-limit 128 --memory 1g --cpus 1` as an unprivileged user.

## AI miner

```bash
export GEMINI_API_KEY=...          # or ANTHROPIC_API_KEY / GROQ_API_KEY; better: put it in backend/.env
export AM_MINER_EFFORT=medium AM_MINER_TRIES=3   # AM_MINER_PROVIDER / AM_MINER_MODEL override the defaults
python -m neurons.miner --wallet miner1 --port 8101 --strategy llm
```

The miner pre-checks its own answer with the same static checks and sandbox before committing, and feeds errors back
to the model for up to `AM_MINER_TRIES` attempts.

## Configuration reference

| Variable | Default | Meaning |
|---|---|---|
| `AM_CHAIN` | `mock` | `mock` or `bittensor` |
| `AM_NETWORK` | `local` | `local`, `test`, `finney` or a `ws://` URL |
| `AM_NETUID` | `2` | Subnet id |
| `AM_MUTATION_SECRET` | dev value | Validator-only secret that makes each round's mutation unpredictable |
| `AM_SEEDS_DIR` | bundled seeds | Private seed set (hidden tests, held-out variants) for production validators |
| `AM_SANDBOX` | `local` | `local` (unshare) or `docker` |
| `AM_FORGE`, `AM_SOLC` | `forge`, `solc` | Toolchain paths |
| `AM_RED_SECONDS`, `AM_BLUE_SECONDS` | `180` | Phase lengths |
| `AM_EMA_ALPHA` | `0.3` | Weight smoothing |
| `AM_DATA_DIR` | `backend/data` (`~/.auditmesh/data` when the repo is under `/mnt/` in WSL) | SQLite DBs and dev wallets |
| `AM_DB` | `$AM_DATA_DIR/auditmesh.db` | Telemetry database shared by validator and API |
| `NEXT_PUBLIC_TELEMETRY_URL` | empty | Frontend: API base URL; empty runs the demo replay |

## Troubleshooting

| Symptom | Fix |
|---|---|
| Every submission scores 0 with "solc does not exist" | Put solc on PATH or set `AM_SOLC` to its absolute path |
| `unshare: operation not permitted` | Enable unprivileged user namespaces, or use `AM_SANDBOX=docker` |
| Arena shows "Validator unreachable" | Check the API on :8000 and `NEXT_PUBLIC_TELEMETRY_URL`; rebuild the frontend after changing it |
| Localnet image pull fails | Check access to ghcr.io; set `SUBTENSOR_IMAGE` to a mirror |
