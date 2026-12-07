"""Seed targets and the per-round mutator.

A seed directory holds:
  meta.json      name, vulnClass, invariant, rename pools, constant pools
  Target.sol     the vulnerable contract (sent to miners)
  Unit.t.sol     public unit tests (sent to miners)
  Hidden.t.sol   hidden unit tests (validator only, Blue gate)
  Env.sol        validator-owned deploy/seed/invariant/liveness hooks
  RefExploit.sol reference exploit (validator only; given to Blue miners)
  Variants/*.sol optional held-out exploit variants (validator only)

The mutator renames identifiers and jitters constants consistently across all
files, so each round's target is a fresh variant that cannot be answered from
a memorised corpus, while every validator-owned file still lines up.
"""
from __future__ import annotations

import hashlib
import json
import os
import random
import re
from dataclasses import dataclass, field
from pathlib import Path

from ..config import SEEDS_DIR


@dataclass
class Target:
    id: str
    seed_id: str
    name: str
    vuln_class: str
    invariant: str
    source: str
    unit_tests: str
    hidden_tests: str
    env: str
    ref_exploit: str
    variants: list[str] = field(default_factory=list)

    def public(self) -> dict:
        """What miners are allowed to see."""
        return {
            "id": self.id,
            "seedId": self.seed_id,
            "name": self.name,
            "vulnClass": self.vuln_class,
            "invariant": self.invariant,
            "source": self.source,
            "unitTests": self.unit_tests,
        }


def seeds_dir() -> Path:
    """AM_SEEDS_DIR lets a production validator keep hidden tests and held-out
    variants out of the public repo; the repo ships a demo set."""
    return Path(os.environ.get("AM_SEEDS_DIR", str(SEEDS_DIR)))


def list_seeds() -> list[str]:
    return sorted(p.name for p in seeds_dir().iterdir() if (p / "meta.json").exists())


def _read(p: Path) -> str:
    return p.read_text() if p.exists() else ""


def load_seed(seed_id: str) -> tuple[dict, dict[str, str]]:
    d = seeds_dir() / seed_id
    meta = json.loads((d / "meta.json").read_text())
    files = {
        "source": _read(d / "Target.sol"),
        "unit_tests": _read(d / "Unit.t.sol"),
        "hidden_tests": _read(d / "Hidden.t.sol"),
        "env": _read(d / "Env.sol"),
        "ref_exploit": _read(d / "RefExploit.sol"),
    }
    vdir = d / "Variants"
    variants = [p.read_text() for p in sorted(vdir.glob("*.sol"))] if vdir.exists() else []
    for i, v in enumerate(variants):
        files[f"variant_{i}"] = v
    return meta, files


def mutate(seed_id: str, round_id: str, *, identity: bool = False) -> Target:
    """Deterministic per (seed, round): same inputs give the same variant."""
    meta, files = load_seed(seed_id)
    # The validator-only secret makes each round's variant unpredictable to miners.
    secret = os.environ.get("AM_MUTATION_SECRET", "dev-secret-change-me")
    rng = random.Random(hashlib.sha256(f"{secret}:{seed_id}:{round_id}".encode()).digest())
    renames: dict[str, str] = {}
    if not identity:
        for ident, pool in meta.get("renames", {}).items():
            renames[ident] = rng.choice(pool)
    consts: dict[str, int] = {}
    if not identity:
        for cname, pool in meta.get("constants", {}).items():
            consts[cname] = rng.choice(pool)

    def apply(text: str) -> str:
        if renames:
            pat = re.compile(r"\b(" + "|".join(map(re.escape, sorted(renames, key=len, reverse=True))) + r")\b")
            text = pat.sub(lambda m: renames[m.group(1)], text)
        for cname, val in consts.items():
            text = re.sub(rf"(\b{re.escape(cname)}\s*=\s*)\d+", rf"\g<1>{val}", text)
        return text

    out = {k: apply(v) for k, v in files.items()}
    name = renames.get(meta["name"], meta["name"])
    variants = [out[k] for k in sorted(k for k in out if k.startswith("variant_"))]
    return Target(
        id=f"{seed_id}@{round_id}",
        seed_id=seed_id,
        name=name,
        vuln_class=meta["vulnClass"],
        invariant=meta["invariant"],
        source=out["source"],
        unit_tests=out["unit_tests"],
        hidden_tests=out["hidden_tests"],
        env=out["env"],
        ref_exploit=out["ref_exploit"],
        variants=variants,
    )
