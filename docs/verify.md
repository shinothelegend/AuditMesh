# Check AuditMesh yourself

Run these in **PowerShell**, in order. Steps 1 to 3 need no chain and no API key.

First, once per PowerShell window:

```powershell
cd C:\Users\JAIBAJRANG\Desktop\Work\bit\auditmesh
```

## 1. Tests and contracts (about 3 minutes)

```powershell
wsl -d Ubuntu -- bash -lc "cd backend && . scripts/_env.sh && python -m pytest -q"
```

Pass: `51 passed`.

```powershell
wsl -d Ubuntu -- bash -lc "cd backend && . scripts/_env.sh && python scripts/verify_seeds.py"
```

Pass: 30 lines starting with `OK`. Each line is one vulnerable contract in one mutation. For each, the known exploit
breaks it, the known patch blocks the exploit and keeps the tests green, and the cheats are rejected.

## 2. One full competition, no blockchain

```powershell
wsl -d Ubuntu -- bash -lc "cd backend && ./scripts/run_mock.sh --rounds 0"
```

Leave it running. It starts 3 miners (two honest, one cheater), a validator and the API. Each round takes about
2 minutes. Stop it with Ctrl+C.

Pass: a line like `round r-000001 closed: red winner 0, blue winner 0, weights {...}`, where one miner (the cheater)
has weight `0.0` under both `0` (exploit) and `1` (patch).

## 3. The website

Open a second PowerShell window in the project folder:

```powershell
cd frontend; npm run build; npm start
```

Open http://localhost:3000. If a round just started, wait for it to close.

| Page | What you should see | What it proves |
|---|---|---|
| Arena | Phases move Red, Blue, Scoring, Revealed; the header says the stream is open | Rounds run live |
| Rounds, then a closed round | Exploit code, the trace showing ETH drained, patch diffs | Scoring runs real contracts |
| Same page | The cheater's exploit says `attacker called a cheatcode` | Cheating is caught |
| Same page | A copied answer says `DUPLICATE` with score 0 | Only the first of identical answers is paid |
| Contracts | Each finished target marked patched or open | The loop closes: break, then fix |
| Metagraph | Split 60/40, two mechanisms, separate red and blue incentive | The Bittensor reward design |

Round numbers continue from earlier runs, so yours will not start at 1.

## 4. The same thing on a real local Bittensor chain (about 10 minutes)

Start Docker Desktop. Stop step 2 with Ctrl+C first, because both use port 8000.

```powershell
docker rm -f am-subtensor
```

```powershell
docker run -d --name am-subtensor -p 127.0.0.1:9944:9944 -p 127.0.0.1:9945:9945 ghcr.io/raofoundation/subtensor-localnet:v499
```

Wait 30 seconds, then:

```powershell
wsl -d Ubuntu -- bash -lc "cd backend && . scripts/_env.sh && AM_CHAIN=bittensor AM_NETWORK=ws://127.0.0.1:9944 python scripts/setup_localnet.py"
```

Pass: every step says `ok`, and it ends with `mechanism_count: 2` and `emission split : [39321, 26214]`.

```powershell
wsl -d Ubuntu -- bash -lc "cd backend && MINERS='reference reference cheater' ./scripts/run_localnet.sh --rounds 0"
```

Pass: the validator may first say it is waiting for its permit, then rounds close with weights as in step 2. The
Metagraph page (step 3) shows the chain's own incentive numbers, with the cheater at 0.

A single `set_weights mech 1 failed: ... DRAND round` warning can appear in the first round on a new chain. The
validator sends the weights again after the next round.

## 5. With a real AI miner (free Gemini key)

Create a key at https://aistudio.google.com/apikey and put it after `GEMINI_API_KEY=` in `backend\.env`. Never paste
it into a chat. A `GROQ_API_KEY` or `ANTHROPIC_API_KEY` works the same way. Free tiers limit requests per minute and
per day.

```powershell
notepad backend\.env
```

```powershell
wsl -d Ubuntu -- bash -lc "cd backend && MINERS='llm reference cheater' ./scripts/run_mock.sh --rounds 1"
```

```powershell
Get-Content backend\data\logs\miner1.log -Tail 20
```

Pass: the log shows `committed r-.../red` and `committed r-.../blue`, and the round page shows code the model wrote.
It may lose a round; that is a normal result. This step is the only one that has not been run yet.

## What this does not show

- Nothing has run on the public Bittensor testnet or mainnet.
- The contracts are 10 small deliberately vulnerable targets, not real protocols.
- All miners run on this one laptop.
