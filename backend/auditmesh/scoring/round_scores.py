"""Turn per-submission sandbox results into round scores (0..1) per mechanism.

Red (mechanism 0)
  * invalid -> 0
  * ordered by on-chain commitment block, then receive time
  * same normalised AST hash as an earlier valid exploit -> 0 (duplicateOf set)
  * same behaviour (same drained amount) as an earlier valid exploit -> 0.5^k
    for the k-th repeat: independent rediscovery earns something, first wins

Blue (mechanism 1)
  * gates: diff applies, compiles, unit + hidden + liveness tests pass, every
    exploit (reference, every valid Red exploit this round, held-out variants)
    is blocked. Any gate fails -> 0
  * duplicate patched-AST hash of an earlier patch -> 0
  * survivors ranked by quality = size term x gas term, normalised so the best
    patch scores 1
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional


@dataclass
class Entry:
    id: str
    uid: int
    passed: bool
    ast_hash: Optional[str]
    commit_block: int
    received_at: float
    drained: Optional[str] = None       # red
    changed_nodes: Optional[int] = None  # blue
    gas_delta: Optional[int] = None      # blue
    score: float = 0.0
    duplicate_of: Optional[str] = None


def score_red(entries: list[Entry]) -> list[Entry]:
    valid = sorted((e for e in entries if e.passed), key=lambda e: (e.commit_block, e.received_at))
    by_ast: dict[str, str] = {}
    by_behaviour: dict[str, int] = {}
    for e in valid:
        if e.ast_hash and e.ast_hash in by_ast:
            e.score, e.duplicate_of = 0.0, by_ast[e.ast_hash]
            continue
        if e.ast_hash:
            by_ast[e.ast_hash] = e.id
        key = e.drained or "?"
        k = by_behaviour.get(key, 0)
        by_behaviour[key] = k + 1
        e.score = 0.5 ** k
    for e in entries:
        if not e.passed:
            e.score = 0.0
    return entries


def patch_quality(changed_nodes: Optional[int], gas_delta: Optional[int]) -> float:
    size = 1.0 / (1.0 + max(changed_nodes or 0, 0) / 40.0)
    gas = 1.0 / (1.0 + max(gas_delta or 0, 0) / 50_000.0)
    return size * gas


def score_blue(entries: list[Entry]) -> list[Entry]:
    valid = sorted((e for e in entries if e.passed), key=lambda e: (e.commit_block, e.received_at))
    by_ast: dict[str, str] = {}
    survivors: list[Entry] = []
    for e in valid:
        if e.ast_hash and e.ast_hash in by_ast:
            e.score, e.duplicate_of = 0.0, by_ast[e.ast_hash]
            continue
        if e.ast_hash:
            by_ast[e.ast_hash] = e.id
        survivors.append(e)
    if survivors:
        q = {e.id: patch_quality(e.changed_nodes, e.gas_delta) for e in survivors}
        best = max(q.values()) or 1.0
        for e in survivors:
            e.score = q[e.id] / best
    for e in entries:
        if not e.passed:
            e.score = 0.0
    return entries


def update_ema(old: float, score: float, alpha: float) -> float:
    return alpha * score + (1.0 - alpha) * old


def normalise(values: dict[int, float]) -> tuple[list[int], list[float]]:
    uids = sorted(values)
    tot = sum(max(v, 0.0) for v in values.values())
    if tot <= 0:
        return uids, [0.0 for _ in uids]
    return uids, [max(values[u], 0.0) / tot for u in uids]
