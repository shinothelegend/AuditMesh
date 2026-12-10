"""AuditMesh telemetry API (contract: docs/telemetry-api.md, v1.1).

  uvicorn api.server:app --port 8000
  AM_DB=path/to/auditmesh.db  (same file the validator writes)

Read-only, CORS open. Submissions are only served for closed rounds.
"""
from __future__ import annotations

import asyncio
import json
import os
import time

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sse_starlette.sse import EventSourceResponse

from auditmesh.config import settings, validate
from auditmesh.store import Store

validate("api")
app = FastAPI(title="AuditMesh telemetry", version="1")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET"], allow_headers=["*"])
store = Store(settings.db_path)


def _404(what: str):
    raise HTTPException(404, {"error": f"{what} not found"})


@app.get("/api/health")
def health():
    m = store.metagraph() or {}
    return {"ok": True, "version": "1", "network": m.get("network", "local"), "netuid": m.get("netuid", settings.netuid)}


@app.get("/api/rounds/current")
def current_round():
    return store.current_round() or _404("round")


@app.get("/api/rounds")
def rounds(limit: int = 20):
    return store.rounds(max(1, min(limit, 200)))


@app.get("/api/rounds/{rid}")
def round_(rid: str):
    return store.round(rid) or _404("round")


@app.get("/api/rounds/{rid}/commitments")
def commitments(rid: str):
    if not store.round(rid):
        _404("round")
    return store.commitments(rid)


@app.get("/api/rounds/{rid}/submissions")
def submissions(rid: str):
    r = store.round(rid) or _404("round")
    if r["phase"] != "closed":
        return JSONResponse({"error": "round not closed"}, status_code=403)
    return store.submissions(rid)


@app.get("/api/rounds/{rid}/export")
def export(rid: str):
    r = store.round(rid) or _404("round")
    if r["phase"] != "closed":
        return JSONResponse({"error": "round not closed"}, status_code=403)
    return {"round": r, "contract": store.contract(r["contractId"]), "commitments": store.commitments(rid),
            "submissions": store.submissions(rid), "metagraph": store.metagraph()}


@app.get("/api/contracts")
def contracts():
    return store.contracts()


@app.get("/api/contracts/{cid:path}")
def contract(cid: str):
    return store.contract(cid) or _404("contract")


@app.get("/api/metagraph")
def metagraph():
    return store.metagraph() or _404("metagraph")


def _closed(rid: str) -> bool:
    r = store.round(rid)
    return bool(r and r["phase"] == "closed")


@app.get("/api/stream")
async def stream(request: Request):
    async def gen():
        # snapshots on connect
        r = store.current_round()
        if r:
            yield {"event": "round", "data": json.dumps(r)}
            c = store.contract(r["contractId"])
            if c:
                yield {"event": "contract", "data": json.dumps(c)}
        m = store.metagraph()
        if m:
            yield {"event": "metagraph", "data": json.dumps(m)}
        last = store.last_event_id()
        last_ping = time.time()
        last_round_emit = 0.0
        last_phase = (r["id"], r["phase"]) if r else None
        while True:
            if await request.is_disconnected():
                break
            for eid, typ, doc in store.events_after(last):
                last = eid
                if typ == "round":
                    # throttle round ticks to 1/s, but never drop a new round or a phase change
                    key = (doc.get("id"), doc.get("phase"))
                    if time.time() - last_round_emit < 1.0 and key == last_phase:
                        continue
                    last_round_emit, last_phase = time.time(), key
                if typ in ("submission", "trace"):
                    rid = doc.get("roundId") or doc.get("submissionId", "").split("-m")[0]
                    if not _closed(rid):
                        continue
                yield {"event": typ, "id": str(eid), "data": json.dumps(doc)}
            if time.time() - last_ping > 15:
                last_ping = time.time()
                yield {"event": "ping", "data": json.dumps({"at": time.time()})}
            await asyncio.sleep(0.5)

    return EventSourceResponse(gen())
