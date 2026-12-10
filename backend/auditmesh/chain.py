"""Chain adapters.

MockChain      SQLite-backed stand-in for subtensor: blocks advance with wall
               time, hotkeys register, channel commitments and per-mechanism
               weights are stored, and incentive/emission are derived from the
               validator's weights with the 60/40 split. Lets the whole subnet
               (validator, miners, API, frontend) run with no chain at all.
BittensorChain Thin wrapper over the bittensor SDK (intent style:
               SetChannelCommitment, SetWeights, reads). Works against a local
               subtensor, testnet or mainnet.

Both expose the same methods, used by the validator, miners and API.
"""
from __future__ import annotations

import ipaddress
import json
import logging
import sqlite3
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional, Protocol

from .config import DATA_DIR, settings

log = logging.getLogger("auditmesh.chain")


@dataclass
class NeuronInfo:
    uid: int
    hotkey: str
    coldkey: str
    stake: float
    is_validator: bool
    axon: Optional[str]
    incentive: list[float] = field(default_factory=lambda: [0.0, 0.0])
    emission: list[float] = field(default_factory=lambda: [0.0, 0.0])
    trust: float = 0.0


@dataclass
class ChainCommitment:
    data: str
    block: int


@dataclass
class ChainState:
    netuid: int
    network: str
    block: int
    tempo: int
    mechanism_count: int
    split: list[int]
    neurons: list[NeuronInfo]


class Chain(Protocol):
    def block(self) -> int: ...
    def commit(self, wallet, mechid: int, data: str) -> int: ...
    def get_commitment(self, hotkey: str, mechid: int) -> Optional[ChainCommitment]: ...
    def set_weights(self, wallet, mechid: int, uids: list[int], weights: list[float]) -> None: ...
    def state(self) -> ChainState: ...


# --------------------------------------------------------------------------- mock

_SCHEMA = """
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS neurons(uid INTEGER PRIMARY KEY, hotkey TEXT UNIQUE, coldkey TEXT,
    stake REAL, is_validator INTEGER, axon TEXT);
CREATE TABLE IF NOT EXISTS commitments(hotkey TEXT, mechid INTEGER, data TEXT, block INTEGER,
    PRIMARY KEY(hotkey, mechid));
CREATE TABLE IF NOT EXISTS weights(validator TEXT, mechid INTEGER, uids TEXT, weights TEXT, block INTEGER,
    PRIMARY KEY(validator, mechid));
"""


class MockChain:
    def __init__(self, path: str | None = None, block_time: float | None = None, netuid: int | None = None):
        import os
        self.path = path or os.path.expanduser(os.environ.get("AM_MOCK_CHAIN", "").strip() or str(DATA_DIR / "mockchain.db"))
        Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self.block_time = block_time or float(os.environ.get("AM_MOCK_BLOCK_TIME", "1.0"))
        self.netuid = netuid if netuid is not None else settings.netuid
        self.tempo = int(os.environ.get("AM_MOCK_TEMPO", "360"))
        self._lock = threading.Lock()
        with self._db() as db:
            db.executescript(_SCHEMA)
            if not db.execute("SELECT v FROM meta WHERE k='genesis'").fetchone():
                db.execute("INSERT INTO meta VALUES('genesis', ?)", (str(time.time()),))

    def _db(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        # Several processes open a fresh file at once on start-up; switching to WAL can fail with
        # "database is locked" without waiting for the busy timeout, so retry it.
        for attempt in range(50):
            try:
                db.execute("PRAGMA journal_mode=WAL")
                break
            except sqlite3.OperationalError:
                if attempt == 49:
                    raise
                time.sleep(0.1)
        return db

    def block(self) -> int:
        with self._db() as db:
            g = float(db.execute("SELECT v FROM meta WHERE k='genesis'").fetchone()[0])
        return int((time.time() - g) / self.block_time)

    # registration (btcli register equivalent)
    def register(self, hotkey: str, coldkey: str, axon: Optional[str], *, is_validator: bool = False,
                 stake: float = 0.0) -> int:
        with self._lock, self._db() as db:
            db.execute("BEGIN IMMEDIATE")  # serialise uid assignment across processes
            try:
                row = db.execute("SELECT uid FROM neurons WHERE hotkey=?", (hotkey,)).fetchone()
                if row:
                    db.execute("UPDATE neurons SET axon=?, coldkey=?, is_validator=?, stake=? WHERE uid=?",
                               (axon, coldkey, int(is_validator), stake, row[0]))
                    uid = row[0]
                else:
                    uid = db.execute("SELECT COALESCE(MAX(uid)+1, 0) FROM neurons").fetchone()[0]
                    db.execute("INSERT INTO neurons VALUES(?,?,?,?,?,?)",
                               (uid, hotkey, coldkey, stake, int(is_validator), axon))
                db.execute("COMMIT")
            except Exception:
                db.execute("ROLLBACK")
                raise
            return uid

    def commit(self, wallet, mechid: int, data: str) -> int:
        hk = _hotkey(wallet)
        b = self.block()
        with self._db() as db:
            db.execute("INSERT OR REPLACE INTO commitments VALUES(?,?,?,?)", (hk, mechid, data, b))
        return b

    def get_commitment(self, hotkey: str, mechid: int) -> Optional[ChainCommitment]:
        with self._db() as db:
            row = db.execute("SELECT data, block FROM commitments WHERE hotkey=? AND mechid=?", (hotkey, mechid)).fetchone()
        return ChainCommitment(row[0], row[1]) if row else None

    def set_weights(self, wallet, mechid: int, uids: list[int], weights: list[float]) -> None:
        with self._db() as db:
            db.execute("INSERT OR REPLACE INTO weights VALUES(?,?,?,?,?)",
                       (_hotkey(wallet), mechid, json.dumps(uids), json.dumps(weights), self.block()))

    def state(self) -> ChainState:
        with self._db() as db:
            rows = db.execute("SELECT uid, hotkey, coldkey, stake, is_validator, axon FROM neurons ORDER BY uid").fetchall()
            wrows = db.execute("SELECT validator, mechid, uids, weights FROM weights").fetchall()
        neurons = [NeuronInfo(r[0], r[1], r[2], r[3], bool(r[4]), r[5]) for r in rows]
        by_hk = {n.hotkey: n for n in neurons}
        total_split = sum(settings.split)
        # Stake-weighted consensus of validator weights per mechanism (a stand-in for Yuma).
        for mech in (0, 1):
            agg: dict[int, float] = {}
            stake_sum = 0.0
            for vhk, m, uids, ws in wrows:
                if m != mech or vhk not in by_hk:
                    continue
                st = max(by_hk[vhk].stake, 1.0)
                stake_sum += st
                for u, w in zip(json.loads(uids), json.loads(ws)):
                    agg[u] = agg.get(u, 0.0) + st * w
            tot = sum(agg.values())
            for n in neurons:
                inc = (agg.get(n.uid, 0.0) / tot) if tot else 0.0
                n.incentive[mech] = inc
                # miners get 41% of subnet emission per tempo; 1 alpha/block emission for the mock
                n.emission[mech] = inc * 0.41 * self.tempo * settings.split[mech] / total_split
                n.trust = max(n.trust, 1.0 if inc > 0 else 0.0)
        return ChainState(self.netuid, "local-mock", self.block(), self.tempo, 2, list(settings.split), neurons)


def _hotkey(wallet) -> str:
    if isinstance(wallet, str):
        return wallet
    return wallet.hotkey.ss58_address


# ---------------------------------------------------------------------- bittensor

class BittensorChain:
    """Real chain via the bittensor SDK (pinned in pyproject). network: local | test | finney | ws://..."""

    def __init__(self, network: str | None = None, netuid: int | None = None):
        import bittensor as bt
        self.bt = bt
        self.network = network or settings.network
        self.netuid = netuid if netuid is not None else settings.netuid
        self.sub = bt.SyncClient(self.network)

    def block(self) -> int:
        return int(self.sub.block)  # a property on SyncClient

    def commit(self, wallet, mechid: int, data: str) -> int:
        self.sub.execute(self.bt.SetChannelCommitment(netuid=self.netuid, mechid=mechid, channel=0, data=data),
                         wallet).raise_for_failure()  # execute() reports chain errors in the result, it does not raise
        return self.block()

    def get_commitment(self, hotkey: str, mechid: int) -> Optional[ChainCommitment]:
        c = self.sub.read("channel_commitment", netuid=self.netuid, mechid=mechid, channel=0, hotkey_ss58=hotkey)
        if not c:
            return None
        data = getattr(c, "data", None) if not isinstance(c, dict) else c.get("data")
        block = getattr(c, "block", None) if not isinstance(c, dict) else c.get("block")
        return ChainCommitment(str(data or ""), int(block or 0))

    def set_weights(self, wallet, mechid: int, uids: list[int], weights: list[float]) -> None:
        self.sub.execute(self.bt.SetWeights(netuid=self.netuid, uids=uids, weights=weights, mechid=mechid),
                         wallet).raise_for_failure()

    def _graph(self, mechid: int) -> dict:
        from bittensor._generated import runtime_apis as api
        return self.sub.runtime(api.SubnetInfoRuntimeApi.get_mechagraph, [self.netuid, mechid])

    def state(self) -> ChainState:
        mg = self.sub.read("metagraph", netuid=self.netuid)
        neurons = _neurons_from_graph(mg)
        try:
            for mech in (0, 1):
                incentives = self._graph(mech)["incentives"]
                for n in neurons:
                    n.incentive[mech] = _frac(incentives[n.uid]) if n.uid < len(incentives) else 0.0
        except Exception as e:  # noqa: BLE001
            log.warning("per-mechanism metagraph unavailable: %s", e)
        try:
            split = list(self.sub.read("mechanism_emission_split", netuid=self.netuid)) or list(settings.split)
        except Exception:
            split = list(settings.split)
        try:
            mcount = int(self.sub.read("mechanism_count", netuid=self.netuid))
        except Exception:
            mcount = 2
        _split_emission(neurons, split)
        tempo = int(_g(mg, "tempo", 360))
        return ChainState(self.netuid, self.network, self.block(), tempo, mcount, split, neurons)


def _g(obj, key, default=None):
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _num(v) -> float:
    try:
        return float(v)
    except (TypeError, ValueError):
        tao = getattr(v, "tao", None)
        return float(tao) if tao is not None else 0.0


def _tao(v) -> float:
    """The runtime API returns balances as integers in rao (1e-9)."""
    return v / 1e9 if isinstance(v, int) else _num(v)


def _frac(v) -> float:
    """The runtime API returns incentive and trust as u16 fractions."""
    return v / 65535 if isinstance(v, int) else _num(v)


def _axon_addr(a) -> Optional[str]:
    """"host:port" from a raw axon record, or None if the neuron never served one."""
    if not isinstance(a, dict):
        return a or None
    ip, port = a.get("ip"), a.get("port")
    if not ip or not port:
        return None
    if isinstance(ip, int):
        ip = ipaddress.IPv6Address(ip) if a.get("ip_type") == 6 else ipaddress.IPv4Address(ip)
    return f"[{ip}]:{port}" if ":" in str(ip) else f"{ip}:{port}"


def _split_emission(neurons: list[NeuronInfo], split: list[int]) -> None:
    """The chain reports one emission total per neuron; apportion it by split x incentive (by split alone for
    validators, who have no incentive)."""
    for n in neurons:
        total = n.emission[0]
        w = [s * i for s, i in zip(split, n.incentive)]
        if not sum(w):
            w = list(split)
        n.emission = [total * x / sum(w) for x in w]


def _is_validator(permit, axon: Optional[str], stake: float) -> bool:
    """On small subnets every neuron holds a validator permit, including miners that have earned a little stake.
    Our validators serve no axon and carry real stake, so require both."""
    return bool(permit) and axon is None and stake >= settings.min_validator_stake


def _neurons_from_graph(mg) -> list[NeuronInfo]:
    """Accepts either the SDK Metagraph object or the raw runtime dict."""
    out: list[NeuronInfo] = []
    neurons = _g(mg, "neurons")
    if neurons:
        for n in neurons:
            out.append(NeuronInfo(
                uid=int(_g(n, "uid")), hotkey=str(_g(n, "hotkey")), coldkey=str(_g(n, "coldkey")),
                stake=_num(_g(n, "total_stake", 0)), is_validator=bool(_g(n, "validator_permit", False)),
                axon=_g(n, "axon"), incentive=[_num(_g(n, "incentive", 0)), 0.0],
                emission=[_num(_g(n, "emission", 0)), 0.0], trust=_num(_g(n, "trust", 0)),
            ))
        return out
    hot = _g(mg, "hotkeys") or []
    for i, hk in enumerate(hot):
        def at(name, d=0):
            arr = _g(mg, name) or []
            return arr[i] if i < len(arr) else d
        axon, stake = _axon_addr(at("axons", None)), _tao(at("total_stake"))
        out.append(NeuronInfo(i, str(hk), str(at("coldkeys", "")), stake,
                              _is_validator(at("validator_permit", False), axon, stake), axon,
                              [_frac(at("incentives")), 0.0], [_tao(at("emission")), 0.0], _frac(at("trust"))))
    return out


def get_chain() -> Chain:
    if settings.chain_mode == "bittensor":
        return BittensorChain()
    return MockChain()
