# Progress (paused 2026-12-07)

## Done
- Project copied to this folder (backend, frontend, docs) and pushed to github.com/shinothelegend/AuditMesh (`main`).
- Env setup: `backend/.env.example` and `frontend/.env.example` document every variable; local `backend/.env` and
  `frontend/.env.local` exist (gitignored). Loader `backend/auditmesh/envfile.py` + `backend/scripts/_env.sh`,
  startup validation in `backend/auditmesh/config.py`, report via `python3 backend/scripts/check_env.py`.
- WSL Ubuntu: Foundry 1.5.1 and solc 0.8.28 in `~/.local/bin`.
- Frontend: `npm ci` done, `next build` passes, `eslint` and `tsc --noEmit` report no errors.

## In progress: review + skills task
- Skill sources downloaded (not installed yet) to `%TEMP%\am-skill-src`:
  `dot-claude/plugins/compound/skills/correcting-mistakes/` and `dribbble-frontend/SKILL.md`.
  Chose to copy skill files directly instead of running the `skillfish` / `skills-hub` installer CLIs.

## Next steps
1. Copy `correcting-mistakes` and `dribbble-frontend` (SKILL.md + small files only, no image library) into
   `.agents/skills/`, reading each SKILL.md first.
2. Find the sources for `claudekit-backend-development` and `browser-use` (skills-hub) and add them the same way.
3. Waiting on the person: `wsl -d Ubuntu -- sudo apt-get install -y python3-venv python3-pip`, then create
   `backend/.venv`, `pip install -e '.[dev]'`, run `pytest -q`, `scripts/verify_seeds.py` and `scripts/run_mock.sh --rounds 1`.
4. Review frontend types against `docs/telemetry-api.md` (v1.1), chain adapter, scoring and anti-cheat edge cases; fix.
5. Waiting on the person: Docker Desktop (WSL2 integration on) for localnet + docker sandbox; `ANTHROPIC_API_KEY`
   in `backend/.env` for the Claude miner.
6. Commit skills + fixes and push to `main` (keep `.env` out).
