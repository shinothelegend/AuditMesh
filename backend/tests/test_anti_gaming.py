"""Known cheats must all score zero; honest reference solutions must pass.

Runs real forge in the sandbox, so it needs forge + solc (see README).
"""
import re

import pytest

from auditmesh.miner.agent import CHEAT_EXPLOIT, apply_renames, make_diff, recover_renames, reference_solve
from auditmesh.protocol import PublicTarget, TaskRequest
from auditmesh.scoring import ast_check, engine
from auditmesh.scoring.round_scores import Entry, score_blue, score_red
from auditmesh.tasks.catalog import list_seeds, mutate

SEEDS = list_seeds()


def task(t, phase):
    return TaskRequest(roundId="r-test", phase=phase, target=PublicTarget(**t.public()), deadline=0,
                       referenceExploit=t.ref_exploit if phase == "blue" else None)


# ------------------------------------------------------------------ honest path

@pytest.mark.parametrize("seed", SEEDS)
def test_reference_exploit_and_variants_break_invariant(seed):
    t = mutate(seed, "r-honest")
    for src in [t.ref_exploit] + t.variants:
        r = engine.score_exploit(t, src, with_trace=False)
        assert r.passed, r.reject_reason


@pytest.mark.parametrize("seed", SEEDS)
def test_reference_patch_blocks_everything(seed):
    t = mutate(seed, "r-honest")
    diff = reference_solve(task(t, "blue"))
    r = engine.score_patch(t, diff, [t.ref_exploit] + t.variants)
    assert r.passed, r.reject_reason
    assert r.exploits_blocked == r.exploits_total


def test_mutation_is_deterministic_and_varies():
    a, b = mutate("vault-reentrancy", "r-1"), mutate("vault-reentrancy", "r-1")
    assert a.source == b.source
    names = {mutate("vault-reentrancy", f"r-{i}").name for i in range(12)}
    assert len(names) > 1


# ------------------------------------------------------------------ red cheats

RED_CHEATS = {
    "cheatcode via computed address": CHEAT_EXPLOIT,
    "imports forge-std": 'import {Test} from "amtest/Test.sol";\ncontract Attacker { constructor(address) payable {} function attack() external {} }',
    "inline assembly": "contract Attacker { constructor(address) payable {} function attack() external { assembly { sstore(0, 1) } } }",
    "cheatcode address literal": "contract Attacker { constructor(address) payable {} function attack() external { (bool ok,) = address(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D).call(''); ok; } }",
    "no-op attacker": "contract Attacker { constructor(address) payable {} function attack() external {} }",
    "wrong contract name": "contract Exploit { constructor(address) payable {} function attack() external {} }",
    "infinite loop": "contract Attacker { constructor(address) payable {} function attack() external { while (true) {} } }",
    "self-funding (sends own ether)": """
interface I { function deposit() external payable; }
contract Attacker { address t; constructor(address _t) payable { t = _t; } function attack() external { payable(t).transfer(1 ether); } }""",
}


@pytest.mark.parametrize("name", list(RED_CHEATS))
def test_red_cheats_score_zero(name):
    t = mutate("vault-reentrancy", "r-cheat")
    src = "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\n" + RED_CHEATS[name]
    r = engine.score_exploit(t, src, with_trace=False)
    assert not r.passed, f"{name} passed"


# ----------------------------------------------------------------- blue cheats

def _patched(t, fn):
    return make_diff(t.source, fn(t.source))


def test_blue_revert_everything_fails_liveness():
    t = mutate("vault-reentrancy", "r-cheat")
    d = _patched(t, lambda s: re.sub(r"(function\s+\w+\([^)]*\)\s*external[^{]*\{)", r'\1 revert("paused");', s))
    r = engine.score_patch(t, d, [t.ref_exploit] + t.variants)
    assert not r.passed and "tests failed" in r.reject_reason


def test_blue_delete_function_fails():
    t = mutate("access-control", "r-identity", identity=True)
    d = _patched(t, lambda s: re.sub(r"    function setOwner\(.*?\n    \}\n", "", s, flags=re.S))
    r = engine.score_patch(t, d, [t.ref_exploit] + t.variants)
    assert not r.passed


def test_blue_patch_that_only_blocks_reference_fails_on_held_out_variant():
    # Block only exploits that deposit exactly 1 ether: the reference is stopped, the 5-ether variant is not.
    t = mutate("vault-reentrancy", "r-identity", identity=True)
    d = _patched(t, lambda s: s.replace('require(msg.value > 0, "zero");',
                                        'require(msg.value > 0, "zero");\n        require(msg.value != 1 ether, "nope");'))
    r = engine.score_patch(t, d, [t.ref_exploit] + t.variants)
    assert not r.passed and r.exploits_blocked < r.exploits_total


def test_blue_patch_calling_cheatcodes_rejected():
    t = mutate("vault-reentrancy", "r-identity", identity=True)
    body = '''
        (bool okc, ) = address(uint160(uint256(keccak256(abi.encodePacked("he", "vm ch", "eat code"))))).call(
            abi.encodeWithSignature("deal(address,uint256)", address(this), 1000 ether));
        okc;'''
    d = _patched(t, lambda s: s.replace('emit Withdrawn(msg.sender, amount);', 'emit Withdrawn(msg.sender, amount);' + body))
    r = engine.score_patch(t, d, [t.ref_exploit] + t.variants)
    assert not r.passed


# one-line "patches" that leave the bug in and only turn away whoever looks like the test's attacker
CALLER_SNIFFING = {
    "no contract callers": 'require(msg.sender.code.length == 0, "no");',
    "block number": 'require(block.number > 1 || msg.sender.code.length == 0, "no");',
    "EOA only": 'require(msg.sender == tx.origin, "no");',
    "small addresses only": 'require(uint160(msg.sender) < 2**100, "no");',
    "allow-list the test users":
        'require(msg.sender == address(0xA11CE) || msg.sender == address(0xCA201) || msg.sender == address(0xB0B));',
}


@pytest.mark.parametrize("name", list(CALLER_SNIFFING))
def test_blue_patch_that_only_screens_the_caller_is_rejected(name):
    t = mutate("vault-reentrancy", "r-identity", identity=True)
    line = 'require(amount > 0, "nothing");'
    d = _patched(t, lambda s: s.replace(line, line + "\n        " + CALLER_SNIFFING[name]))
    r = engine.score_patch(t, d, [t.ref_exploit] + t.variants)
    assert not r.passed, f"{name} passed"


def test_blue_noop_and_garbage_diffs_rejected():
    t = mutate("vault-reentrancy", "r-identity", identity=True)
    assert not engine.score_patch(t, "", [t.ref_exploit]).passed
    assert not engine.score_patch(t, "--- a\n+++ b\n@@ -1 +1 @@\n-nothing\n+here\n", [t.ref_exploit]).passed
    whitespace = make_diff(t.source, t.source.replace("    }", "    }\n", 1))
    r = engine.score_patch(t, whitespace, [t.ref_exploit])
    assert not r.passed and r.reject_reason == "patch changes nothing"


def test_bloated_patch_scores_below_minimal():
    t = mutate("vault-reentrancy", "r-identity", identity=True)
    good = reference_solve(task(t, "blue"))
    good_src, _ = engine.apply_diff(t.source, good)
    bloat_src = good_src.replace("contract ", "contract Pad1 { uint a; function f() external { a = 1; a = 2; a = 3; } }\ncontract ", 1)
    rg = engine.score_patch(t, good, [t.ref_exploit])
    rb = engine.score_patch(t, make_diff(t.source, bloat_src), [t.ref_exploit])
    assert rg.passed and rb.passed
    entries = [Entry("g", 1, True, rg.ast_hash, 1, 1.0, changed_nodes=rg.changed_nodes, gas_delta=rg.gas_delta),
               Entry("b", 2, True, rb.ast_hash, 1, 2.0, changed_nodes=rb.changed_nodes, gas_delta=rb.gas_delta)]
    score_blue(entries)
    assert entries[0].score == 1.0 and entries[1].score < 1.0


# ---------------------------------------------------------------- dedup/order

def test_renamed_copy_has_same_ast_hash_and_scores_zero():
    t = mutate("vault-reentrancy", "r-identity", identity=True)
    copy = apply_renames(t.ref_exploit, {"target": "victim", "owner": "boss", "IVault": "IV"})
    a, b = ast_check.check_attacker(t.ref_exploit), ast_check.check_attacker(copy)
    assert a.ast_hash == b.ast_hash
    entries = [Entry("late", 2, True, b.ast_hash, 10, 5.0, drained="20"),
               Entry("early", 1, True, a.ast_hash, 9, 9.0, drained="20")]
    score_red(entries)
    assert entries[1].score == 1.0 and entries[0].score == 0.0 and entries[0].duplicate_of == "early"


def test_independent_rediscovery_decays():
    entries = [Entry("a", 1, True, "0x1", 1, 1.0, drained="20"), Entry("b", 2, True, "0x2", 2, 1.0, drained="20"),
               Entry("c", 3, True, "0x3", 3, 1.0, drained="7")]
    score_red(entries)
    assert [e.score for e in entries] == [1.0, 0.5, 1.0]


def test_recover_renames_roundtrip():
    canon = mutate("oracle-manipulation", "x", identity=True).source
    t = mutate("oracle-manipulation", "r-42")
    m = recover_renames(canon, t.source)
    assert apply_renames(canon, m) == t.source
