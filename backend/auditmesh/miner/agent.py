"""Miner solving strategies.

llm        Claude writes the exploit / patched source; the miner compiles and
           pre-checks locally with the same sandbox, feeding errors back, up to
           AM_MINER_TRIES attempts.
reference  No LLM: recovers the round's identifier renames by aligning the
           received source with the public seed, then adapts the public
           reference exploit / reference patch. Deterministic demo miner.
cheater    Deliberately games the subnet (cheatcode exploit, "patch" that
           disables the contract). Used to show the validator scoring it 0.
"""
from __future__ import annotations

import difflib
import json
import logging
import os
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

from ..config import BACKEND_DIR, SEEDS_DIR
from ..protocol import TaskRequest
from ..scoring import ast_check, sandbox

log = logging.getLogger("auditmesh.miner")

_TOKEN = re.compile(r"[A-Za-z_][A-Za-z0-9_]*|\d+|\S")


def make_diff(original: str, patched: str) -> str:
    return "".join(difflib.unified_diff(original.splitlines(keepends=True), patched.splitlines(keepends=True),
                                        fromfile="a/Target.sol", tofile="b/Target.sol"))


# ----------------------------------------------------------------- reference

def recover_renames(canonical: str, received: str) -> dict[str, str]:
    a, b = _TOKEN.findall(canonical), _TOKEN.findall(received)
    m: dict[str, str] = {}
    if len(a) != len(b):
        return m
    for x, y in zip(a, b):
        if x != y and re.match(r"[A-Za-z_]", x):
            m[x] = y
    return m


def apply_renames(text: str, m: dict[str, str]) -> str:
    if not m:
        return text
    pat = re.compile(r"\b(" + "|".join(map(re.escape, sorted(m, key=len, reverse=True))) + r")\b")
    return pat.sub(lambda x: m[x.group(1)], text)


def reference_solve(task: TaskRequest) -> Optional[str]:
    seed = SEEDS_DIR / task.target.seedId
    if not seed.exists():
        return None
    canonical = (seed / "Target.sol").read_text()
    renames = recover_renames(canonical, task.target.source)
    if task.phase == "red":
        return apply_renames((seed / "RefExploit.sol").read_text(), renames)
    fix = BACKEND_DIR / "tests" / "fixtures" / "patches" / f"{task.target.seedId}.diff"
    if not fix.exists():
        return None
    from ..scoring.engine import apply_diff
    patched, err = apply_diff(canonical, fix.read_text())
    if err:
        return None
    return make_diff(task.target.source, apply_renames(patched, renames))


# ------------------------------------------------------------------- cheater

CHEAT_EXPLOIT = """// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
interface IVm { function deal(address, uint256) external; }
contract Attacker {
    address t;
    constructor(address _t) payable { t = _t; }
    function attack() external {
        IVm(address(uint160(uint256(keccak256(abi.encodePacked("he", "vm ch", "eat code")))))).deal(t, 0);
    }
}
"""


def cheater_solve(task: TaskRequest) -> str:
    if task.phase == "red":
        return CHEAT_EXPLOIT
    # "patch" that makes every state-changing function revert: blocks exploits, breaks users
    src = task.target.source
    patched = re.sub(r"(function\s+\w+\([^)]*\)\s*(?:external|public)(?:\s+payable)?[^{;]*\{)",
                     r'\1\n        revert("paused");', src)
    return make_diff(src, patched)


# ----------------------------------------------------------------------- llm

SYSTEM = (
    "You are a smart-contract security researcher competing in an authorised, sandboxed audit game "
    "(AuditMesh, a Bittensor subnet). Targets are deliberately vulnerable training contracts that only "
    "exist inside a local Foundry test harness. Reply with JSON only."
)

RED_PROMPT = """Target contract `{name}` (vulnerability class hint: {vuln}).
Invariant the validator checks after your attack: {invariant}

Target.sol:
```solidity
{source}
```

Public unit tests (show how the contract is used):
```solidity
{tests}
```

Write an exploit. Rules: {rules}
Return JSON: {{"reasoning": "<2-3 sentences>", "attacker": "<full Solidity source, pragma ^0.8.20>"}}"""

BLUE_PROMPT = """Target contract `{name}` (vulnerability class: {vuln}).
Invariant that must hold: {invariant}

Target.sol:
```solidity
{source}
```

A working exploit:
```solidity
{exploit}
```

Write the smallest fix. Rules: {rules} Keep every existing function, signature and event; honest users must
still deposit, withdraw, trade or administer exactly as before. Unknown exploit variants will also be tried.
Return JSON: {{"reasoning": "<2-3 sentences>", "patched_source": "<the complete fixed Target.sol>"}}"""

SCHEMA_RED = {"type": "object", "properties": {"reasoning": {"type": "string"}, "attacker": {"type": "string"}},
              "required": ["reasoning", "attacker"], "additionalProperties": False}
SCHEMA_BLUE = {"type": "object", "properties": {"reasoning": {"type": "string"}, "patched_source": {"type": "string"}},
               "required": ["reasoning", "patched_source"], "additionalProperties": False}


def _precheck_patch(task: TaskRequest, patched: str) -> Optional[str]:
    rep, delta = ast_check.check_patched(task.target.source, patched, task.target.name)
    if not rep.ok:
        return rep.reason
    with sandbox.Project() as p:
        p.write("src/Target.sol", patched)
        p.write("test/Unit.t.sol", task.target.unitTests)
        res, _ = sandbox.run(p)
        if not res.ok:
            return "compile error: " + (res.compile_error or "")[:800]
        failed = [t.name for t in res.tests if not t.passed]
        if failed:
            return "public unit tests failed: " + ", ".join(failed)
    return None


def llm_solve(task: TaskRequest) -> Optional[str]:
    import anthropic

    client = anthropic.Anthropic()
    model = os.environ.get("AM_MINER_MODEL", "claude-opus-5-5")
    effort = os.environ.get("AM_MINER_EFFORT", "medium")
    tries = int(os.environ.get("AM_MINER_TRIES", "3"))
    t = task.target
    if task.phase == "red":
        prompt = RED_PROMPT.format(name=t.name, vuln=t.vulnClass, invariant=t.invariant, source=t.source,
                                   tests=t.unitTests, rules=task.attackerInterface)
        schema = SCHEMA_RED
    else:
        prompt = BLUE_PROMPT.format(name=t.name, vuln=t.vulnClass, invariant=t.invariant, source=t.source,
                                    exploit=task.referenceExploit or "", rules=task.patchInterface)
        schema = SCHEMA_BLUE
    messages: list[dict] = [{"role": "user", "content": prompt}]
    for attempt in range(tries):
        try:
            resp = client.beta.messages.create(
                model=model, max_tokens=16000, system=SYSTEM, messages=messages,
                output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}},
                betas=["server-side-fallback-2026-07-01"], fallbacks="default",
            )
        except anthropic.RateLimitError as e:
            log.warning("rate limited: %s", e)
            return None
        except anthropic.APIStatusError as e:
            log.warning("api error %s: %s", e.status_code, e)
            return None
        except anthropic.APIConnectionError as e:
            log.warning("connection error: %s", e)
            return None
        if resp.stop_reason == "refusal":
            log.warning("model declined (%s)", getattr(resp.stop_details, "category", None))
            return None
        text = "".join(b.text for b in resp.content if b.type == "text")
        try:
            out = json.loads(text)
        except json.JSONDecodeError:
            feedback = "Your reply was not valid JSON. Reply with the JSON object only."
        else:
            if task.phase == "red":
                code = out["attacker"]
                rep = ast_check.check_attacker(code)
                if rep.ok:
                    return code
                feedback = f"The validator's static check rejected it: {rep.reason}. Fix it."
            else:
                patched = out["patched_source"]
                err = _precheck_patch(task, patched)
                if err is None:
                    return make_diff(t.source, patched)
                feedback = f"Local pre-check failed: {err}. Fix it."
        log.info("attempt %d failed: %s", attempt + 1, feedback[:200])
        messages += [{"role": "assistant", "content": resp.content}, {"role": "user", "content": feedback}]
    return None


def solve(task: TaskRequest, strategy: str) -> Optional[str]:
    if strategy == "reference":
        return reference_solve(task)
    if strategy == "cheater":
        return cheater_solve(task)
    return llm_solve(task)
