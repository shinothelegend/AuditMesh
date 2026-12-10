import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from auditmesh import envfile  # noqa: E402

envfile.load()  # backend/.env, so AM_FORGE / AM_SOLC set there are used by the tests too
# Tests must see the same target mutations on every machine, not the local validator's private secret.
os.environ["AM_MUTATION_SECRET"] = "dev-secret-change-me"
for _k in ("AM_DB", "AM_MOCK_CHAIN", "AM_SEEDS_DIR"):
    os.environ.pop(_k, None)
_local = Path.home() / ".local" / "bin"
os.environ.setdefault("AM_FORGE", shutil.which("forge") or str(_local / "forge"))
os.environ.setdefault("AM_SOLC", shutil.which("solc") or str(_local / "solc"))
