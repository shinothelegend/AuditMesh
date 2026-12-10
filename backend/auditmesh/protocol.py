"""Wire protocol between validator and miners (JSON over hotkey-signed HTTP).

Every request is signed with bittensor's btauth/1 headers (bt.http_auth), so a
miner knows which validator hotkey is calling and a validator knows the reply
came from the miner it queried.

Round flow
  1. POST /task      validator -> miner   TaskRequest  (target is public; red and blue deadlines)
  2. miner commits   sha256(canonical payload) on chain, channel commitment for
                     the mechanism (0 = Red, 1 = Blue), BEFORE the deadline
  3. POST /reveal    validator -> miner   RevealRequest -> RevealResponse (payload)
     The validator recomputes the hash; a payload that does not match the
     earliest on-chain commitment for that mechanism scores zero.
"""
from __future__ import annotations

import hashlib
import json
from typing import Literal, Optional

from pydantic import BaseModel, Field


class PublicTarget(BaseModel):
    id: str
    seedId: str
    name: str
    vulnClass: str
    invariant: str
    source: str
    unitTests: str


class TaskRequest(BaseModel):
    roundId: str
    phase: Literal["red", "blue"]
    target: PublicTarget
    deadline: float                       # unix seconds; commitment must land before this
    referenceExploit: Optional[str] = None  # blue phase only
    attackerInterface: str = (
        "Submit Solidity source defining `contract Attacker` with `constructor(address target) payable` "
        "and `function attack() external`. It is deployed with 10 ether by an EOA, then attack() is called. "
        "No imports, no inline assembly, no cheatcodes: declare any interfaces you need inline."
    )
    patchInterface: str = (
        "Submit a unified diff against Target.sol (the exact source given). The patched contract must keep its "
        "name, compile, pass all unit tests and an honest-user flow, and block every exploit. It may not add "
        ".code, .codehash, tx.origin, gasleft, block.chainid or block.coinbase."
    )


class TaskAck(BaseModel):
    accepted: bool
    note: str = ""


class RevealRequest(BaseModel):
    roundId: str
    phase: Literal["red", "blue"]


class ExploitPayload(BaseModel):
    roundId: str
    targetId: str
    attacker: str = Field(..., description="Solidity source of contract Attacker")


class PatchPayload(BaseModel):
    roundId: str
    targetId: str
    diff: str = Field(..., description="unified diff against Target.sol")


class RevealResponse(BaseModel):
    roundId: str
    phase: Literal["red", "blue"]
    exploit: Optional[ExploitPayload] = None
    patch: Optional[PatchPayload] = None


def canonical(payload: BaseModel) -> bytes:
    return json.dumps(payload.model_dump(), sort_keys=True, separators=(",", ":")).encode()


def payload_hash(payload: BaseModel) -> str:
    return "sha256:0x" + hashlib.sha256(canonical(payload)).hexdigest()


MECH = {"red": 0, "blue": 1}
