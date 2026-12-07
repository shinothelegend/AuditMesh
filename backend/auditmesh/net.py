"""Signed HTTP between neurons (btauth/1 via bittensor.http_auth)."""
from __future__ import annotations

import json
from typing import Any, Optional

import httpx


def signed_post(wallet, url_base: str, path: str, payload: dict, receiver_ss58: Optional[str],
                timeout: float = 20.0) -> tuple[int, Any]:
    import bittensor as bt
    body = json.dumps(payload, separators=(",", ":")).encode()
    headers = bt.http_auth.sign(wallet, method="POST", path=path, body=body, receiver_ss58=receiver_ss58)
    headers["content-type"] = "application/json"
    base = url_base if url_base.startswith("http") else f"http://{url_base}"
    r = httpx.post(base.rstrip("/") + path, content=body, headers=headers, timeout=timeout)
    try:
        return r.status_code, r.json()
    except ValueError:
        return r.status_code, r.text
