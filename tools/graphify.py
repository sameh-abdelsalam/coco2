"""Run the project-local Graphify installation without relying on a user-level launcher."""

from __future__ import annotations

import os
import runpy
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PACKAGES = ROOT / ".tools" / "graphify" / "python"

if not PACKAGES.is_dir():
    raise SystemExit(
        "Project Graphify packages are missing at .tools/graphify/python. "
        "Restore that directory without changing graphify-out/."
    )

# This project owns the launcher and its map. Do not let Graphify rewrite skills
# installed for other coding tools while answering a map query or refreshing it.
os.environ.setdefault("GRAPHIFY_NO_AUTO_REFRESH", "1")
previous_pythonpath = os.environ.get("PYTHONPATH")
os.environ["PYTHONPATH"] = str(PACKAGES) if not previous_pythonpath else os.pathsep.join((str(PACKAGES), previous_pythonpath))
sys.path.insert(0, str(PACKAGES))
runpy.run_module("graphify", run_name="__main__")
