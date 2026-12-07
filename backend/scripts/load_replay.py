"""Load replay JSON files into a telemetry DB so the API serves them (demo video, frontend dev).

  python scripts/load_replay.py fixtures/replays/*.json
  AM_DB=/tmp/demo.db python scripts/load_replay.py ...
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from auditmesh.store import Store  # noqa: E402


def main() -> None:
    s = Store()
    files = sorted(sys.argv[1:])
    for f in files:
        d = json.loads(Path(f).read_text())
        s.put_contract(d["contract"])
        for c in d["commitments"]:
            s.put_commitment(d["round"]["id"], c)
        s.put_round(d["round"])
        s.put_submissions(d["submissions"], emit=True)
        if d.get("metagraph"):
            s.put_metagraph(d["metagraph"])
        print("loaded", d["round"]["id"])


if __name__ == "__main__":
    main()
