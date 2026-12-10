"""Miner HTTP service: receives tasks, solves them, commits hashes on chain,
reveals payloads to validators after the deadline."""
from __future__ import annotations

import logging
import threading
import time
from typing import Optional

from fastapi import FastAPI, HTTPException, Request

from ..chain import Chain
from ..protocol import MECH, ExploitPayload, PatchPayload, RevealRequest, RevealResponse, TaskAck, TaskRequest, payload_hash
from ..rounds import commitment_string
from .agent import solve

log = logging.getLogger("auditmesh.miner")


class MinerState:
    def __init__(self, wallet, chain: Chain, strategy: str):
        self.wallet = wallet
        self.chain = chain
        self.strategy = strategy
        self.hotkey = wallet.hotkey.ss58_address
        self.payloads: dict[tuple[str, str], ExploitPayload | PatchPayload] = {}
        self.deadlines: dict[tuple[str, str], float] = {}
        self.validators: set[str] = set()
        self._last_refresh = 0.0
        self.lock = threading.Lock()

    def refresh_validators(self, sender: Optional[str] = None) -> None:
        import bittensor as bt
        # a sender we do not know yet gets a sooner re-check: permits change at each epoch
        max_age = 30 if sender is None or sender in self.validators else 5
        if time.time() - self._last_refresh < max_age:
            return
        st = self.chain.state()
        vals = {n.hotkey for n in st.neurons if n.is_validator}
        if vals:
            bt.http_auth.configure_verifier(self.hotkey, trusted_sender_schemes={v: 1 for v in vals})
        self.validators = vals
        # An empty list is not cached: on a new subnet the validator permit only appears at the next epoch.
        self._last_refresh = time.time() if vals else 0.0

    def work(self, task: TaskRequest) -> None:
        t0 = time.time()
        try:
            result = solve(task, self.strategy)
        except Exception:
            log.exception("solver crashed")
            return
        if not result:
            log.info("no solution for %s/%s", task.roundId, task.phase)
            return
        if task.phase == "red":
            payload = ExploitPayload(roundId=task.roundId, targetId=task.target.id, attacker=result)
        else:
            payload = PatchPayload(roundId=task.roundId, targetId=task.target.id, diff=result)
        if time.time() >= task.deadline:
            log.info("solved %s/%s too late (%.0fs)", task.roundId, task.phase, time.time() - t0)
            return
        h = payload_hash(payload)
        with self.lock:
            self.payloads[(task.roundId, task.phase)] = payload
            self.deadlines[(task.roundId, task.phase)] = task.deadline
        block = self.chain.commit(self.wallet, MECH[task.phase], commitment_string(task.roundId, h))
        log.info("committed %s/%s %s at block %s after %.1fs", task.roundId, task.phase, h[:20], block, time.time() - t0)


def create_app(state: MinerState) -> FastAPI:
    import bittensor as bt
    app = FastAPI(title="AuditMesh miner")

    async def auth(request: Request, path: str) -> bytes:
        body = await request.body()
        state.refresh_validators(request.headers.get(bt.http_auth.HEADER_HOTKEY))
        try:
            caller = bt.http_auth.verify(dict(request.headers), body, method="POST", path=path,
                                         self_hotkey_ss58=state.hotkey)
        except bt.http_auth.AuthError as e:
            raise HTTPException(401, f"auth: {type(e).__name__}")
        if caller.hotkey_ss58 not in state.validators:
            raise HTTPException(403, "not a validator")
        return body

    @app.get("/health")
    def health():
        return {"ok": True, "hotkey": state.hotkey, "strategy": state.strategy}

    @app.post("/task")
    async def task(request: Request) -> TaskAck:
        body = await auth(request, "/task")
        req = TaskRequest.model_validate_json(body)
        threading.Thread(target=state.work, args=(req,), daemon=True).start()
        return TaskAck(accepted=True, note=f"working on {req.roundId}/{req.phase}")

    @app.post("/reveal")
    async def reveal(request: Request) -> RevealResponse:
        body = await auth(request, "/reveal")
        req = RevealRequest.model_validate_json(body)
        with state.lock:
            p = state.payloads.get((req.roundId, req.phase))
            deadline = state.deadlines.get((req.roundId, req.phase), 0.0)
        if p is None:
            raise HTTPException(404, "nothing for this round")
        # Revealing early would let a rival with a validator permit copy the answer. 2s allows for clock skew.
        if time.time() < deadline - 2:
            raise HTTPException(425, "deadline not reached")
        return RevealResponse(roundId=req.roundId, phase=req.phase,
                              exploit=p if req.phase == "red" else None, patch=p if req.phase == "blue" else None)

    return app
