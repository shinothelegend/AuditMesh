"""Wallet helpers for dev: create unencrypted wallets under a local path."""
from __future__ import annotations

import os
from pathlib import Path

from .config import DATA_DIR


def wallet_path() -> str:
    return os.path.expanduser(os.environ.get("AM_WALLET_PATH", "").strip() or str(DATA_DIR / "wallets"))


def load_or_create(name: str, hotkey: str = "default", *, create: bool = True):
    import bittensor as bt
    path = wallet_path()
    w = bt.Wallet(name=name, hotkey=hotkey, path=path)
    base = Path(path) / name
    if create and not (base / "hotkeys" / hotkey).exists():
        if not (base / "coldkey").exists():
            w.create_new_coldkey(use_password=False, overwrite=False, suppress=True)
        w.create_new_hotkey(use_password=False, overwrite=False, suppress=True)
    return w
