"""Minimal .env support (stdlib only, so scripts/check_env.py works before `pip install`).

Rules, shared with scripts/_env.sh:
  * `KEY=value`, optional `export ` prefix, `#` comment lines, optional single/double quotes.
  * An unquoted value ends at ` #` (inline comment).
  * A value already set in the real environment wins over the file.
  * A blank value (`ANTHROPIC_API_KEY=`) counts as unset, in the file and in the environment,
    so the code default applies instead of an empty string.

The file is backend/.env unless AM_ENV_FILE points elsewhere.
"""
from __future__ import annotations

import os
import re
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
_KEY = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_loaded: Path | None = None


def env_path() -> Path:
    return Path(os.environ.get("AM_ENV_FILE") or BACKEND_DIR / ".env")


def parse(text: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        key, sep, val = line.partition("=")
        key = key.strip()
        if not sep or not _KEY.match(key):
            continue
        val = val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in "'\"":
            val = val[1:-1]
        else:
            val = re.split(r"\s+#", val, maxsplit=1)[0].rstrip()
        out[key] = val
    return out


def read(path: Path | None = None) -> dict[str, str]:
    p = path or env_path()
    return parse(p.read_text(encoding="utf-8")) if p.is_file() else {}


def load(path: Path | None = None) -> Path | None:
    """Fill os.environ from the .env file without overriding non-blank values. Idempotent."""
    global _loaded
    p = path or env_path()
    for k in [k for k, v in os.environ.items() if k.startswith(("AM_", "ANTHROPIC_")) and not v.strip()]:
        del os.environ[k]  # blank == unset
    for k, v in read(p).items():
        if v and not os.environ.get(k, "").strip():
            os.environ[k] = v
    _loaded = p if p.is_file() else None
    return _loaded


def loaded_from() -> Path | None:
    return _loaded


def set_key(key: str, value: str, path: Path | None = None) -> Path:
    """Set KEY=value in the .env file, replacing an existing (or commented-out) line, else appending."""
    p = path or env_path()
    lines = p.read_text(encoding="utf-8").splitlines() if p.is_file() else []
    pat = re.compile(rf"^\s*#?\s*(export\s+)?{re.escape(key)}\s*=")
    for i, line in enumerate(lines):
        if pat.match(line):
            lines[i] = f"{key}={value}"
            break
    else:
        lines.append(f"{key}={value}")
    p.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return p
