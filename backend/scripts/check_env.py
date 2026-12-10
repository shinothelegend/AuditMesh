"""Report which AuditMesh settings are set, defaulted, missing or still needed. Never prints secret values.

  python scripts/check_env.py                  # mock run (default)
  python scripts/check_env.py --mode localnet  # local subtensor (needs Docker + AM_NETUID)
  python scripts/check_env.py --mode docker    # Docker scoring sandbox
  python scripts/check_env.py --mode llm       # AI miner
  python scripts/check_env.py --mode all

Exit code 0 when the chosen mode has everything it needs, 1 otherwise. Stdlib only, so it runs before
`pip install`. The run scripts call it with --quiet before starting anything.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

from auditmesh import envfile  # noqa: E402

SHELL = {k for k, v in os.environ.items() if v.strip()}  # set before .env is applied
FILE = envfile.read()

try:
    from auditmesh import config  # noqa: E402  (applies .env)
except SystemExit as e:  # a malformed number in .env
    print(e, file=sys.stderr)
    sys.exit(1)

# name, default, what it is, secret?
VARS = [
    ("AM_CHAIN", "mock", "mock | bittensor", False),
    ("AM_NETWORK", "local", "subtensor endpoint: ws://127.0.0.1:9944 | test | finney", False),
    ("AM_NETUID", "2", "subnet id (written by setup_localnet.py)", False),
    ("AM_MUTATION_SECRET", config.DEV_MUTATION_SECRET, "validator-only mutation secret", True),
    ("AM_SEEDS_DIR", "bundled seeds", "private seed set", False),
    ("AM_SANDBOX", "local", "local | docker", False),
    ("AM_SANDBOX_IMAGE", "auditmesh/sandbox:latest", "docker sandbox image", False),
    ("AM_FORGE", "forge", "forge binary", False),
    ("AM_SOLC", "solc", "solc 0.8.28 binary", False),
    ("AM_RUN_TIMEOUT", "90", "seconds per forge run", False),
    ("AM_MAX_SOURCE_BYTES", "24000", "max submission size", False),
    ("AM_KEEP_RUNS", "", "keep sandbox dirs for debugging", False),
    ("AM_NO_UNSHARE", "", "1 = skip unshare in local sandbox", False),
    ("AM_RED_SECONDS", "180 (60 in run_mock.sh)", "red phase length", False),
    ("AM_BLUE_SECONDS", "180 (60 in run_mock.sh)", "blue phase length", False),
    ("AM_EMA_ALPHA", "0.3", "weight smoothing", False),
    ("AM_AXON_HOST", "", "address miners publish on a real chain", False),
    ("AM_MIN_VALIDATOR_STAKE", "10", "stake needed to count as a validator", False),
    ("AM_DATA_DIR", str(config.DATA_DIR), "runtime state dir (DBs, wallets)", False),
    ("AM_DB", "$AM_DATA_DIR/auditmesh.db", "telemetry DB", False),
    ("AM_MOCK_CHAIN", "$AM_DATA_DIR/mockchain.db", "mock chain DB", False),
    ("AM_MOCK_BLOCK_TIME", "1.0", "mock block seconds", False),
    ("AM_MOCK_TEMPO", "360", "mock tempo blocks", False),
    ("AM_WALLET_PATH", "$AM_DATA_DIR/wallets", "dev wallets", False),
    ("AM_MINER_PROVIDER", "first with a key", "anthropic | gemini | groq", False),
    ("ANTHROPIC_API_KEY", "", "AI miner key (Claude)", True),
    ("GEMINI_API_KEY", "", "AI miner key (Gemini)", True),
    ("GROQ_API_KEY", "", "AI miner key (Groq)", True),
    ("AM_MINER_MODEL", "per provider", "AI miner model", False),
    ("AM_MINER_EFFORT", "medium", "low | medium | high", False),
    ("AM_MINER_TRIES", "3", "self-check retries", False),
    ("API_PORT", "8000", "telemetry API port", False),
    ("MINERS", "per script", "miner strategies", False),
    ("SUBTENSOR_IMAGE", "ghcr.io/raofoundation/subtensor-localnet:v499", "localnet image", False),
]


def status(name: str) -> tuple[str, str]:
    v = os.environ.get(name, "").strip()
    if not v:
        return "default", ""
    return ("shell" if name in SHELL else ".env"), v


def mode_problems(mode: str, miners: list[str]) -> list[str]:
    s, out = config.settings, []
    if mode in ("mock", "all"):
        saved = s.chain_mode
        s.chain_mode = "mock"
        out += config.problems("validator") + config.problems("api")
        for m in sorted(set(miners or ["reference"])):
            out += config.problems("miner", m)
        s.chain_mode = saved
    if mode in ("localnet", "all"):
        saved, had = s.chain_mode, os.environ.get("AM_NETWORK")
        s.chain_mode = "bittensor"
        os.environ.setdefault("AM_NETWORK", "ws://127.0.0.1:9944")  # run_localnet.sh default
        out += config.problems("validator")
        s.chain_mode = saved
        if had is None:
            del os.environ["AM_NETWORK"]
        if not shutil.which("docker"):
            out.append("docker: not found; the local subtensor runs in Docker (install Docker Desktop, WSL2 backend)")
    if mode in ("docker", "all"):
        if not shutil.which("docker"):
            out.append("docker: not found; install Docker Desktop and enable WSL integration for this distro")
        else:
            img = s.sandbox_image
            r = subprocess.run(["docker", "image", "inspect", img], capture_output=True)
            if r.returncode:
                out.append(f"AM_SANDBOX_IMAGE: image {img!r} not built (docker build -t {img} sandbox/)")
    if mode in ("llm", "all"):
        out += config.llm_problems()
    return list(dict.fromkeys(out))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", default="mock", choices=["mock", "localnet", "docker", "llm", "all"])
    ap.add_argument("--miner", action="append", default=[], help="miner strategy that will run (repeatable)")
    ap.add_argument("--quiet", action="store_true", help="print only problems")
    a = ap.parse_args()

    probs = mode_problems(a.mode, a.miner)
    if a.quiet:
        if probs:
            print("AuditMesh configuration error:\n" + "\n".join(f"  - {p}" for p in probs), file=sys.stderr)
            print("  run `python scripts/check_env.py` for a full report", file=sys.stderr)
        return 1 if probs else 0

    src = envfile.loaded_from()
    print(f"AuditMesh environment check (mode: {a.mode})")
    print(f"env file: {src or str(envfile.env_path()) + '  NOT FOUND (cp .env.example .env)'}\n")
    print(f"{'variable':<20} {'from':<8} value")
    for name, default, what, secret in VARS:
        where, v = status(name)
        if where == "default":
            shown = f"(default: {default})" if default else "(unset)"
        elif secret:
            shown = "(set, hidden)"
        else:
            shown = v
        print(f"{name:<20} {where:<8} {shown}    # {what}")

    print("\ntools:")
    s = config.settings
    for label, path in (("forge", s.forge_bin), ("solc", s.solc_bin)):
        ok = os.path.isfile(path) and os.access(path, os.X_OK)
        print(f"  {label:<8} {'ok  ' + path if ok else 'MISSING (' + path + ')'}")
    for tool in ("unshare", "docker"):
        p = shutil.which(tool)
        print(f"  {tool:<8} {'ok  ' + p if p else 'not found'}")

    fe = BACKEND.parent / "frontend"
    fe_env = {}
    for name in (".env.local", ".env"):
        fe_env.update({k: v for k, v in envfile.read(fe / name).items() if k not in fe_env})
    url = os.environ.get("NEXT_PUBLIC_TELEMETRY_URL") or fe_env.get("NEXT_PUBLIC_TELEMETRY_URL", "")
    print("\nfrontend:")
    print(f"  NEXT_PUBLIC_TELEMETRY_URL = {url or '(empty: in-browser demo replay)'}"
          + ("" if (fe / ".env.local").is_file() else "   (frontend/.env.local not found)"))

    if probs:
        print(f"\nNOT READY for {a.mode}:")
        for p in probs:
            print(f"  - {p}")
        return 1
    print(f"\nready for {a.mode}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
