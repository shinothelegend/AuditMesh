"""Commitment / reveal flow through the real round runner, mock chain, no HTTP."""
import os
import tempfile

from auditmesh.chain import MockChain
from auditmesh.miner.agent import solve
from auditmesh.protocol import MECH, ExploitPayload, PatchPayload, TaskRequest, payload_hash
from auditmesh.rounds import RoundRunner, commitment_string
from auditmesh.store import Store


class FakeWallet:
    def __init__(self, hk):
        class H:
            ss58_address = hk
        self.hotkey = H()


class FakeMiner:
    def __init__(self, chain, hk, strategy, *, tamper=False, late=False):
        self.chain, self.hk, self.strategy, self.tamper, self.late = chain, hk, strategy, tamper, late
        self.payloads = {}

    def handle(self, path, body):
        if path == "/task":
            req = TaskRequest.model_validate(body)
            res = solve(req, self.strategy)
            P = ExploitPayload if req.phase == "red" else PatchPayload
            kw = {"attacker": res} if req.phase == "red" else {"diff": res}
            p = P(roundId=req.roundId, targetId=req.target.id, **kw)
            self.payloads[(req.roundId, req.phase)] = p
            if not self.late:
                self.chain.commit(FakeWallet(self.hk), MECH[req.phase], commitment_string(req.roundId, payload_hash(p)))
            return 200, {"accepted": True}
        p = self.payloads.get((body["roundId"], body["phase"]))
        if self.late:
            self.chain._commit_after = True
            self.chain.commit(FakeWallet(self.hk), MECH[body["phase"]], commitment_string(body["roundId"], payload_hash(p)))
        if self.tamper and body["phase"] == "red":
            p = p.model_copy(update={"attacker": p.attacker + "\n// changed after commit\n"})
        key = "exploit" if body["phase"] == "red" else "patch"
        return 200, {"roundId": body["roundId"], "phase": body["phase"], key: p.model_dump()}


def test_round_commit_reveal_and_scoring(monkeypatch):
    d = tempfile.mkdtemp()
    chain = MockChain(path=os.path.join(d, "chain.db"), block_time=0.2)
    store = Store(os.path.join(d, "t.db"))
    miners = {
        "hk-honest": FakeMiner(chain, "hk-honest", "reference"),
        "hk-cheat": FakeMiner(chain, "hk-cheat", "cheater"),
        # tampers with its red reveal; its blue patch must not be the honest one, or same-block AST dedup
        # (tie broken by reveal arrival time) would make the honest score depend on thread timing
        "hk-tamper": FakeMiner(chain, "hk-tamper", "cheater", tamper=True),
    }
    for i, hk in enumerate(miners):
        chain.register(hk, "ck", f"m{i}:1")
    chain.register("hk-val", "ck", None, is_validator=True, stake=1000)
    by_axon = {f"m{i}:1": m for i, m in enumerate(miners.values())}

    def post(wallet, axon, path, payload, receiver, timeout=0):
        return by_axon[axon].handle(path, payload)

    runner = RoundRunner(FakeWallet("hk-val"), chain, store, post=post, red_seconds=2, blue_seconds=2, poll_s=0.5)
    out = runner.run(0, "vault-reentrancy")
    red = {e.uid: e.score for e in out["red"]}
    blue = {e.uid: e.score for e in out["blue"]}
    assert red.get(0) == 1.0 and blue.get(0) == 1.0          # honest
    assert red.get(1, 0) == 0.0 and blue.get(1, 0) == 0.0    # cheater
    assert 2 not in red                                      # tampered reveal never scored
    assert out["weights"][0][0] == 1.0
    subs = store.submissions("r-000000")
    assert all(s["mechanism"] in (0, 1) for s in subs)
    assert store.round("r-000000")["phase"] == "closed"
