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
- Backend `pytest -q`, `scripts/verify_seeds.py` and a mock run: Python deps can't be installed until
  `python3-venv` exists in WSL.
- Red anti-cheat: the cheatcode check is static (address string / `vm` identifiers). Confirm in
  `tests/test_anti_gaming.py` that an attacker building the cheatcode address arithmetically is still blocked at
  runtime by Foundry's cheatcode access rules.

## Next steps
1. Person: `wsl -d Ubuntu -- sudo apt-get install -y python3-venv python3-pip`.
2. `cd backend && python3 -m venv .venv && . .venv/bin/activate && pip install -e '.[dev]' && pytest -q`,
   then `python scripts/verify_seeds.py` and `./scripts/run_mock.sh --rounds 1` with the frontend on :3000.
3. Person: Docker Desktop (WSL2 integration on) -> `scripts/localnet.sh`, `scripts/setup_localnet.py`,
   `scripts/run_localnet.sh`, and `docker build -t auditmesh/sandbox:latest sandbox/` for `AM_SANDBOX=docker`.
4. Person: `ANTHROPIC_API_KEY` in `backend/.env` -> `MINERS="llm reference cheater" ./scripts/run_mock.sh --rounds 1`.
