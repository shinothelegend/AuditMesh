# Progress (updated 2026-12-10)

## Done
- Project in this folder and on github.com/shinothelegend/AuditMesh (`main`).
- Env setup: `backend/.env.example` and `frontend/.env.example` document every variable; local `backend/.env` and
  `frontend/.env.local` exist (gitignored). Loader `backend/auditmesh/envfile.py` + `backend/scripts/_env.sh`,
  startup validation in `backend/auditmesh/config.py`, report via `python3 backend/scripts/check_env.py`.
- WSL Ubuntu: Foundry 1.5.1 and solc 0.8.28 in `~/.local/bin`.
- Frontend: `npm ci`, `next build`, `eslint` and `tsc --noEmit` all clean.
- Skills in `.agents/skills/`: correcting-mistakes, backend-development, browser-use, dribbble-frontend (see `.agents/README.md`).
- Review fixes (2026-12-10):
  - Runtime state (SQLite DBs, wallets) now defaults to `~/.auditmesh/data` when the repo is on a Windows drive in
    WSL: multi-process SQLite WAL on `/mnt/c` fails with "database is locked" (reproduced). Override: `AM_DATA_DIR`.
  - SSE `/api/stream` could drop a red -> blue phase change (or a new round) inside the 1/s round-tick throttle.
  - `Metagraph.network` could be a raw `ws://` URL; now always one of mock | local | test | finney per the contract.
- Contract check: `frontend/lib/types.ts` matches `docs/telemetry-api.md` v1.1 field for field.

## Not verified yet
- A round on a local chain. The `devnet-ready` image from `ghcr.io/opentensor` (June 2026) is older than
  bittensor 11.3.8: no per-mechanism commitments or weights. Subnet setup works on it. The matching image is
  `ghcr.io/raofoundation/subtensor-localnet:v499` (set `SUBTENSOR_IMAGE`), not downloaded yet.
- Red anti-cheat: the cheatcode check is static (address string / `vm` identifiers). Confirm in
  `tests/test_anti_gaming.py` that an attacker building the cheatcode address arithmetically is still blocked at
  runtime by Foundry's cheatcode access rules.

## Next steps
1. Local chain round: start `ghcr.io/raofoundation/subtensor-localnet:v499` (needs the person's OK to download),
   then `scripts/setup_localnet.py` and `scripts/run_localnet.sh --rounds 1`. Re-check that the setup script's
   old-image workarounds are still needed there.
2. Person: `ANTHROPIC_API_KEY` in `backend/.env` -> `MINERS="llm reference cheater" ./scripts/run_mock.sh --rounds 1`.
3. Optional: `docker build -t auditmesh/sandbox:latest sandbox/` for `AM_SANDBOX=docker` (needs Docker's WSL
   integration switched on for Ubuntu).
