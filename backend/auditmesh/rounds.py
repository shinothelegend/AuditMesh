"""One AuditMesh round, run by the validator.

publish target -> Red phase (mech 0) -> collect + verify reveals -> Blue phase
(mech 1, Red scoring runs in parallel) -> collect + verify -> Blue scoring ->
round scores -> EMA -> set_weights(mechid=0) and set_weights(mechid=1) ->
reveal everything to telemetry.

Nothing a miner submitted is published until the round is closed; while the
round is open the API only shows commitment hashes and blocks.
"""
from __future__ import annotations

import logging
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Callable, Optional

from .chain import Chain, ChainState
from .config import settings
from .protocol import (MECH, ExploitPayload, PatchPayload, PublicTarget, RevealRequest, RevealResponse,
                       TaskRequest, payload_hash)
from .scoring import engine
from .scoring.round_scores import Entry, normalise, score_blue, score_red, update_ema
from .store import Store
from .tasks.catalog import Target, list_seeds, mutate

log = logging.getLogger("auditmesh.round")

COMMIT_PREFIX = "am1"


def commitment_string(round_id: str, h: str) -> str:
    return f"{COMMIT_PREFIX}:{round_id}:{h}"


def parse_commitment(data: str) -> tuple[Optional[str], Optional[str]]:
    parts = (data or "").split(":", 2)
    if len(parts) == 3 and parts[0] == COMMIT_PREFIX:
        return parts[1], parts[2]
    return None, None


def _network_label(network: str) -> str:
    """Metagraph.network in the telemetry contract is one of mock | local | test | finney."""
    n = (network or "").lower()
    if n.endswith("mock"):
        return "mock"
    if n in ("test", "finney"):
        return n
    if "test.finney" in n:
        return "test"
    if "entrypoint-finney" in n or n.endswith("finney.opentensor.ai:443"):
        return "finney"
    return "local"


@dataclass
class Miner:
    uid: int
    hotkey: str
    axon: str


@dataclass
class Collected:
    miner: Miner
    phase: str
    payload: ExploitPayload | PatchPayload
    hash: str
    commit_block: int
    received_at: float


class RoundRunner:
    def __init__(self, wallet, chain: Chain, store: Store, *, post: Callable | None = None,
                 red_seconds: int | None = None, blue_seconds: int | None = None, poll_s: float = 2.0):
        from .net import signed_post
        self.wallet = wallet
        self.chain = chain
        self.store = store
        self.post = post or signed_post
        self.red_seconds = red_seconds or settings.red_seconds
        self.blue_seconds = blue_seconds or settings.blue_seconds
        self.poll_s = poll_s
        self.hotkey = wallet.hotkey.ss58_address if hasattr(wallet, "hotkey") else str(wallet)

    # ------------------------------------------------------------------ helpers
    def miners(self, st: ChainState) -> list[Miner]:
        return [Miner(n.uid, n.hotkey, n.axon) for n in st.neurons
                if n.axon and n.hotkey != self.hotkey and not n.is_validator]

    def _round_doc(self, rid: str, target: Target, phase: str, started: float, red_dl: float, blue_dl: float,
                   start_block: int, closed: Optional[float] = None, winners=(None, None)) -> dict:
        return {
            "id": rid, "contractId": target.id, "phase": phase, "startedAt": started,
            "redDeadline": red_dl, "blueDeadline": blue_dl, "closedAt": closed,
            "startBlock": start_block, "currentBlock": self.chain.block(),
            "commitmentCount": len(self.store.commitments(rid)),
            "winnerRed": winners[0], "winnerBlue": winners[1],
        }

    def _contract_doc(self, target: Target, status: str, added: float) -> dict:
        return {"id": target.id, "seedId": target.seed_id, "name": target.name, "vulnClass": target.vuln_class,
                "invariant": target.invariant, "source": target.source, "status": status, "addedAt": added}

    def _broadcast(self, miners: list[Miner], req: TaskRequest) -> None:
        def one(m: Miner):
            try:
                code, _ = self.post(self.wallet, m.axon, "/task", req.model_dump(), m.hotkey, timeout=10)
                if code >= 300:
                    log.info("uid %s rejected task: %s", m.uid, code)
            except Exception as e:  # unreachable miner just scores zero
                log.info("uid %s unreachable: %s", m.uid, e)
        with ThreadPoolExecutor(max_workers=16) as ex:
            list(ex.map(one, miners))

    def _poll_commitments(self, rid: str, miners: list[Miner], phase: str, until: float, on_tick) -> None:
        mech = MECH[phase]
        while time.time() < until:
            for m in miners:
                c = self.chain.get_commitment(m.hotkey, mech)
                if not c:
                    continue
                r, h = parse_commitment(c.data)
                if r == rid and h:
                    self.store.put_commitment(rid, {"roundId": rid, "uid": m.uid, "hotkey": m.hotkey, "mechanism": mech, "hash": h,
                                                    "block": c.block, "at": time.time()})
            on_tick()
            time.sleep(min(self.poll_s, max(0.0, until - time.time())))

    def _collect(self, rid: str, miners: list[Miner], phase: str, deadline_block: int) -> list[Collected]:
        mech = MECH[phase]
        out: list[Collected] = []

        def one(m: Miner) -> Optional[Collected]:
            c = self.chain.get_commitment(m.hotkey, mech)
            if not c:
                return None
            r, h = parse_commitment(c.data)
            if r != rid or not h or c.block > deadline_block:
                log.info("uid %s: no valid commitment for %s/%s (block %s > %s?)", m.uid, rid, phase, c.block, deadline_block)
                return None
            try:
                code, body = self.post(self.wallet, m.axon, "/reveal", RevealRequest(roundId=rid, phase=phase).model_dump(),
                                       m.hotkey, timeout=20)
                if code != 200:
                    return None
                resp = RevealResponse.model_validate(body)
            except Exception as e:
                log.info("uid %s reveal failed: %s", m.uid, e)
                return None
            payload = resp.exploit if phase == "red" else resp.patch
            if payload is None or payload.roundId != rid:
                return None
            if payload_hash(payload) != h:
                log.info("uid %s: reveal does not match commitment", m.uid)
                return None
            return Collected(m, phase, payload, h, c.block, time.time())

        with ThreadPoolExecutor(max_workers=16) as ex:
            for res in ex.map(one, miners):
                if res:
                    out.append(res)
        return out

    # -------------------------------------------------------------------- round
    def run(self, round_no: int, seed_id: Optional[str] = None) -> dict:
        seeds = list_seeds()
        seed = seed_id or seeds[round_no % len(seeds)]
        rid = f"r-{round_no:06d}"
        target = mutate(seed, rid)
        started = time.time()
        red_dl = started + self.red_seconds
        blue_dl = red_dl + self.blue_seconds
        start_block = self.chain.block()
        st = self.chain.state()
        miners = self.miners(st)
        log.info("round %s: %s (%s) with %d miners", rid, target.name, seed, len(miners))

        self.store.put_private(rid, "target", target.__dict__)
        self.store.put_contract(self._contract_doc(target, "active", started))
        put = lambda phase, **kw: self.store.put_round(
            self._round_doc(rid, target, phase, started, red_dl, blue_dl, start_block, **kw))
        put("red")
        baseline_gas = engine.baseline(target)

        pub = PublicTarget(**target.public())
        self._broadcast(miners, TaskRequest(roundId=rid, phase="red", target=pub, deadline=red_dl))
        self._poll_commitments(rid, miners, "red", red_dl, lambda: put("red"))
        red_block = self.chain.block()
        red_in = self._collect(rid, miners, "red", red_block)

        put("blue")
        self._broadcast(miners, TaskRequest(roundId=rid, phase="blue", target=pub, deadline=blue_dl,
                                            referenceExploit=target.ref_exploit))
        with ThreadPoolExecutor(max_workers=1) as ex:
            red_future = ex.submit(lambda: [(c, engine.score_exploit(target, c.payload.attacker)) for c in red_in])
            self._poll_commitments(rid, miners, "blue", blue_dl, lambda: put("blue"))
            blue_block = self.chain.block()
            blue_in = self._collect(rid, miners, "blue", blue_block)
            put("scoring")
            red_scored = red_future.result()

        valid_red = [c.payload.attacker for c, r in red_scored if r.passed]
        exploits = [target.ref_exploit] + valid_red + target.variants
        blue_scored = [(c, engine.score_patch(target, c.payload.diff, exploits, baseline_gas=baseline_gas))
                       for c in blue_in]

        # ---- round scores
        red_entries = [Entry(f"{rid}-m0-u{c.miner.uid}", c.miner.uid, r.passed, r.ast_hash, c.commit_block, c.received_at,
                             drained=r.drained_wei) for c, r in red_scored]
        blue_entries = [Entry(f"{rid}-m1-u{c.miner.uid}", c.miner.uid, r.passed, r.ast_hash, c.commit_block, c.received_at,
                              changed_nodes=r.changed_nodes, gas_delta=r.gas_delta) for c, r in blue_scored]
        score_red(red_entries)
        score_blue(blue_entries)

        subs: list[dict] = []
        for (c, r), e in zip(red_scored, red_entries):
            subs.append(self._sub_doc(rid, c, e, code=c.payload.attacker, passed=r.passed, reject=r.reject_reason,
                                      tests=(int(r.passed), 1), gas=r.gas_used, drained=r.drained_wei, trace=r.trace))
        for (c, r), e in zip(blue_scored, blue_entries):
            subs.append(self._sub_doc(rid, c, e, code=c.payload.diff, passed=r.passed, reject=r.reject_reason,
                                      tests=(r.tests_passed, r.tests_total), gas=r.gas_used, trace=r.trace,
                                      blocked=(r.exploits_blocked, r.exploits_total), changed=r.changed_nodes,
                                      gas_delta=r.gas_delta))

        # ---- EMA + weights per mechanism
        round_scores = {0: {e.uid: e.score for e in red_entries}, 1: {e.uid: e.score for e in blue_entries}}
        weights = self.update_weights(st, round_scores)

        win_red = max(red_entries, key=lambda e: e.score).uid if any(e.score > 0 for e in red_entries) else None
        win_blue = max(blue_entries, key=lambda e: e.score).uid if any(e.score > 0 for e in blue_entries) else None
        status = "patched" if win_blue is not None else ("exploited" if win_red is not None else "unbroken")
        self.store.put_contract(self._contract_doc(target, status, started))
        # stored before the round reads as closed, so the API never serves a closed round with no submissions;
        # the second call emits the events, which the stream only forwards once the round is closed
        self.store.put_submissions(subs, emit=False)
        put("closed", closed=time.time(), winners=(win_red, win_blue))
        self.store.put_submissions(subs, emit=True)
        self.publish_metagraph()
        log.info("round %s closed: red winner %s, blue winner %s, weights %s", rid, win_red, win_blue, weights)
        return {"roundId": rid, "red": red_entries, "blue": blue_entries, "weights": weights}

    def _sub_doc(self, rid, c: Collected, e: Entry, *, code, passed, reject, tests, gas, trace, drained=None,
                 blocked=(None, None), changed=None, gas_delta=None) -> dict:
        return {
            "id": e.id, "roundId": rid, "uid": c.miner.uid, "hotkey": c.miner.hotkey, "mechanism": MECH[c.phase],
            "hash": c.hash, "astHash": e.ast_hash or "", "duplicateOf": e.duplicate_of, "passed": passed,
            "rejectReason": reject, "testsPassed": tests[0], "testsTotal": tests[1],
            "exploitsBlocked": blocked[0], "exploitsTotal": blocked[1], "changedNodes": changed,
            "gasUsed": gas, "gasDelta": gas_delta, "drainedWei": drained, "score": round(e.score, 6),
            "code": code, "trace": trace, "submittedAt": c.received_at,
        }

    def update_weights(self, st: ChainState, round_scores: dict[int, dict[int, float]]) -> dict[int, dict]:
        ema = self.store.get_ema()
        miners = {n.uid: n.hotkey for n in st.neurons if not n.is_validator and n.hotkey != self.hotkey}
        out = {}
        for mech in (0, 1):
            vals: dict[int, float] = {}
            for uid, hk in miners.items():
                old_hk, old = ema.get((uid, mech), (hk, 0.0))
                if old_hk != hk:  # uid was re-registered to a new hotkey
                    old = 0.0
                new = update_ema(old, round_scores[mech].get(uid, 0.0), settings.ema_alpha)
                self.store.set_ema(uid, mech, hk, new)
                vals[uid] = new
            uids, ws = normalise(vals)
            out[mech] = dict(zip(uids, ws))
            if uids and sum(ws) > 0:
                try:
                    self.chain.set_weights(self.wallet, mech, uids, ws)
                except Exception as e:  # rate limits etc.; retried next round
                    log.warning("set_weights mech %s failed: %s", mech, e)
        return out

    def publish_metagraph(self) -> dict:
        st = self.chain.state()
        ema = self.store.get_ema()
        doc = {
            "netuid": st.netuid, "network": _network_label(st.network), "block": st.block,
            "tempo": st.tempo, "mechanismCount": st.mechanism_count, "split": st.split,
            "neurons": [{
                "uid": n.uid, "hotkey": n.hotkey, "coldkey": n.coldkey, "stake": f"{n.stake:.4f}",
                "isValidator": n.is_validator, "incentive": [round(x, 6) for x in n.incentive],
                "emission": [f"{x:.6f}" for x in n.emission], "trust": round(n.trust, 6),
                "ema": [round(ema.get((n.uid, 0), ("", 0.0))[1], 6), round(ema.get((n.uid, 1), ("", 0.0))[1], 6)],
            } for n in st.neurons],
        }
        self.store.put_metagraph(doc)
        return doc
