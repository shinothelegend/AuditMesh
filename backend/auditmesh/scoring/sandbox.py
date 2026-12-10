"""Run `forge test` on a validator-assembled project, isolated.

Two backends:
  local  -> subprocess with no network (unshare -rn when available), CPU and
            wall-clock caps. Good for dev and for miners' local pre-checks.
  docker -> the pinned sandbox image with --network none, --read-only,
            tmpfs work dir, --cpus 1, --memory 1g, --pids-limit 128, non-root.
            Use this on the validator.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

from ..config import HARNESS_DIR, settings


@dataclass
class TestResult:
    suite: str
    name: str
    passed: bool
    reason: str | None
    gas: int
    logs: list[str] = field(default_factory=list)


@dataclass
class RunResult:
    ok: bool                      # forge ran and produced results
    compile_error: str | None
    timed_out: bool
    tests: list[TestResult]
    raw_stderr: str = ""
    foreign_cheatcalls: list[str] = field(default_factory=list)  # "suite.test: caller"

    def get(self, suite_prefix: str, name_prefix: str = "test") -> list[TestResult]:
        return [t for t in self.tests if t.suite.startswith(suite_prefix) and t.name.startswith(name_prefix)]


class Project:
    """A throwaway forge project: validator harness + files we place."""

    def __init__(self) -> None:
        self.dir = Path(tempfile.mkdtemp(prefix="am-run-"))
        shutil.copy(HARNESS_DIR / "foundry.toml", self.dir / "foundry.toml")
        (self.dir / "lib").mkdir()
        shutil.copytree(HARNESS_DIR / "lib" / "amtest", self.dir / "lib" / "amtest")
        (self.dir / "src").mkdir()
        (self.dir / "test").mkdir()

    def write(self, rel: str, text: str) -> None:
        p = self.dir / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)

    def cleanup(self) -> None:
        shutil.rmtree(self.dir, ignore_errors=True)

    def __enter__(self) -> "Project":
        return self

    def __exit__(self, *exc) -> None:
        if not os.environ.get("AM_KEEP_RUNS"):
            self.cleanup()


def _forge_cmd(extra: list[str]) -> list[str]:
    cmd = [settings.forge_bin, "test", "--offline", "--use", settings.solc_bin, *extra]
    return cmd


def _wrap_local(cmd: list[str]) -> list[str]:
    wrapped = ["prlimit", f"--cpu={settings.run_timeout_s}", "--"] + cmd if shutil.which("prlimit") else cmd
    if shutil.which("unshare") and os.environ.get("AM_NO_UNSHARE") != "1":
        wrapped = ["unshare", "-rn", "--"] + wrapped
    return wrapped


def _wrap_docker(cmd: list[str], workdir: Path) -> list[str]:
    inner = " ".join(["cp -r /in/. /work &&", "cd /work &&", *[c if c != settings.solc_bin else "/usr/local/bin/solc" for c in cmd]])
    # killing the docker CLI on timeout leaves the container running, so the limit is enforced inside it too
    inner = inner.replace(settings.forge_bin, f"timeout -s KILL {settings.run_timeout_s} forge", 1)
    # the project dir is private (0700), so the container must run as its owner to read it
    user = f"{os.getuid()}:{os.getgid()}" if hasattr(os, "getuid") and os.getuid() else "1000:1000"
    return [
        "docker", "run", "--rm", "--network", "none", "--read-only",
        "--tmpfs", "/work:rw,exec,size=256m,mode=1777", "--tmpfs", "/tmp:rw,size=64m",
        "--cpus", "1", "--memory", "1g", "--pids-limit", "128", "--user", user, "-e", "HOME=/tmp",
        "-v", f"{workdir}:/in:ro", settings.sandbox_image, "sh", "-c", inner,
    ]


def run(project: Project, *, match_path: str | None = None, match_test: str | None = None,
        verbosity: int = 0, json_out: bool = True) -> tuple[RunResult, str]:
    extra: list[str] = []
    if json_out:
        extra.append("--json")
    if match_path:
        extra += ["--match-path", match_path]
    if match_test:
        extra += ["--match-test", match_test]
    if verbosity:
        extra.append("-" + "v" * verbosity)
    cmd = _forge_cmd(extra)
    full = _wrap_docker(cmd, project.dir) if settings.sandbox_mode == "docker" else _wrap_local(cmd)
    env = {"PATH": os.environ.get("PATH", ""), "HOME": str(project.dir), "NO_COLOR": "1", "FOUNDRY_DISABLE_NIGHTLY_WARNING": "1"}
    try:
        proc = subprocess.run(full, cwd=project.dir, capture_output=True, text=True,
                              timeout=settings.run_timeout_s, env=env)
    except subprocess.TimeoutExpired:
        return RunResult(False, None, True, []), ""
    out, err = proc.stdout, proc.stderr
    if not json_out:
        return RunResult(proc.returncode in (0, 1), None, False, [], err), out
    res = _parse(out, err)
    if not res.ok and not res.timed_out:
        # --json hides solc diagnostics; rebuild once to surface them.
        bcmd = [settings.forge_bin, "build", "--offline", "--use", settings.solc_bin]
        bfull = _wrap_docker(bcmd, project.dir) if settings.sandbox_mode == "docker" else _wrap_local(bcmd)
        try:
            b = subprocess.run(bfull, cwd=project.dir, capture_output=True, text=True, timeout=settings.run_timeout_s, env=env)
            msg = (b.stdout + b.stderr).strip()
            res.compile_error = msg[-3000:] or res.compile_error
        except subprocess.TimeoutExpired:
            pass
    return res, out


def _parse(out: str, err: str) -> RunResult:
    start = out.find("{")
    if start < 0:
        msg = (err or out).strip()
        return RunResult(False, msg[-4000:] or "forge produced no output", False, [], err)
    try:
        data = json.loads(out[start:])
    except json.JSONDecodeError:
        return RunResult(False, (err or out)[-4000:], False, [], err)
    tests: list[TestResult] = []
    foreign: list[str] = []
    for suite, sres in data.items():
        for tname, tres in (sres.get("test_results") or {}).items():
            foreign += [f"{suite}.{tname}: {c}" for c in _foreign_cheatcalls(tres.get("traces") or [])]
            kind = tres.get("kind") or {}
            gas = 0
            if isinstance(kind, dict):
                unit = kind.get("Unit") or {}
                gas = int(unit.get("gas", 0)) if isinstance(unit, dict) else 0
            tests.append(TestResult(
                suite=suite.split(":")[-1] if ":" in suite else suite,
                name=tname,
                passed=tres.get("status") == "Success",
                reason=tres.get("reason"),
                gas=gas,
                logs=list(tres.get("decoded_logs") or []),
            ))
    return RunResult(True, None, False, tests, err, foreign)


CHEAT = "0x7109709ecfa91a80626ff3989d68f67f5b1dd12d"


def _foreign_cheatcalls(traces: list) -> list[str]:
    """Callers of the cheatcode address other than the test contract itself.

    Foundry lets any contract executing inside a test call cheatcodes, so a
    submitted attacker (or patched target) could fake state with vm.deal or
    vm.store. We reject any run where a non-test address reached the VM.
    """
    bad: list[str] = []
    for item in traces:
        if not (isinstance(item, list) and len(item) == 2):
            continue
        arena = (item[1] or {}).get("arena") or []
        if not arena:
            continue
        test_addr = (arena[0].get("trace") or {}).get("address", "").lower()
        for node in arena:
            tr = node.get("trace") or {}
            if tr.get("address", "").lower() == CHEAT and tr.get("caller", "").lower() != test_addr:
                bad.append(tr.get("caller", "?"))
    return bad
