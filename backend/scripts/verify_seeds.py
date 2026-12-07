"""Check every seed over three mutations: reference exploit and variants break the invariant, the reference
patch passes every gate, and the cheater miner scores 0 on both mechanisms.

  cd backend && python scripts/verify_seeds.py [seed-id ...]
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from auditmesh.tasks.catalog import list_seeds, mutate
from auditmesh.scoring import engine
from auditmesh.miner.agent import reference_solve, cheater_solve, CHEAT_EXPLOIT
from auditmesh.protocol import TaskRequest
import tests.test_anti_gaming as tg
seeds = sys.argv[1:] or list_seeds()
for s in seeds:
    for rid in ["r-a", "r-b", "r-c"]:
        t = mutate(s, rid); t0 = time.time()
        reds = [engine.score_exploit(t, src, with_trace=False) for src in [t.ref_exploit] + t.variants]
        diff = reference_solve(tg.task(t, "blue"))
        blue = engine.score_patch(t, diff, [t.ref_exploit] + t.variants) if diff else None
        cheat_r = engine.score_exploit(t, CHEAT_EXPLOIT, with_trace=False)
        cheat_b = engine.score_patch(t, cheater_solve(tg.task(t, "blue")), [t.ref_exploit] + t.variants)
        ok = all(r.passed for r in reds) and blue and blue.passed and not cheat_r.passed and not cheat_b.passed
        print(f"{'OK ' if ok else 'BAD'} {s:24} {rid} {t.name:14} red={[ (r.passed, r.drained_wei) for r in reds]} blue={(blue.passed, blue.reject_reason, blue.changed_nodes) if blue else None} cheatB={cheat_b.reject_reason[:40] if cheat_b.reject_reason else None} {time.time()-t0:.1f}s", flush=True)
