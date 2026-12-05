"""Optional launcher for embedded Python runtimes that ignore PYTHONPATH."""
import os
from pathlib import Path
import runpy
import sys

if len(sys.argv) < 2:
    raise SystemExit("usage: python scripts/run-python.py path/to/script.py [arguments]")
target = Path(sys.argv[1]).resolve()
extra = os.environ.get("SOCKET_EXTRA_PATH")
if extra:
    sys.path.insert(0, str(Path(extra).resolve()))
sys.path.insert(0, str(target.parent))
sys.argv = sys.argv[1:]
runpy.run_path(str(target), run_name="__main__")
