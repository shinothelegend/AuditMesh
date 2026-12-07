"""Telemetry store shared by the validator (writer) and the API (reader).

Entities are stored as JSON documents already shaped like the telemetry API
contract (docs/telemetry-api.md), so the API is a thin read layer. Every write
also appends to `events`, which the API tails to drive the SSE stream.
"""
from __future__ import annotations

import json
import sqlite3
import time
from pathlib import Path
from typing import Any, Optional

from .config import settings

_SCHEMA = """
CREATE TABLE IF NOT EXISTS rounds(id TEXT PRIMARY KEY, started REAL, doc TEXT);
CREATE TABLE IF NOT EXISTS contracts(id TEXT PRIMARY KEY, added REAL, doc TEXT);
CREATE TABLE IF NOT EXISTS commitments(round_id TEXT, uid INTEGER, mechanism INTEGER, doc TEXT,
    PRIMARY KEY(round_id, uid, mechanism));
CREATE TABLE IF NOT EXISTS submissions(id TEXT PRIMARY KEY, round_id TEXT, doc TEXT);
CREATE TABLE IF NOT EXISTS ema(uid INTEGER, mechanism INTEGER, hotkey TEXT, value REAL, PRIMARY KEY(uid, mechanism));
CREATE TABLE IF NOT EXISTS metagraph(id INTEGER PRIMARY KEY CHECK (id = 1), doc TEXT);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, at REAL, type TEXT, doc TEXT);
CREATE TABLE IF NOT EXISTS private(round_id TEXT, key TEXT, doc TEXT, PRIMARY KEY(round_id, key));
CREATE INDEX IF NOT EXISTS sub_round ON submissions(round_id);
"""


class Store:
    def __init__(self, path: str | None = None):
        self.path = path or settings.db_path
        Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        with self._db() as db:
            db.executescript(_SCHEMA)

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

    def _event(self, db, type_: str, doc: Any) -> None:
        db.execute("INSERT INTO events(at, type, doc) VALUES(?,?,?)", (time.time(), type_, json.dumps(doc)))

    # ----- writes (validator)
    def put_round(self, r: dict) -> None:
        with self._db() as db:
            db.execute("INSERT OR REPLACE INTO rounds VALUES(?,?,?)", (r["id"], r["startedAt"], json.dumps(r)))
            self._event(db, "round", r)

    def put_contract(self, c: dict) -> None:
        with self._db() as db:
            db.execute("INSERT OR REPLACE INTO contracts VALUES(?,?,?)", (c["id"], c["addedAt"], json.dumps(c)))
            self._event(db, "contract", c)

    def put_commitment(self, round_id: str, c: dict) -> bool:
        """Returns True if new or changed."""
        with self._db() as db:
            row = db.execute("SELECT doc FROM commitments WHERE round_id=? AND uid=? AND mechanism=?",
                             (round_id, c["uid"], c["mechanism"])).fetchone()
            if row and json.loads(row[0]).get("hash") == c["hash"]:
                return False
            db.execute("INSERT OR REPLACE INTO commitments VALUES(?,?,?,?)", (round_id, c["uid"], c["mechanism"], json.dumps(c)))
            self._event(db, "commitment", c)
            return True

    def put_submissions(self, subs: list[dict], *, emit: bool) -> None:
        with self._db() as db:
            for s in subs:
                db.execute("INSERT OR REPLACE INTO submissions VALUES(?,?,?)", (s["id"], s["roundId"], json.dumps(s)))
            if emit:
                for s in subs:
                    self._event(db, "submission", s)
                for s in subs:
                    for line in s.get("trace", [])[:200]:
                        self._event(db, "trace", {"submissionId": s["id"], "line": line})

    def put_metagraph(self, m: dict) -> None:
        with self._db() as db:
            db.execute("INSERT OR REPLACE INTO metagraph VALUES(1, ?)", (json.dumps(m),))
            self._event(db, "metagraph", m)

    def put_private(self, round_id: str, key: str, doc: Any) -> None:
        with self._db() as db:
            db.execute("INSERT OR REPLACE INTO private VALUES(?,?,?)", (round_id, key, json.dumps(doc)))

    def get_private(self, round_id: str, key: str) -> Any:
        with self._db() as db:
            row = db.execute("SELECT doc FROM private WHERE round_id=? AND key=?", (round_id, key)).fetchone()
        return json.loads(row[0]) if row else None

    def get_ema(self) -> dict[tuple[int, int], tuple[str, float]]:
        with self._db() as db:
            rows = db.execute("SELECT uid, mechanism, hotkey, value FROM ema").fetchall()
        return {(u, m): (h, v) for u, m, h, v in rows}

    def set_ema(self, uid: int, mech: int, hotkey: str, value: float) -> None:
        with self._db() as db:
            db.execute("INSERT OR REPLACE INTO ema VALUES(?,?,?,?)", (uid, mech, hotkey, value))

    def reset_ema(self, uid: int) -> None:
        with self._db() as db:
            db.execute("DELETE FROM ema WHERE uid=?", (uid,))

    # ----- reads (API)
    def _docs(self, sql: str, args: tuple = ()) -> list[dict]:
        with self._db() as db:
            return [json.loads(r[0]) for r in db.execute(sql, args).fetchall()]

    def rounds(self, limit: int = 20) -> list[dict]:
        return self._docs("SELECT doc FROM rounds ORDER BY started DESC LIMIT ?", (limit,))

    def round(self, rid: str) -> Optional[dict]:
        d = self._docs("SELECT doc FROM rounds WHERE id=?", (rid,))
        return d[0] if d else None

    def current_round(self) -> Optional[dict]:
        d = self.rounds(1)
        return d[0] if d else None

    def contracts(self) -> list[dict]:
        return self._docs("SELECT doc FROM contracts ORDER BY added DESC")

    def contract(self, cid: str) -> Optional[dict]:
        d = self._docs("SELECT doc FROM contracts WHERE id=?", (cid,))
        return d[0] if d else None

    def commitments(self, rid: str) -> list[dict]:
        return self._docs("SELECT doc FROM commitments WHERE round_id=? ORDER BY mechanism, uid", (rid,))

    def submissions(self, rid: str) -> list[dict]:
        return self._docs("SELECT doc FROM submissions WHERE round_id=?", (rid,))

    def metagraph(self) -> Optional[dict]:
        d = self._docs("SELECT doc FROM metagraph WHERE id=1")
        return d[0] if d else None

    def events_after(self, last_id: int, limit: int = 500) -> list[tuple[int, str, dict]]:
        with self._db() as db:
            rows = db.execute("SELECT id, type, doc FROM events WHERE id>? ORDER BY id LIMIT ?", (last_id, limit)).fetchall()
        return [(i, t, json.loads(d)) for i, t, d in rows]

    def last_event_id(self) -> int:
        with self._db() as db:
            return db.execute("SELECT COALESCE(MAX(id), 0) FROM events").fetchone()[0]
