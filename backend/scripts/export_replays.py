"""Export closed rounds from the telemetry DB as replay JSON files (the /api/rounds/{id}/export shape)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from auditmesh.store import Store  # noqa: E402


def main() -> None:
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "fixtures/replays")
    out.mkdir(parents=True, exist_ok=True)
    s = Store()
    for r in s.rounds(1000):
        if r["phase"] != "closed":
            continue
        doc = {"round": r, "contract": s.contract(r["contractId"]), "commitments": s.commitments(r["id"]),
               "submissions": s.submissions(r["id"]), "metagraph": s.metagraph()}
        (out / f"{r['id']}.json").write_text(json.dumps(doc, indent=1))
        print("wrote", out / f"{r['id']}.json")


if __name__ == "__main__":
    main()
