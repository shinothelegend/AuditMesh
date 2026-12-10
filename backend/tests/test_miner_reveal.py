"""A miner must not hand out its answer before the commit deadline."""
import time

from fastapi.testclient import TestClient

from auditmesh.miner import server


def test_reveal_is_refused_until_the_deadline(monkeypatch):
    class Wallet:
        class hotkey:
            ss58_address = "hk-miner"

    state = server.MinerState(Wallet(), chain=None, strategy="reference")
    state.validators = {"hk-val"}
    monkeypatch.setattr(state, "refresh_validators", lambda *_: None)

    class Caller:
        hotkey_ss58 = "hk-val"

    import bittensor as bt
    monkeypatch.setattr(bt.http_auth, "verify", lambda *a, **k: Caller())
    key = ("r-000000", "red")
    state.payloads[key] = server.ExploitPayload(roundId="r-000000", targetId="t", attacker="contract Attacker {}")
    client = TestClient(server.create_app(state))
    body = {"roundId": "r-000000", "phase": "red"}

    state.deadlines[key] = time.time() + 60
    assert client.post("/reveal", json=body).status_code == 425
    state.deadlines[key] = time.time() - 1
    assert client.post("/reveal", json=body).status_code == 200
