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
- Local chain (`ghcr.io/raofoundation/subtensor-localnet:v499`): subnet setup and full rounds with weights on both
  mechanisms; on-chain incentive matched the validator's scores.
- Docker sandbox (`AM_SANDBOX=docker`): image builds, all tests pass inside it.
- 49 tests pass; `verify_seeds.py` passes all 30 targets under three mutation secrets.
- Self-check guide: `docs/verify.md`.

## Not verified yet
- The Claude miner (needs `ANTHROPIC_API_KEY` in `backend/.env`).
- Public testnet.
- `AM_SANDBOX=docker` from inside Ubuntu needs Docker Desktop's WSL integration (it was tested through a
  stand-in that calls the Windows Docker CLI).

## Next steps
1. Add the API key, then step 5 of `docs/verify.md`.
2. Testnet (section D of `docs/setup.md`).
