"""Static checks and normalised AST hashing via solc --standard-json."""
from __future__ import annotations

import difflib
import hashlib
import json
import re
import subprocess
from dataclasses import dataclass

from ..config import settings

CHEATCODE_ADDR = "7109709ecfa91a80626ff3989d68f67f5b1dd12d"
BANNED_IDENTIFIERS = {"vm", "hevm", "Vm", "Test", "console", "console2"}
# Fields dropped when hashing so renames, literal tweaks and formatting do not change the hash.
_DROP = {"id", "src", "name", "nameLocation", "value", "hexValue", "documentation", "typeDescriptions",
         "referencedDeclaration", "scope", "overloadedDeclarations", "canonicalName", "absolutePath",
         "exportedSymbols", "license", "literals", "functionSelector", "baseFunctions", "contractDependencies",
         "linearizedBaseContracts", "usedErrors", "usedEvents", "internalFunctionIDs", "nodes_order",
         "memberLocation", "nameLocations", "typeName_name", "eventSelector", "errorSelector", "subdenomination",
         "argumentTypes", "memberName"}


@dataclass
class AstReport:
    ok: bool
    reason: str | None
    ast: dict | None
    ast_hash: str | None


def compile_ast(source: str, filename: str = "Sub.sol") -> tuple[dict | None, str | None]:
    req = {
        "language": "Solidity",
        "sources": {filename: {"content": source}},
        "settings": {"outputSelection": {"*": {"": ["ast"]}}},
    }
    try:
        proc = subprocess.run([settings.solc_bin, "--standard-json"], input=json.dumps(req),
                              capture_output=True, text=True, timeout=30)
    except subprocess.TimeoutExpired:
        return None, "solc timeout"
    try:
        out = json.loads(proc.stdout)
    except json.JSONDecodeError:
        return None, "solc failed: " + proc.stderr[-500:]
    errs = [e for e in out.get("errors", []) if e.get("severity") == "error"]
    if errs:
        return None, errs[0].get("formattedMessage", errs[0].get("message", "compile error"))[:1500]
    return out["sources"][filename]["ast"], None


def _walk(node):
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from _walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from _walk(v)


def _normalise(node):
    if isinstance(node, dict):
        return {k: _normalise(v) for k, v in sorted(node.items()) if k not in _DROP}
    if isinstance(node, list):
        return [_normalise(v) for v in node]
    return node


def ast_hash(ast: dict) -> str:
    blob = json.dumps(_normalise(ast), sort_keys=True, separators=(",", ":"))
    return "0x" + hashlib.sha256(blob.encode()).hexdigest()


def node_sequence(ast: dict, *, with_names: bool = True) -> list[str]:
    seq = []
    for n in _walk(ast):
        if "nodeType" in n:
            tag = n["nodeType"]
            if with_names and isinstance(n.get("name"), str):
                tag += ":" + n["name"]
            if "operator" in n:
                tag += ":" + str(n["operator"])
            if n["nodeType"] == "Literal":
                tag += ":" + str(n.get("value"))
            seq.append(tag)
    return seq


def changed_nodes(a: dict, b: dict) -> int:
    sa, sb = node_sequence(a), node_sequence(b)
    sm = difflib.SequenceMatcher(a=sa, b=sb, autojunk=False)
    return sum(max(i2 - i1, j2 - j1) for op, i1, i2, j1, j2 in sm.get_opcodes() if op != "equal")


def check_attacker(source: str) -> AstReport:
    """Red submissions: a self-contained attacker that cannot touch cheatcodes."""
    if len(source.encode()) > settings.max_source_bytes:
        return AstReport(False, "source too large", None, None)
    low = source.lower()
    if CHEATCODE_ADDR in low or "hevm" in low or "cheat code" in low:
        return AstReport(False, "references the cheatcode address", None, None)
    ast, err = compile_ast(source)
    if err:
        return AstReport(False, "compile error: " + err, None, None)
    names = set()
    for n in _walk(ast):
        t = n.get("nodeType")
        if t == "ImportDirective":
            return AstReport(False, "imports are not allowed; declare interfaces inline", ast, None)
        if t == "InlineAssembly":
            return AstReport(False, "inline assembly is not allowed", ast, None)
        if t in ("Identifier", "UserDefinedTypeName", "IdentifierPath") and n.get("name") in BANNED_IDENTIFIERS:
            return AstReport(False, f"uses banned identifier '{n.get('name')}'", ast, None)
        if t == "ContractDefinition":
            names.add((n.get("name"), n.get("contractKind")))
    if ("Attacker", "contract") not in names:
        return AstReport(False, "must define `contract Attacker`", ast, None)
    return AstReport(True, None, ast, ast_hash(ast))


def check_patched(original: str, patched: str, contract_name: str) -> tuple[AstReport, int | None]:
    """Blue submissions: patched target must compile, keep its name, add no imports/assembly."""
    if len(patched.encode()) > settings.max_source_bytes * 2:
        return AstReport(False, "patched source too large", None, None), None
    if CHEATCODE_ADDR in patched.lower():
        return AstReport(False, "references the cheatcode address", None, None), None
    ast, err = compile_ast(patched, "Target.sol")
    if err:
        return AstReport(False, "compile error: " + err, None, None), None
    has_contract = False
    for n in _walk(ast):
        t = n.get("nodeType")
        if t == "ImportDirective":
            return AstReport(False, "patch may not add imports", ast, None), None
        if t == "InlineAssembly":
            return AstReport(False, "patch may not add inline assembly", ast, None), None
        if t == "ContractDefinition" and n.get("name") == contract_name:
            has_contract = True
    if not has_contract:
        return AstReport(False, f"patched source must still define {contract_name}", ast, None), None
    orig_ast, oerr = compile_ast(original, "Target.sol")
    delta = changed_nodes(orig_ast, ast) if orig_ast else None
    return AstReport(True, None, ast, ast_hash(ast)), delta


def sha256_hex(text: str) -> str:
    return "0x" + hashlib.sha256(text.encode()).hexdigest()


_DIFF_HDR = re.compile(r"^(---|\+\+\+) .*$", re.M)
