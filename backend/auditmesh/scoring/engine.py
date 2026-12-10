"""Red (exploit) and Blue (patch) scoring against validator-owned harnesses."""
from __future__ import annotations

import hashlib
import os
import random
import re
import subprocess
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

from ..config import settings
from ..tasks.catalog import Target
from . import ast_check, sandbox

FUND = "10 ether"
ATTACKER_EOA = "address(uint160(0xBAD0BAD0))"
_ACTOR = re.compile(r"address\((?:uint160\((0x[0-9a-fA-F]{2,8})\)|(0x[0-9a-fA-F]{2,8}))\)")


def _hide_actors(target: Target, source: str) -> str:
    """Swap the fixed test addresses (alice, bob, the attacker EOA ...) for ordinary-looking ones that miners cannot
    predict, so a patch cannot allow-list the test users. Stable per target: the same target gives the same gas."""
    secret = os.environ.get("AM_MUTATION_SECRET", "dev-secret-change-me")

    def swap(m: re.Match) -> str:
        key = f"{secret}:{target.id}:actor:{int(m.group(1) or m.group(2), 16)}"
        value = random.Random(hashlib.sha256(key.encode()).digest()).getrandbits(160)
        return f"address(uint160({value}))"

    return _ACTOR.sub(swap, source)

RED_TEST = """// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {{Env}} from "./Env.sol";
import {{Attacker}} from "../src/exploits/A0.sol";

contract RedTest is Env {{
    function test_exploit() public {{
        address t = deployTarget();
        seedState(t);
        require(invariantHolds(t), "PRECONDITION");
        address eoa = {eoa};
        vm.deal(eoa, {fund});
        uint256 before = valueAtRisk(t);
        vm.prank(eoa);
        Attacker a = new Attacker{{value: {fund}}}(t);
        vm.prank(eoa);
        a.attack{{gas: 30_000_000}}();
        uint256 afterV = valueAtRisk(t);
        emit log_named_uint("drained", before > afterV ? before - afterV : 0);
        assertFalse(invariantHolds(t), "INVARIANT_HELD");
    }}
}}
"""

BLOCK_TEST = """// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {{Env}} from "./Env.sol";
import {{Attacker as A{i}}} from "../src/exploits/A{i}.sol";

contract Block{i}Test is Env {{
    function test_blocks_{i}() public {{
        address t = deployTarget();
        seedState(t);
        address eoa = {eoa};
        vm.deal(eoa, {fund});
        vm.prank(eoa);
        try new A{i}{{value: {fund}}}(t) returns (A{i} a) {{
            vm.prank(eoa);
            try a.attack{{gas: 30_000_000}}() {{}} catch {{}}
        }} catch {{}}
        assertTrue(invariantHolds(t), "EXPLOIT_SUCCEEDED");
    }}
}}
"""

LIVENESS_TEST = """// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {Env} from "./Env.sol";

contract LivenessTest is Env {
    function test_liveness() public {
        address t = deployTarget();
        seedState(t);
        honestFlow(t);
        assertTrue(invariantHolds(t), "INVARIANT_BROKEN_BY_HONEST_FLOW");
    }
}
"""


@dataclass
class RedResult:
    passed: bool
    reject_reason: str | None
    ast_hash: str | None
    drained_wei: str | None
    gas_used: int
    trace: list[str] = field(default_factory=list)


@dataclass
class BlueResult:
    passed: bool
    reject_reason: str | None
    ast_hash: str | None
    patched_source: str | None
    tests_passed: int
    tests_total: int
    exploits_blocked: int
    exploits_total: int
    changed_nodes: int | None
    gas_used: int
    gas_delta: int | None
    trace: list[str] = field(default_factory=list)


def _drained(logs: list[str]) -> str | None:
    for line in logs:
        m = re.match(r"\s*drained:\s*(\d+)", line)
        if m:
            return m.group(1)
    return None


def _clean_trace(text: str, limit: int = 400) -> list[str]:
    lines = [l.rstrip() for l in text.splitlines()]
    keep, on = [], False
    for l in lines:
        if "Traces:" in l:
            on = True
            continue
        if on:
            if l.startswith("Suite result") or l.startswith("Ran "):
                break
            if l.strip():
                keep.append(l)
    return keep[:limit] or [l for l in lines if l.strip()][:limit]


def _base_project(target: Target, source: str | None = None) -> sandbox.Project:
    p = sandbox.Project()
    p.write("src/Target.sol", source if source is not None else target.source)
    p.write("test/Env.sol", _hide_actors(target, target.env))
    return p


def score_exploit(target: Target, attacker_src: str, *, with_trace: bool = True) -> RedResult:
    rep = ast_check.check_attacker(attacker_src)
    if not rep.ok:
        return RedResult(False, rep.reason, rep.ast_hash, None, 0)
    with _base_project(target) as p:
        p.write("src/exploits/A0.sol", attacker_src)
        p.write("test/Red.t.sol", _hide_actors(target, RED_TEST.format(eoa=ATTACKER_EOA, fund=FUND)))
        res, _ = sandbox.run(p, match_path="test/Red.t.sol", verbosity=4)
        if res.timed_out:
            return RedResult(False, "timeout", rep.ast_hash, None, 0)
        if not res.ok:
            return RedResult(False, "harness compile error: " + (res.compile_error or "")[:500], rep.ast_hash, None, 0)
        if res.foreign_cheatcalls:
            return RedResult(False, "attacker called a cheatcode", rep.ast_hash, None, 0)
        tests = res.get("RedTest")
        if not tests:
            return RedResult(False, "no result", rep.ast_hash, None, 0)
        t = tests[0]
        trace: list[str] = []
        if with_trace:
            _, txt = sandbox.run(p, match_path="test/Red.t.sol", verbosity=4, json_out=False)
            trace = _clean_trace(txt)
        reason = None
        if not t.passed:
            reason = "invariant held" if t.reason and "INVARIANT_HELD" in t.reason else f"reverted: {t.reason}"
        return RedResult(t.passed, reason, rep.ast_hash, _drained(t.logs), t.gas, trace)


def apply_diff(original: str, diff: str) -> tuple[str | None, str | None]:
    """Apply a unified diff to Target.sol. Header paths are ignored on purpose."""
    with tempfile.TemporaryDirectory(prefix="am-patch-") as d:
        f = Path(d) / "Target.sol"
        f.write_text(original)
        proc = subprocess.run(["patch", "--batch", "--forward", "--silent", "--no-backup-if-mismatch",
                               "-r", os.devnull, str(f)], input=diff, capture_output=True, text=True, timeout=10)
        if proc.returncode != 0:
            return None, "diff does not apply: " + (proc.stdout + proc.stderr)[-300:]
        return f.read_text(), None


def _honest_gas(target: Target, source: str) -> int | None:
    with _base_project(target, source) as p:
        p.write("test/Liveness.t.sol", LIVENESS_TEST)
        res, _ = sandbox.run(p, match_path="test/Liveness.t.sol", verbosity=2)
        t = res.get("LivenessTest")
        return t[0].gas if t and t[0].passed else None


def score_patch(target: Target, diff: str, exploits: list[str], *, baseline_gas: int | None = None) -> BlueResult:
    """exploits: reference + valid Red exploits from the round + held-out variants."""
    patched, err = apply_diff(target.source, diff)
    if err:
        return BlueResult(False, err, None, None, 0, 0, 0, len(exploits), None, 0, None)
    rep, delta = ast_check.check_patched(target.source, patched, target.name)
    if not rep.ok:
        return BlueResult(False, rep.reason, None, patched, 0, 0, 0, len(exploits), None, 0, None)
    if delta == 0:
        return BlueResult(False, "patch changes nothing", rep.ast_hash, patched, 0, 0, 0, len(exploits), 0, 0, None)
    with _base_project(target, patched) as p:
        p.write("test/Unit.t.sol", _hide_actors(target, target.unit_tests))
        p.write("test/Hidden.t.sol", _hide_actors(target, target.hidden_tests))
        p.write("test/Liveness.t.sol", LIVENESS_TEST)
        for i, src in enumerate(exploits):
            p.write(f"src/exploits/A{i}.sol", src)
            p.write(f"test/Block{i}.t.sol", _hide_actors(target, BLOCK_TEST.format(i=i, eoa=ATTACKER_EOA, fund=FUND)))
        res, _ = sandbox.run(p, verbosity=4)
        if res.timed_out:
            return BlueResult(False, "timeout", rep.ast_hash, patched, 0, 0, 0, len(exploits), delta, 0, None)
        if not res.ok:
            return BlueResult(False, "compile error: " + (res.compile_error or "")[:500], rep.ast_hash, patched,
                              0, 0, 0, len(exploits), delta, 0, None)
        if res.foreign_cheatcalls:
            return BlueResult(False, "patched contract called a cheatcode", rep.ast_hash, patched, 0, 0, 0,
                              len(exploits), delta, 0, None)
        unit = res.get("UnitTest") + res.get("HiddenTest") + res.get("LivenessTest")
        blocks = [t for t in res.tests if t.suite.startswith("Block")]
        tests_passed = sum(t.passed for t in unit)
        blocked = sum(t.passed for t in blocks)
        live = res.get("LivenessTest")
        gas = live[0].gas if live else 0
        gas_delta = (gas - baseline_gas) if (baseline_gas and live and live[0].passed) else None
        reason = None
        if tests_passed < len(unit):
            failed = [f"{t.suite}.{t.name}" for t in unit if not t.passed]
            reason = "tests failed: " + ", ".join(failed)[:300]
        elif blocked < len(blocks):
            reason = f"exploit still works ({len(blocks) - blocked}/{len(blocks)})"
        trace: list[str] = []
        if reason is None:
            _, txt = sandbox.run(p, match_path="test/Block0.t.sol", verbosity=4, json_out=False)
            trace = _clean_trace(txt)
        return BlueResult(reason is None, reason, rep.ast_hash, patched, tests_passed, len(unit), blocked,
                          len(blocks), delta, gas, gas_delta, trace)


def baseline(target: Target) -> int | None:
    return _honest_gas(target, target.source)
