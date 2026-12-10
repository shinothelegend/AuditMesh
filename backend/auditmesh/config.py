"""Runtime configuration, all overridable by environment variables or backend/.env.

Every variable is documented in backend/.env.example. `python scripts/check_env.py` reports what is set.
"""
from __future__ import annotations

import os
import shutil
from dataclasses import dataclass, field
from pathlib import Path

from . import envfile

envfile.load()  # backend/.env (or $AM_ENV_FILE); real environment wins, blank == unset

BACKEND_DIR = Path(__file__).resolve().parent.parent
HARNESS_DIR = BACKEND_DIR / "sandbox" / "harness"
SEEDS_DIR = Path(__file__).resolve().parent / "tasks" / "seeds"



def _data_dir() -> Path:
    """Runtime state (SQLite DBs, dev wallets). SQLite WAL locking fails across processes on a Windows drive
    mounted in WSL (/mnt/c/...), so a checkout there keeps its state on the Linux disk instead."""
    v = os.environ.get("AM_DATA_DIR", "").strip()
    if v:
        return Path(os.path.expanduser(v))
    if str(BACKEND_DIR).startswith("/mnt/"):
        return Path.home() / ".auditmesh" / "data"
    return BACKEND_DIR / "data"


DATA_DIR = _data_dir()
DEV_MUTATION_SECRET = "dev-secret-change-me"
PLACEHOLDER_SECRETS = {DEV_MUTATION_SECRET, "change-me", ""}


class ConfigError(SystemExit):
    """Startup configuration problem. Exits with a message that names the variable(s) to fix."""

    def __init__(self, problems: list[str]):
        src = envfile.loaded_from()
        where = f"{src}" if src else f"{envfile.env_path()} (not found; copy backend/.env.example)"
        msg = "AuditMesh configuration error:\n" + "\n".join(f"  - {p}" for p in problems)
        msg += f"\n  env file: {where}\n  run `python scripts/check_env.py` for a full report"
        super().__init__(msg)
        self.problems = problems


def _env(name: str, default: str) -> str:
    return os.environ.get(name, "").strip() or default


def _int(name: str, default: str) -> int:
    v = _env(name, default)
    try:
        return int(v)
    except ValueError:
        raise ConfigError([f"{name}={v!r} is not a whole number (default {default})"]) from None


def _float(name: str, default: str) -> float:
    v = _env(name, default)
    try:
        return float(v)
    except ValueError:
        raise ConfigError([f"{name}={v!r} is not a number (default {default})"]) from None


def _bin(name: str, default: str) -> str:
    """forge needs an absolute solc path (a bare `solc` fails with "solc does not exist")."""
    v = os.path.expanduser(_env(name, default))
    return shutil.which(v) or v


@dataclass
class Settings:
    # sandbox
    sandbox_mode: str = field(default_factory=lambda: _env("AM_SANDBOX", "local"))  # local | docker
    sandbox_image: str = field(default_factory=lambda: _env("AM_SANDBOX_IMAGE", "auditmesh/sandbox:latest"))
    forge_bin: str = field(default_factory=lambda: _bin("AM_FORGE", "forge"))
    solc_bin: str = field(default_factory=lambda: _bin("AM_SOLC", "solc"))
    run_timeout_s: int = field(default_factory=lambda: _int("AM_RUN_TIMEOUT", "90"))
    max_source_bytes: int = field(default_factory=lambda: _int("AM_MAX_SOURCE_BYTES", "24000"))
    attacker_funding_ether: int = 10
    # chain
    chain_mode: str = field(default_factory=lambda: _env("AM_CHAIN", "mock"))  # mock | bittensor
    network: str = field(default_factory=lambda: _env("AM_NETWORK", "local"))  # local | test | finney | ws://...
    netuid: int = field(default_factory=lambda: _int("AM_NETUID", "2"))
    split: tuple[int, int] = (39321, 26214)
    min_validator_stake: float = field(default_factory=lambda: _float("AM_MIN_VALIDATOR_STAKE", "10"))
    # rounds
    red_seconds: int = field(default_factory=lambda: _int("AM_RED_SECONDS", "180"))
    blue_seconds: int = field(default_factory=lambda: _int("AM_BLUE_SECONDS", "180"))
    ema_alpha: float = field(default_factory=lambda: _float("AM_EMA_ALPHA", "0.3"))
    # storage / api
    db_path: str = field(default_factory=lambda: os.path.expanduser(_env("AM_DB", str(DATA_DIR / "auditmesh.db"))))


settings = Settings()


# provider -> (key variable, default model). Gemini and Groq are used through their OpenAI-compatible APIs.
LLM_PROVIDERS = {
    "anthropic": ("ANTHROPIC_API_KEY", "claude-opus-5-5"),
    "gemini": ("GEMINI_API_KEY", "gemini-3.8-flash"),
    "groq": ("GROQ_API_KEY", "openai/gpt-oss-120b"),
}


def llm_provider() -> str:
    """AM_MINER_PROVIDER if set, otherwise the first provider that has a key."""
    chosen = os.environ.get("AM_MINER_PROVIDER", "").strip().lower()
    if chosen:
        return chosen
    return next((p for p, (key, _) in LLM_PROVIDERS.items() if os.environ.get(key, "").strip()), "anthropic")


def llm_model(provider: str) -> str:
    model = os.environ.get("AM_MINER_MODEL", "").strip()
    # a Claude model name left in .env must not be sent to another provider
    if not model or (provider != "anthropic" and model.startswith("claude")):
        return LLM_PROVIDERS[provider][1]
    return model


def llm_problems() -> list[str]:
    provider = llm_provider()
    if provider not in LLM_PROVIDERS:
        return [f"AM_MINER_PROVIDER={provider!r} must be one of {', '.join(LLM_PROVIDERS)}"]
    key = LLM_PROVIDERS[provider][0]
    if os.environ.get(key, "").strip():
        return []
    return [f"{key} is required for --strategy llm with provider {provider} (set it in backend/.env or your "
            "shell; GEMINI_API_KEY or GROQ_API_KEY work too)"]


def problems(role: str, strategy: str | None = None) -> list[str]:
    """Configuration problems for a process role: validator | miner | api | setup_localnet."""
    s, out = settings, []
    if s.chain_mode not in ("mock", "bittensor"):
        out.append(f"AM_CHAIN={s.chain_mode!r} must be 'mock' or 'bittensor'")
    if s.sandbox_mode not in ("local", "docker"):
        out.append(f"AM_SANDBOX={s.sandbox_mode!r} must be 'local' or 'docker'")
    if not 0 < s.ema_alpha <= 1:
        out.append(f"AM_EMA_ALPHA={s.ema_alpha} must be in (0, 1]")
    for name, v in (("AM_RED_SECONDS", s.red_seconds), ("AM_BLUE_SECONDS", s.blue_seconds),
                    ("AM_RUN_TIMEOUT", s.run_timeout_s)):
        if v <= 0:
            out.append(f"{name}={v} must be greater than 0")
    if s.chain_mode == "bittensor" or role == "setup_localnet":
        if not os.environ.get("AM_NETWORK", "").strip():
            out.append("AM_NETWORK is required for the real chain (e.g. ws://127.0.0.1:9944, test, finney)")
        if role != "setup_localnet" and not os.environ.get("AM_NETUID", "").strip():
            out.append("AM_NETUID is required for the real chain (run scripts/setup_localnet.py; it writes it to .env)")

    runs_sandbox = role == "validator" or (role == "miner" and strategy == "llm")
    if runs_sandbox and s.sandbox_mode == "local":
        if not (os.path.isfile(s.forge_bin) and os.access(s.forge_bin, os.X_OK)):
            out.append(f"AM_FORGE: forge not found ({s.forge_bin!r}); install Foundry 1.5.x or set AM_FORGE to its path")
        if not (os.path.isfile(s.solc_bin) and os.access(s.solc_bin, os.X_OK)):
            out.append(f"AM_SOLC: solc not found ({s.solc_bin!r}); install solc 0.8.28 or set AM_SOLC to its absolute path")
    if runs_sandbox and s.sandbox_mode == "docker" and not shutil.which("docker"):
        out.append("AM_SANDBOX=docker but the `docker` command is not on PATH (start Docker Desktop / enable WSL integration)")

    if role == "validator":
        secret = os.environ.get("AM_MUTATION_SECRET", "").strip()
        if s.chain_mode == "bittensor" and secret in PLACEHOLDER_SECRETS:
            out.append("AM_MUTATION_SECRET must be set to a private random value on a real chain "
                       "(python -c \"import secrets; print(secrets.token_hex(32))\")")
        seeds = os.environ.get("AM_SEEDS_DIR", "").strip()
        if seeds and not Path(seeds).is_dir():
            out.append(f"AM_SEEDS_DIR={seeds!r} is not a directory")
    if role == "miner" and strategy == "llm":
        out += llm_problems()
    return out


def validate(role: str, strategy: str | None = None) -> None:
    """Exit with a clear message naming every missing/invalid variable for this role."""
    found = problems(role, strategy)
    if found:
        raise ConfigError(found)
